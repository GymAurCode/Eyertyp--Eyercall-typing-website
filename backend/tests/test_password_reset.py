from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse, parse_qs

import pytest

from app.api import auth as auth_api
from app.config import get_settings
from app.models import PasswordResetToken, RefreshSession
from app.services import email as email_service


def _register(client, username="reset_user", email="reset@example.com"):
    response = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": "old-password"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _latest_reset_token(email: str) -> str:
    messages = [message for message in email_service.OUTBOX if message["to"] == email]
    assert messages, f"no password reset email captured for {email}"
    match = re.search(r"https?://\S+", messages[-1]["text"])
    assert match, "password reset URL missing from email"
    token = parse_qs(urlparse(match.group()).query).get("token")
    assert token and token[0]
    return token[0]


@pytest.fixture(autouse=True)
def _clear_outbox(monkeypatch):
    email_service.OUTBOX.clear()
    monkeypatch.setattr(auth_api, "_require_captcha", lambda *args, **kwargs: None)
    yield
    email_service.OUTBOX.clear()


def test_reset_request_is_generic_and_emails_existing_account(client):
    _register(client)
    known = client.post(
        "/api/auth/password-reset/request",
        json={"email": "reset@example.com"},
    )
    unknown = client.post(
        "/api/auth/password-reset/request",
        json={"email": "missing@example.com"},
    )

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    reset_messages = [
        message
        for message in email_service.OUTBOX
        if message["subject"] == "Reset your password — EyerType"
    ]
    assert len(reset_messages) == 1
    assert "60 minutes" in reset_messages[0]["text"]


def test_reset_token_changes_password_once_and_revokes_refresh_sessions(client, db):
    _register(client)
    client.post(
        "/api/auth/password-reset/request",
        json={"email": "reset@example.com"},
    )
    token = _latest_reset_token("reset@example.com")

    response = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "password": "new-password"},
    )
    assert response.status_code == 200, response.text
    assert db.query(RefreshSession).filter(RefreshSession.revoked_at.is_(None)).count() == 0

    logged_in = client.post(
        "/api/auth/login",
        json={"identifier": "reset@example.com", "password": "new-password"},
    )
    assert logged_in.status_code == 200
    replay = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "password": "another-password"},
    )
    assert replay.status_code == 400
    old_password = client.post(
        "/api/auth/login",
        json={"identifier": "reset@example.com", "password": "old-password"},
    )
    assert old_password.status_code == 401


def test_expired_reset_token_is_rejected(client, db):
    _register(client)
    client.post(
        "/api/auth/password-reset/request",
        json={"email": "reset@example.com"},
    )
    token = _latest_reset_token("reset@example.com")
    row = db.query(PasswordResetToken).one()
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()

    response = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "password": "new-password"},
    )
    assert response.status_code == 400
    assert "invalid or has expired" in response.json()["detail"]


def test_reset_request_cooldown_prevents_duplicate_email(client, db, monkeypatch):
    _register(client)
    settings = get_settings()
    monkeypatch.setattr(settings, "PASSWORD_RESET_RESEND_COOLDOWN_SECONDS", 60)

    first = client.post(
        "/api/auth/password-reset/request",
        json={"email": "reset@example.com"},
    )
    second = client.post(
        "/api/auth/password-reset/request",
        json={"email": "reset@example.com"},
    )
    assert first.status_code == second.status_code == 200
    assert sum(
        message["subject"] == "Reset your password — EyerType"
        for message in email_service.OUTBOX
    ) == 1
    assert db.query(PasswordResetToken).count() == 1

