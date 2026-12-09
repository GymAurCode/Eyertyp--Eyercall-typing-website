from datetime import datetime, timedelta, timezone
import logging
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_authenticated_user
from app.config import get_settings
from app.database import get_db
from app.models import (
    BotProfile,
    EmailVerificationToken,
    PasswordResetToken,
    RefreshSession,
    User,
)
from app.rate_limit import client_key, get_rate_limiter
from app.schemas.auth import (
    ChangeEmailRequest,
    EmailVerificationStatus,
    GoogleAuthRequest,
    GoogleVerificationRequired,
    LoginRequest,
    MessageResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    SendVerificationRequest,
    SendVerificationResponse,
    TokenResponse,
    UserOut,
    VerifyEmailResponse,
)
from app.schemas.title import TitleVisualOut
from app.services import email as email_service
from app.services.password_reset import (
    PasswordResetOutcome,
    consume_password_reset_token,
    issue_password_reset_token,
    password_reset_cooldown_seconds,
    password_reset_url,
)
from app.services.titles import active_equipped_titles
from app.services.turnstile import (
    TurnstileError,
    TurnstileUnavailable,
    verify_turnstile_token,
)
from app.services.verification import (
    VerificationOutcome,
    consume_verification_token,
    issue_verification_token,
    resend_cooldown_seconds,
    verification_url,
)
from app.services.google_auth import GoogleAuthError, verify_google_identity
from app.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    sha256,
    verify_password,
)

settings = get_settings()
router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger("typeforge.auth")


def _rate_limit(request: Request, identifier: str) -> None:
    limiter = get_rate_limiter()
    key = f"auth:{client_key(request)}:{identifier}"
    allowed, _ = limiter.allow(key, settings.RATE_LIMIT_AUTH_PER_MINUTE)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many attempts, slow down")


def _require_captcha(
    request: Request,
    token: str | None,
    action: str | None,
    *,
    allowed_actions: set[str] | None = None,
) -> None:
    """Validate a Turnstile token independently of the browser.

    Production always requires it. A deployment with a secret configured also
    requires it outside production, which is what the staging site uses.
    """
    if not settings.turnstile_required:
        return
    if not settings.TURNSTILE_SECRET_KEY.strip():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Security verification is not configured",
        )
    try:
        verify_turnstile_token(
            token=token,
            remote_ip=client_key(request),
            action=action,
            allowed_actions=allowed_actions,
        )
    except TurnstileUnavailable:
        # Never tell an unauthenticated caller that our bot protection is down
        # in detail; they only need to know the attempt was not evaluated.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Security verification is temporarily unavailable. Please try again.",
        )
    except TurnstileError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Security check failed. Please complete the challenge and try again.",
        )


def _user_out(db: Session, user: User) -> UserOut:
    payload = UserOut.model_validate(user)
    raw_title = active_equipped_titles(db, [user.id]).get(user.id)
    payload.title = TitleVisualOut.model_validate(raw_title) if raw_title else None
    return payload


def _issue_tokens(db: Session, user: User, request: Request) -> TokenResponse:
    access = create_access_token(user.id, {"role": user.role, "username": user.username})
    raw_refresh, refresh_hash = create_refresh_token()
    db.add(
        RefreshSession(
            user_id=user.id,
            token_hash=refresh_hash,
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            user_agent=request.headers.get("user-agent", "")[:500] or None,
            ip=client_key(request),
        )
    )
    db.commit()
    return TokenResponse(
        access_token=access,
        refresh_token=raw_refresh,
        user=_user_out(db, user),
    )


