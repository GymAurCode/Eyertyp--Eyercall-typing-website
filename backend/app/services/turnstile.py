"""Cloudflare Turnstile server-side validation.

The browser result is never trusted. Every protected endpoint posts the token
to Cloudflare Siteverify and checks success, action and hostname before the
request is allowed to continue. The secret key only ever lives here.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import get_settings

logger = logging.getLogger("typeforge.turnstile")
settings = get_settings()

# Tokens are valid for 300 seconds at Cloudflare; allow a small clock skew.
MAX_TOKEN_AGE_SECONDS = 330


class TurnstileError(RuntimeError):
    """Verification failed or the service was unreachable."""


class TurnstileUnavailable(TurnstileError):
    """Cloudflare could not answer; the request was never checked.

    Kept distinct from a rejection so the API can answer "try again" (503)
    instead of "you failed the challenge" (400).
    """


def _post_siteverify(payload: dict[str, Any]) -> dict[str, Any]:
    """Call Cloudflare. Split out so tests never touch the network."""
    try:
        response = httpx.post(
            settings.TURNSTILE_SITEVERIFY_URL,
            data=payload,
            timeout=8.0,
        )
    except httpx.HTTPError as exc:
        logger.warning("Turnstile siteverify unreachable: %s", type(exc).__name__)
        raise TurnstileUnavailable("verification temporarily unavailable") from exc

    # 4xx from Siteverify is an API-level rejection (e.g. bad secret); those keep
    # the client-facing generic message. 5xx/transport problems are an outage.
    if response.status_code >= 500:
        raise TurnstileUnavailable("verification temporarily unavailable")
    try:
        body = response.json()
    except ValueError as exc:
        raise TurnstileUnavailable("verification temporarily unavailable") from exc
    if not isinstance(body, dict):
        raise TurnstileUnavailable("verification temporarily unavailable")
    return body


def _token_is_fresh(challenge_ts: str | None) -> bool:
    if not challenge_ts:
        # Cloudflare omits the timestamp for some widget modes; the token is
        # still single-use and verified by Siteverify.
        return True
    try:
        issued = datetime.fromisoformat(challenge_ts.replace("Z", "+00:00"))
    except ValueError:
        return False
    if issued.tzinfo is None:
        issued = issued.replace(tzinfo=timezone.utc)
    age = (datetime.now(timezone.utc) - issued).total_seconds()
    return -60 <= age <= MAX_TOKEN_AGE_SECONDS


def verify_turnstile_token(
    *,
    token: str | None,
    remote_ip: str | None = None,
    action: str | None = None,
    allowed_actions: set[str] | None = None,
) -> None:
    """Raise TurnstileError unless Cloudflare accepts this token.

    Callers should only invoke this when settings.turnstile_required.
    """
    if not token or not token.strip():
        raise TurnstileError("missing verification token")
    if not settings.TURNSTILE_SECRET_KEY.strip():
        # Fail closed: production is required to configure the secret.
        raise TurnstileUnavailable("verification is not configured")

    payload: dict[str, Any] = {
        "secret": settings.TURNSTILE_SECRET_KEY,
        "response": token.strip(),
    }
    if remote_ip:
        payload["remoteip"] = remote_ip

    body = _post_siteverify(payload)
    if body.get("success") is not True:
        codes = body.get("error-codes") or []
        logger.warning("Turnstile rejected a token: %s", ",".join(map(str, codes))[:200])
        raise TurnstileError("verification failed")

    expected_hostname = settings.TURNSTILE_EXPECTED_HOSTNAME.strip().lower()
    hostname = str(body.get("hostname") or "").strip().lower()
    if expected_hostname and hostname != expected_hostname:
        logger.warning(
            "Turnstile verification hostname mismatch: expected=%s received=%s",
            expected_hostname,
            hostname or "[missing]",
        )
        raise TurnstileError("verification hostname mismatch")

    expected_action = settings.TURNSTILE_EXPECTED_ACTION.strip()
    received_action = str(body.get("action") or "").strip()
    if action and received_action != action:
        logger.warning(
            "Turnstile verification action mismatch: expected=%s received=%s",
            action,
            received_action or "[missing]",
        )
        raise TurnstileError("verification action mismatch")
    if allowed_actions is not None and received_action not in allowed_actions:
        logger.warning(
            "Turnstile verification action not allowed: received=%s",
            received_action or "[missing]",
        )
        raise TurnstileError("verification action mismatch")
    if expected_action and received_action != expected_action:
        logger.warning(
            "Turnstile configured action mismatch: expected=%s received=%s",
            expected_action,
            received_action or "[missing]",
        )
        raise TurnstileError("verification action mismatch")

    if not _token_is_fresh(body.get("challenge_ts")):
        raise TurnstileError("verification token expired")
