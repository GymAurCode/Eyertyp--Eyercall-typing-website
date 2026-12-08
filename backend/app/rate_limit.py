import ipaddress
import logging
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Optional

import redis as redis_lib

from app.config import get_settings

settings = get_settings()
logger = logging.getLogger("typeforge.rate_limit")


class RateLimiter:
    """Sliding-window rate limiter. Uses Redis when available, in-memory otherwise.

    Durability: the in-memory backend keeps counters in this process only, so
    every restart of the API (a deploy, a Railway health-check recycle, a crash)
    clears them, and each worker process keeps its own copy. Login failure
    counters therefore reset on deploy, which briefly re-opens the window an
    attacker needs for password guesses before the lockout applies again.

    The Redis backend (set REDIS_URL) fixes both problems: it is shared across
    workers and survives restarts, so limits hold through a rolling deploy. Use
    a managed Redis with persistence (Railway Redis, Upstash, Redis Cloud) and
    set REDIS_URL on the API service. See docs/security.md.
    """

    def __init__(self) -> None:
        self._mem: dict[str, deque] = defaultdict(deque)
        self._lock = Lock()
        self._redis: Optional[redis_lib.Redis] = None
        self._redis_failure_logged = False
        if settings.REDIS_URL:
            try:
                self._redis = redis_lib.from_url(settings.REDIS_URL, socket_connect_timeout=2)
                self._redis.ping()
            except Exception as exc:
                self._redis = None
                # Silent degradation to per-process counters is the failure
                # mode an operator most needs to see.
                logger.warning(
                    "REDIS_URL is set but Redis is unreachable (%s); rate limits "
                    "are in-memory for this process and reset on restart.",
                    type(exc).__name__,
                )

    def allow(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        """Returns (allowed, remaining_before_hit)."""
        if limit <= 0:
            return True, 0
        if self._redis is not None:
            return self._allow_redis(key, limit, window_seconds)
        return self._allow_mem(key, limit, window_seconds)

    def reset(self, key: str) -> None:
        """Clear one bucket, e.g. after a successful login."""
        with self._lock:
            self._mem.pop(key, None)
        if self._redis is not None:
            try:
                self._redis.delete(key)
            except Exception:
                pass

    def _allow_mem(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            dq = self._mem[key]
            while dq and now - dq[0] >= window_seconds:
                dq.popleft()
            remaining = limit - len(dq)
            if remaining <= 0:
                return False, 0
            dq.append(now)
            return True, remaining - 1

    def _allow_redis(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        try:
            r = self._redis
            assert r is not None
            pipe = r.pipeline()
            pipe.incr(key)
            pipe.expire(key, window_seconds)
            count, _ = pipe.execute()
            count = int(count)
            return count <= limit, max(0, limit - count)
        except Exception as exc:
            if not self._redis_failure_logged:
                self._redis_failure_logged = True
                logger.error(
                    "Redis rate-limit call failed (%s); using in-memory counters "
                    "for this process.",
                    type(exc).__name__,
                )
            return self._allow_mem(key, limit, window_seconds)


_rate_limiter: RateLimiter | None = None


def get_rate_limiter() -> RateLimiter:
    global _rate_limiter
    if _rate_limiter is None:
        _rate_limiter = RateLimiter()
    return _rate_limiter


def _parse_ip(value: str) -> str | None:
    """Return a normalized IP address, or None when the value is not one.

    Accepts a bare address plus the common "1.2.3.4:443" and "[::1]:443"
    forms proxies put in X-Real-IP. Anything unparseable is rejected rather
    than passed through, so a crafted header cannot become a rate-limit key.
    """
    candidate = value.strip()
    if not candidate:
        return None
    if candidate.startswith("[") and "]" in candidate:
        candidate = candidate[1 : candidate.index("]")]
    elif candidate.count(":") == 1:
        candidate = candidate.split(":", 1)[0]
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def client_key(request) -> str:
    """Identify the caller for rate limiting.

    X-Forwarded-For is attacker-controlled unless a proxy in front of this
    process overwrote or appended it. Trusting the left-most entry (as this
    used to) let any client rotate a fake address per request and defeat every
    IP-based limit, including the login lockout.

    With TRUSTED_PROXY_HOPS > 0 only the entry appended by the last trusted
    proxy is used; everything to its left came from the caller and is ignored.
    With no trusted proxy the header is ignored entirely.
    """
    hops = settings.trusted_proxy_hops
    if hops > 0:
        forwarded = [
            part.strip()
            for part in (request.headers.get("x-forwarded-for") or "").split(",")
            if part.strip()
        ]
        if len(forwarded) >= hops:
            trusted = _parse_ip(forwarded[-hops])
            if trusted:
                return trusted
        real_ip = _parse_ip(request.headers.get("x-real-ip") or "")
        if real_ip:
            return real_ip
        # A proxied request with no usable forwarding header: fall through to
        # the socket peer rather than inventing a shared key.
    return request.client.host if request.client else "unknown"