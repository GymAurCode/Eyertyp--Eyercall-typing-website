from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models import BotProfile, RefreshSession, User
from app.rate_limit import client_key, get_rate_limiter
from app.schemas.auth import LoginRequest, MessageResponse, RefreshRequest, RegisterRequest, TokenResponse, UserOut
from app.schemas.title import TitleVisualOut
from app.services.titles import active_equipped_titles
from app.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    sha256,
    verify_password,
)

settings = get_settings()
router = APIRouter(prefix="/api/auth", tags=["auth"])


def _rate_limit(request: Request, identifier: str) -> None:
    limiter = get_rate_limiter()
    key = f"auth:{client_key(request)}:{identifier}"
    allowed, _ = limiter.allow(key, settings.RATE_LIMIT_AUTH_PER_MINUTE)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many attempts, slow down")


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


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "register")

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
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _issue_tokens(db, user, request)


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request, "login")

    identifier = body.identifier.strip().lower()
    user = (
        db.query(User)
        .filter(or_(User.username == identifier, User.email == identifier))
        .first()
    )
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")
    return _issue_tokens(db, user, request)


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

    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return _issue_tokens(db, user, request)


@router.post("/logout", response_model=MessageResponse)
def logout(body: RefreshRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    token_hash = sha256(body.refresh_token)
    session = db.query(RefreshSession).filter(RefreshSession.token_hash == token_hash).first()
    if session is not None and session.user_id == user.id:
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return MessageResponse(message="Logged out")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _user_out(db, user)