def _deliver_verification(db: Session, user: User, request: Request) -> int:
    """Issue a token and mail it. Returns the seconds until resend is allowed.

    A provider failure invalidates the undelivered token so the user can retry
    at once instead of waiting out the cooldown for an email that never arrived.
    """
    raw = issue_verification_token(db, user, request_ip=client_key(request))
    try:
        email_service.send_verification_email(
            to=user.email,
            username=user.username,
            verify_url=verification_url(raw),
            expires_hours=settings.EMAIL_VERIFICATION_TTL_HOURS,
        )
    except (email_service.EmailNotConfigured, email_service.EmailDeliveryError):
        db.query(EmailVerificationToken).filter(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used_at.is_(None),
        ).update({EmailVerificationToken.used_at: datetime.now(timezone.utc)}, synchronize_session=False)
        db.commit()
        raise
    return resend_cooldown_seconds(db, user)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "register")
    _require_captcha(request, body.turnstile_token, "register")

    username = body.username.strip()
    email = body.email.strip().lower()

    existing = db.query(User).filter(or_(User.username == username, User.email == email)).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username or email already taken")

    # AI opponents are leaderboard identities, not accounts. Reserve their
    # display names so a human cannot impersonate one or create a duplicate row.
    bot_name = (
        db.query(BotProfile.id)
        .filter(func.lower(BotProfile.username) == username.lower())
        .first()
    )
    if bot_name is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username or email already taken")

    user = User(
        username=username,
        email=email,
        password_hash=hash_password(body.password),
        role="user",
        is_email_verified=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    response = _issue_tokens(db, user, request)

    # Registration must not fail because the mail provider is briefly down: the
    # account exists unverified and the modal / inbox screen can resend.
    try:
        _deliver_verification(db, user, request)
    except (email_service.EmailNotConfigured, email_service.EmailDeliveryError):
        pass
    return response


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "login")
    _require_captcha(request, body.turnstile_token, "login")

    identifier = body.identifier.strip().lower()
    limiter = get_rate_limiter()
    failure_key = f"login-fail:{client_key(request)}:{identifier}"
    # Brute-force guard independent of the per-minute burst limit: five bad
    # passwords for the same client/account pair lock the pair for 15 minutes.
    allowed, _ = limiter.allow(
        failure_key,
        settings.RATE_LIMIT_LOGIN_FAILURES,
        settings.RATE_LIMIT_LOGIN_FAILURE_WINDOW_SECONDS,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Please wait and try again.",
        )

    user = (
        db.query(User)
        .filter(or_(User.username == identifier, User.email == identifier))
        .first()
    )
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    limiter.reset(failure_key)
    return _issue_tokens(db, user, request)


def _google_username(db: Session, email: str) -> str:
    local = email.split("@", 1)[0].lower()
    base = re.sub(r"[^a-z0-9_]", "_", local).strip("_") or "typist"
    if len(base) < 3:
        base = f"{base}_user"
    base = base[:24]
    for suffix in range(1000):
        candidate = base if suffix == 0 else f"{base[: max(1, 31 - len(str(suffix)))]}_{suffix}"
        user_taken = db.query(User.id).filter(func.lower(User.username) == candidate.lower()).first()
        bot_taken = db.query(BotProfile.id).filter(func.lower(BotProfile.username) == candidate.lower()).first()
        if user_taken is None and bot_taken is None:
            return candidate[:32]
    raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Could not create an account right now")


