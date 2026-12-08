"""Single-use email verification tokens.

The plaintext token exists only in the URL handed to Resend. PostgreSQL stores
an HMAC-SHA256 digest keyed by EMAIL_VERIFICATION_TOKEN_SECRET (falling back to
the JWT secret), so a database leak alone cannot mint or replay a link.
"""

from __future__ import annotations

import hmac
import secrets
from datetime import datetime, timedelta, timezone
from hashlib import sha256

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import EmailVerificationToken, User

settings = get_settings()


def _digest(raw_token: str) -> str:
    return hmac.new(
        settings.email_verification_secret.encode("utf-8"),
        raw_token.encode("utf-8"),
        sha256,
    ).hexdigest()


def verification_url(raw_token: str) -> str:
    base = settings.FRONTEND_URL.rstrip("/")
    path = "/" + settings.EMAIL_VERIFICATION_BASE_PATH.strip("/")
    return f"{base}{path}?token={raw_token}"


def _invalidate_user_tokens(db: Session, user_id: str, now: datetime) -> None:
    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user_id,
        EmailVerificationToken.used_at.is_(None),
    ).update({EmailVerificationToken.used_at: now}, synchronize_session=False)


def issue_verification_token(
    db: Session, user: User, *, request_ip: str | None = None
) -> str:
    """Create a fresh token and invalidate earlier outstanding ones.

    Returns the plaintext token; the caller hands it straight to the mailer.
    """
    now = datetime.now(timezone.utc)
    _invalidate_user_tokens(db, user.id, now)

    raw = secrets.token_urlsafe(32)
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            email=user.email,
            token_hash=_digest(raw),
            expires_at=now + timedelta(hours=settings.EMAIL_VERIFICATION_TTL_HOURS),
            request_ip=request_ip[:45] if request_ip else None,
        )
    )
    db.commit()
    return raw


def resend_cooldown_seconds(db: Session, user: User) -> int:
    """Whole seconds until another resend is allowed (0 when allowed)."""
    if not settings.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS:
        return 0
    latest = (
        db.query(EmailVerificationToken.created_at)
        .filter(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used_at.is_(None),
        )
        .order_by(EmailVerificationToken.created_at.desc())
        .first()
    )
    if latest is None or latest[0] is None:
        return 0
    created_at = latest[0]
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    elapsed = (datetime.now(timezone.utc) - created_at).total_seconds()
    remaining = settings.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS - elapsed
    return max(0, int(remaining + 0.999))


class VerificationOutcome:
    VALID = "valid"
    INVALID = "invalid"
    EXPIRED = "expired"
    USED = "used"


def consume_verification_token(db: Session, raw_token: str) -> tuple[str, User | None]:
    """Verify a token exactly once and mark the account verified.

    Returns (outcome, user). Callers respond with the same generic message for
    invalid/expired/used tokens so the endpoint cannot confirm which tokens
    once existed.
    """
    if not raw_token or len(raw_token) > 256:
        return VerificationOutcome.INVALID, None

    digest = _digest(raw_token)
    token = (
        db.query(EmailVerificationToken)
        .filter(EmailVerificationToken.token_hash == digest)
        .with_for_update()
        .first()
    )
    if token is None:
        return VerificationOutcome.INVALID, None

    now = datetime.now(timezone.utc)
    if token.used_at is not None:
        db.commit()
        return VerificationOutcome.USED, None

    expires_at = token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        token.used_at = now
        db.commit()
        return VerificationOutcome.EXPIRED, None

    user = db.get(User, token.user_id)
    if user is None or not user.is_active:
        token.used_at = now
        db.commit()
        return VerificationOutcome.INVALID, None

    # The address must still be the one the token was issued for. A change of
    # email invalidates the old link instead of verifying the new address.
    if (user.email or "").lower() != (token.email or "").lower():
        token.used_at = now
        db.commit()
        return VerificationOutcome.INVALID, None

    token.used_at = now
    if not user.is_email_verified:
        user.is_email_verified = True
        user.email_verified_at = now
    _invalidate_user_tokens(db, user.id, now)
    db.commit()
    db.refresh(user)
    return VerificationOutcome.VALID, user
