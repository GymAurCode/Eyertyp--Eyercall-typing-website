from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.title import TitleVisualOut


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    # Cloudflare Turnstile response. Optional at the schema level so development
    # deployments without a widget keep working; production rejects a missing
    # token in the endpoint.
    turnstile_token: str | None = Field(default=None, max_length=4096)

    @field_validator("username", "email", mode="before")
    @classmethod
    def strip_registration_identifiers(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=128)
    turnstile_token: str | None = Field(default=None, max_length=4096)


class GoogleAuthRequest(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)
    turnstile_token: str | None = Field(default=None, max_length=4096)


class GoogleVerificationRequired(BaseModel):
    status: str = "verification_required"
    message: str
    email: EmailStr
    resend_available_seconds: int


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: "UserOut"


class RefreshRequest(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    display_name: str | None = None
    email: EmailStr
    role: str
    avatar_url: str | None = None
    created_at: datetime
    is_email_verified: bool = False
    email_verified_at: datetime | None = None
    title: TitleVisualOut | None = None


class MessageResponse(BaseModel):
    message: str


class SendVerificationRequest(BaseModel):
    turnstile_token: str | None = Field(default=None, max_length=4096)


class SendVerificationResponse(BaseModel):
    message: str
    email: EmailStr
    resend_available_seconds: int


class EmailVerificationStatus(BaseModel):
    email: EmailStr
    is_email_verified: bool
    email_verified_at: datetime | None = None
    resend_available_seconds: int = 0


class VerifyEmailResponse(BaseModel):
    message: str
    is_email_verified: bool
    access_token: str
    refresh_token: str
    user: UserOut


class ChangeEmailRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    turnstile_token: str | None = Field(default=None, max_length=4096)


class PasswordResetRequest(BaseModel):
    email: EmailStr
    turnstile_token: str | None = Field(default=None, max_length=4096)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=1, max_length=256)
    password: str = Field(min_length=8, max_length=128)


UserOut.model_rebuild()