@router.post(
    "/google",
    response_model=TokenResponse | GoogleVerificationRequired,
)
def google_auth(body: GoogleAuthRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "google")
    _require_captcha(
        request,
        body.turnstile_token,
        None,
        allowed_actions={"login", "register", "google"},
    )
    client_id = settings.GOOGLE_CLIENT_ID.strip()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is not configured",
        )
    try:
        identity = verify_google_identity(body.credential, client_id)
    except GoogleAuthError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google credential is invalid")

    subject = identity["sub"]
    email = identity["email"].strip().lower()
    user = db.query(User).filter(User.google_subject == subject).first()
    if user is not None:
        if (user.email or "").lower() != email:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Google account details conflict with this account")
    else:
        user = db.query(User).filter(func.lower(User.email) == email).first()
        if user is not None:
            if user.google_subject and user.google_subject != subject:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email is linked to a different Google account")
            user.google_subject = subject
        else:
            user = User(
                username=_google_username(db, email),
                email=email,
                password_hash=hash_password(secrets.token_urlsafe(32)),
                google_subject=subject,
                role="user",
                is_active=True,
                is_email_verified=False,
            )
            db.add(user)

    if not user.is_active:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Google account is already linked")
    if user.is_email_verified:
        return _issue_tokens(db, user, request)

    db.commit()
    cooldown = resend_cooldown_seconds(db, user)
    if cooldown <= 0:
        limiter = get_rate_limiter()
        allowed, _ = limiter.allow(
            f"verify-resend:{user.id}",
            settings.RATE_LIMIT_VERIFICATION_RESEND_PER_HOUR,
            3600,
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many verification emails. Please try again later.",
            )
        try:
            cooldown = _deliver_verification(db, user, request)
        except email_service.EmailNotConfigured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Email delivery is temporarily unavailable",
            )
        except email_service.EmailDeliveryError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not send the verification email. Please try again.",
            )
    return GoogleVerificationRequired(
        message="Check your email to verify your EyerType account.",
        email=user.email,
        resend_available_seconds=cooldown,
    )


@router.post("/send-verification", response_model=SendVerificationResponse)
def send_verification(
    body: SendVerificationRequest,
    request: Request,
    user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
):
    if user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your email is already verified",
        )

    _require_captcha(request, body.turnstile_token, "send_verification")

    limiter = get_rate_limiter()
    allowed, _ = limiter.allow(
        f"verify-resend:{user.id}",
        settings.RATE_LIMIT_VERIFICATION_RESEND_PER_HOUR,
        3600,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification emails. Please try again later.",
        )

    cooldown = resend_cooldown_seconds(db, user)
    if cooldown > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {cooldown}s before requesting another email.",
        )

    try:
        next_allowed = _deliver_verification(db, user, request)
    except email_service.EmailNotConfigured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is temporarily unavailable",
        )
    except email_service.EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send the email. Please try again.",
        )

    return SendVerificationResponse(
        message="Verification email sent",
        email=user.email,
        resend_available_seconds=next_allowed,
    )


@router.get("/verify-email", response_model=VerifyEmailResponse)
def verify_email(
    request: Request,
    response: Response,
    token: str = Query(default="", max_length=256),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"

    limiter = get_rate_limiter()
    allowed, _ = limiter.allow(
        f"verify-attempt:{client_key(request)}",
        settings.RATE_LIMIT_VERIFICATION_ATTEMPTS_PER_MINUTE,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Please try again shortly.",
        )

    outcome, user = consume_verification_token(db, token)
    if outcome != VerificationOutcome.VALID:
        # One message for invalid/expired/used so the endpoint cannot be used
        # to probe which tokens existed.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This verification link is invalid or has expired.",
        )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This verification link is invalid or has expired.",
        )
    session = _issue_tokens(db, user, request)
    return VerifyEmailResponse(
        message="Email verified successfully",
        is_email_verified=True,
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        user=session.user,
    )


@router.get("/email-verification-status", response_model=EmailVerificationStatus)
def email_verification_status(
    user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
):
    return EmailVerificationStatus(
        email=user.email,
        is_email_verified=user.is_email_verified,
        email_verified_at=user.email_verified_at,
        resend_available_seconds=(
            0 if user.is_email_verified else resend_cooldown_seconds(db, user)
        ),
    )


