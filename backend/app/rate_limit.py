import time
from collections import defaultdict, deque
from threading import Lock
from typing import Optional

import redis as redis_lib

from app.config import get_settings

settings = get_settings()


class RateLimiter:
    """Sliding-window rate limiter. Uses Redis when available, in-memory otherwise."""

    def __init__(self) -> None:
        self._mem: dict[str, deque] = defaultdict(deque)
        self._lock = Lock()
        self._redis: Optional[redis_lib.Redis] = None
        if settings.REDIS_URL:
            try:
                self._redis = redis_lib.from_url(settings.REDIS_URL, socket_connect_timeout=2)
                self._redis.ping()
            except Exception:
                self._redis = None

    def allow(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        """Returns (allowed, remaining_before_hit)."""
        if limit <= 0:
            return True, 0
        if self._redis is not None:
            return self._allow_redis(key, limit, window_seconds)
        return self._allow_mem(key, limit, window_seconds)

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
        except Exception:
            return self._allow_mem(key, limit, window_seconds)


_rate_limiter: RateLimiter | None = None


def get_rate_limiter() -> RateLimiter:
    global _rate_limiter
    if _rate_limiter is None:
        _rate_limiter = RateLimiter()
    return _rate_limiter


def client_key(request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"