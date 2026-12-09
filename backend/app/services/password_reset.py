"""Single-use password reset tokens stored as keyed digests."""

from __future__ import annotations

import hmac
import secrets
from datetime import datetime, timedelta, timezone
from hashlib import sha256

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import PasswordResetToken, User

settings = get_settings()


def _digest(raw_token: str) -> str:
    return hmac.new(
        settings.email_verification_secret.encode("utf-8"),
        f"password-reset:{raw_token}".encode("utf-8"),
        sha256,
    ).hexdigest()


def password_reset_url(raw_token: str) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"


def _invalidate_user_tokens(db: Session, user_id: str, now: datetime) -> None:
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user_id,
        PasswordResetToken.used_at.is_(None),
    ).update({PasswordResetToken.used_at: now}, synchronize_session=False)


def issue_password_reset_token(
    db: Session, user: User, *, request_ip: str | None = None
) -> str:
    now = datetime.now(timezone.utc)
    _invalidate_user_tokens(db, user.id, now)
    raw = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            email=user.email,
            token_hash=_digest(raw),
            expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_TTL_MINUTES),
            request_ip=request_ip[:45] if request_ip else None,
        )
    )
    db.commit()
    return raw


def password_reset_cooldown_seconds(db: Session, user: User) -> int:
    latest = (
        db.query(PasswordResetToken.created_at)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
        .first()
    )
    if latest is None or latest[0] is None:
        return 0
    created_at = latest[0]
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    elapsed = (datetime.now(timezone.utc) - created_at).total_seconds()
    remaining = settings.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS - elapsed
    return max(0, int(remaining + 0.999))


class PasswordResetOutcome:
    VALID = "valid"
    INVALID = "invalid"
    EXPIRED = "expired"
    USED = "used"


def consume_password_reset_token(
    db: Session, raw_token: str
) -> tuple[str, PasswordResetToken | None, User | None]:
    if not raw_token or len(raw_token) > 256:
        return PasswordResetOutcome.INVALID, None, None

    token = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == _digest(raw_token))
        .with_for_update()
        .first()
    )
    if token is None:
        return PasswordResetOutcome.INVALID, None, None

    now = datetime.now(timezone.utc)
    if token.used_at is not None:
        db.commit()
        return PasswordResetOutcome.USED, token, None

    expires_at = token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        token.used_at = now
        db.commit()
        return PasswordResetOutcome.EXPIRED, token, None

    user = db.get(User, token.user_id)
    if (
        user is None
        or not user.is_active
        or (user.email or "").lower() != (token.email or "").lower()
    ):
        token.used_at = now
        db.commit()
        return PasswordResetOutcome.INVALID, token, None
    return PasswordResetOutcome.VALID, token, user