@router.post("/change-email", response_model=SendVerificationResponse)
def change_email(
    body: ChangeEmailRequest,
    request: Request,
    user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
):
    _require_captcha(request, body.turnstile_token, "change_email")
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password is incorrect")

    new_email = body.email.strip().lower()
    taken = (
        db.query(User.id)
        .filter(User.email == new_email, User.id != user.id)
        .first()
    )
    if taken is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That email address is not available")

    if new_email != (user.email or "").lower():
        user.email = new_email
        user.is_email_verified = False
        user.email_verified_at = None
        db.commit()

    try:
        next_allowed = _deliver_verification(db, user, request)
    except email_service.EmailNotConfigured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is temporarily unavailable",
        )
    except email_service.EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send the email. Please try again.",
        )

    return SendVerificationResponse(
        message="Verification email sent to your new address",
        email=user.email,
        resend_available_seconds=next_allowed,
    )


@router.post("/password-reset/request", response_model=MessageResponse)
def request_password_reset(body: PasswordResetRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "password-reset-request")
    _require_captcha(request, body.turnstile_token, "password_reset_request")

    generic_message = (
        "If an account matches that email, a password reset link will be sent shortly."
    )
    email = str(body.email).strip().lower()
    limiter = get_rate_limiter()
    allowed, _ = limiter.allow(
        f"password-reset-email:{sha256(email)}",
        settings.RATE_LIMIT_PASSWORD_RESET_EMAILS_PER_HOUR,
        3600,
    )
    if not allowed:
        return MessageResponse(message=generic_message)

    user = db.query(User).filter(func.lower(User.email) == email).first()
    if user is None or not user.is_active:
        return MessageResponse(message=generic_message)
    if password_reset_cooldown_seconds(db, user) > 0:
        return MessageResponse(message=generic_message)

    raw_token = issue_password_reset_token(db, user, request_ip=client_key(request))
    try:
        email_service.send_password_reset_email(
            to=user.email,
            username=user.username,
            reset_url=password_reset_url(raw_token),
            expires_minutes=settings.PASSWORD_RESET_TTL_MINUTES,
        )
    except (email_service.EmailNotConfigured, email_service.EmailDeliveryError) as exc:
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        ).update(
            {PasswordResetToken.used_at: datetime.now(timezone.utc)},
            synchronize_session=False,
        )
        db.commit()
        logger.warning("Password reset email was not delivered (%s)", type(exc).__name__)

    return MessageResponse(message=generic_message)


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_password_reset(
    body: PasswordResetConfirm,
    request: Request,
    db: Session = Depends(get_db),
):
    limiter = get_rate_limiter()
    allowed, _ = limiter.allow(
        f"password-reset-attempt:{client_key(request)}",
        settings.RATE_LIMIT_PASSWORD_RESET_ATTEMPTS_PER_MINUTE,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many reset attempts. Please try again shortly.",
        )

    outcome, token, user = consume_password_reset_token(db, body.token)
    if outcome != PasswordResetOutcome.VALID or token is None or user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset link is invalid or has expired.",
        )

    now = datetime.now(timezone.utc)
    token.used_at = now
    user.password_hash = hash_password(body.password)
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update(
        {PasswordResetToken.used_at: now},
        synchronize_session=False,
    )
    db.query(RefreshSession).filter(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    ).update(
        {RefreshSession.revoked_at: now},
        synchronize_session=False,
    )
    db.commit()
    return MessageResponse(message="Password updated")


@router.post("/refresh", response_model=TokenResponse)
def refresh(body: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    token_hash = sha256(body.refresh_token)
    session = (
        db.query(RefreshSession)
        .filter(RefreshSession.token_hash == token_hash, RefreshSession.revoked_at.is_(None))
        .first()
    )
    if session is None or session.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if not user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email address before refreshing your session.",
        )

    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return _issue_tokens(db, user, request)


@router.post("/logout", response_model=MessageResponse)
def logout(body: RefreshRequest, user: User = Depends(get_authenticated_user), db: Session = Depends(get_db)):
    token_hash = sha256(body.refresh_token)
    session = db.query(RefreshSession).filter(RefreshSession.token_hash == token_hash).first()
    if session is not None and session.user_id == user.id:
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return MessageResponse(message="Logged out")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_authenticated_user), db: Session = Depends(get_db)):
    return _user_out(db, user)
