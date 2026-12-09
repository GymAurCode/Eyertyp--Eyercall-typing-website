"""Email verification, Turnstile and competitive gating.

These tests exercise the real FastAPI routes against the temporary SQLite
database. Resend is never called: the test environment captures rendered email
messages in app.services.email.OUTBOX.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import pytest

from app.config import get_settings
from app.models import EmailVerificationToken, LeaderboardEntry, TestResult as TypingTestResult, User
from app.services import email as email_service
from app.services import turnstile as turnstile_service


from conftest import perfect_run, start_test


def _register(client, username="bob", email="bob@example.com", password="password123"):
    res = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password},
    )
    assert res.status_code == 201, res.text
    return res.json()


def _latest_token(email: str) -> str:
    messages = [message for message in email_service.OUTBOX if message["to"] == email]
    assert messages, f"no verification email captured for {email}"
    match = re.search(r"token=([A-Za-z0-9_\-]+)", messages[-1]["text"])
    assert match, "verification URL missing from the plain-text email"
    return match.group(1)


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def _clear_outbox():
    email_service.OUTBOX.clear()
    yield
    email_service.OUTBOX.clear()


def test_new_registration_is_unverified_and_sends_one_email(client, db):
    data = _register(client)

    assert data["user"]["is_email_verified"] is False
    token = db.query(EmailVerificationToken).one()
    assert token.updated_at is not None
    assert len(email_service.OUTBOX) == 1
    message = email_service.OUTBOX[0]
    assert message["to"] == "bob@example.com"
    assert message["subject"] == "Verify your email address — EyerType"
    assert "EyerType" in message["html"]
    assert "Verify Email Address" in message["html"]
    assert "24 hours" in message["text"]


def test_unverified_session_cannot_access_protected_apis_or_refresh(client):
    registration = _register(client)
    headers = _auth(registration["access_token"])

    protected = client.get("/api/stats/analytics", headers=headers)
    assert protected.status_code == 403
    refreshed = client.post(
        "/api/auth/refresh",
        json={"refresh_token": registration["refresh_token"]},
    )
    assert refreshed.status_code == 403
    # Account self-service needed to complete verification remains available.
    assert client.get("/api/users/me", headers=headers).status_code == 200
    assert client.get("/api/auth/email-verification-status", headers=headers).status_code == 200


def test_verification_email_can_be_resent_after_cooldown(client, db):
    data = _register(client)
    headers = _auth(data["access_token"])

    # The registration email starts the cooldown, so the immediate retry is
    # rejected instead of sending a duplicate message.
    blocked = client.post("/api/auth/send-verification", json={}, headers=headers)
    assert blocked.status_code == 429
    assert len(email_service.OUTBOX) == 1

    from app.models import EmailVerificationToken

    token = db.query(EmailVerificationToken).first()
    token.created_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db.commit()

    sent = client.post("/api/auth/send-verification", json={}, headers=headers)
    assert sent.status_code == 200, sent.text
    assert sent.json()["email"] == "bob@example.com"
    assert len(email_service.OUTBOX) == 2

    # The second message invalidated the first link.
    first_token = _latest_token("bob@example.com")
    status = client.get(f"/api/auth/verify-email?token={first_token}")
    assert status.status_code == 200


def test_existing_unverified_login_reports_unverified(client):
    _register(client)
    res = client.post(
        "/api/auth/login",
        json={"identifier": "bob", "password": "password123"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["user"]["is_email_verified"] is False


def test_verified_login_reports_verified(client, db):
    data = _register(client)
    token = _latest_token("bob@example.com")
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200

    res = client.post(
        "/api/auth/login",
        json={"identifier": "bob@example.com", "password": "password123"},
    )
    assert res.status_code == 200
    body = res.json()["user"]
    assert body["is_email_verified"] is True
    assert body["email_verified_at"] is not None


def test_valid_token_verifies_and_updates_status(client):
    data = _register(client)
    headers = _auth(data["access_token"])
    token = _latest_token("bob@example.com")

    before = client.get("/api/auth/email-verification-status", headers=headers).json()
    assert before["is_email_verified"] is False

    ok = client.get(f"/api/auth/verify-email?token={token}")
    assert ok.status_code == 200, ok.text
    assert ok.json()["is_email_verified"] is True

    after = client.get("/api/auth/email-verification-status", headers=headers).json()
    assert after["is_email_verified"] is True


def test_expired_token_is_rejected(client, db):
    _register(client)
    token = _latest_token("bob@example.com")
    row = db.query(EmailVerificationToken).first()
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()

    res = client.get(f"/api/auth/verify-email?token={token}")
    assert res.status_code == 400
    assert "invalid or has expired" in res.json()["detail"]


def test_reused_token_is_rejected(client):
    _register(client)
    token = _latest_token("bob@example.com")
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200

    replay = client.get(f"/api/auth/verify-email?token={token}")
    assert replay.status_code == 400


def test_invalid_token_is_rejected(client):
    res = client.get("/api/auth/verify-email?token=not-a-real-token")
    assert res.status_code == 400
    assert "invalid or has expired" in res.json()["detail"]


def test_resend_is_rate_limited_per_window(client, db, monkeypatch):
    data = _register(client)
    headers = _auth(data["access_token"])

    from app.models import EmailVerificationToken

    row = db.query(EmailVerificationToken).first()
    row.created_at = datetime.now(timezone.utc) - timedelta(minutes=90)
    db.commit()

    settings = get_settings()
    monkeypatch.setattr(settings, "EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", 0)
    for _ in range(settings.RATE_LIMIT_VERIFICATION_RESEND_PER_HOUR):
        res = client.post("/api/auth/send-verification", json={}, headers=headers)
        assert res.status_code == 200, res.text
    blocked = client.post("/api/auth/send-verification", json={}, headers=headers)
    assert blocked.status_code == 429


def test_email_change_resets_verification_and_mails_the_new_address(client, db):
    data = _register(client)
    headers = _auth(data["access_token"])
    token = _latest_token("bob@example.com")
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200

    changed = client.post(
        "/api/auth/change-email",
        json={"email": "bob.new@example.com", "password": "password123"},
        headers=headers,
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["email"] == "bob.new@example.com"

    status = client.get("/api/auth/email-verification-status", headers=headers)
    assert status.json()["is_email_verified"] is False
    assert _latest_token("bob.new@example.com")

    wrong_password = client.post(
        "/api/auth/change-email",
        json={"email": "other@example.com", "password": "wrong-password"},
        headers=headers,
    )
    assert wrong_password.status_code == 400


def test_turnstile_accepts_a_valid_siteverify_response(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "test-secret")
    monkeypatch.setattr(settings, "TURNSTILE_EXPECTED_HOSTNAME", "www.eyertype.com")
    monkeypatch.setattr(settings, "TURNSTILE_EXPECTED_ACTION", "register")
    siteverify_payloads = []

    def accept_siteverify(payload):
        siteverify_payloads.append(payload)
        return {
            "success": True,
            "hostname": "www.eyertype.com",
            "action": "register",
            "challenge_ts": datetime.now(timezone.utc).isoformat(),
        }

    monkeypatch.setattr(
        turnstile_service,
        "_post_siteverify",
        accept_siteverify,
    )

    res = client.post(
        "/api/auth/register",
        json={
            "username": "captcha",
            "email": "captcha@example.com",
            "password": "password123",
            "turnstile_token": "valid-token",
        },
    )
    assert res.status_code == 201, res.text
    assert siteverify_payloads[0]["secret"] == "test-secret"
    assert siteverify_payloads[0]["response"] == "valid-token"


def test_turnstile_rejects_missing_and_invalid_tokens(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "test-secret")

    missing = client.post(
        "/api/auth/register",
        json={"username": "nocaptcha", "email": "nocaptcha@example.com", "password": "password123"},
    )
    assert missing.status_code == 400

    monkeypatch.setattr(
        turnstile_service,
        "_post_siteverify",
        lambda payload: {"success": False, "error-codes": ["invalid-input-response"]},
    )
    invalid = client.post(
        "/api/auth/register",
        json={
            "username": "badcaptcha",
            "email": "badcaptcha@example.com",
            "password": "password123",
            "turnstile_token": "stolen-token",
        },
    )
    assert invalid.status_code == 400


def test_production_without_turnstile_secret_fails_closed(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "")

    res = client.post(
        "/api/auth/register",
        json={"username": "prod", "email": "prod@example.com", "password": "password123"},
    )
    assert res.status_code == 503


def _complete_run(client, headers, wpm=100):
    session = start_test(client, headers)
    max_ms = (session.get("duration_seconds") or 0) * 1000 or None
    events = perfect_run(session["text"], wpm=wpm, max_ms=max_ms)
    session_id = session["session_id"]
    res = client.post(
        f"/api/tests/{session_id}/complete",
        json={"keystrokes": events},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    return res.json()


def test_unverified_user_cannot_submit_protected_test_results(client, db):
    data = _register(client)
    headers = _auth(data["access_token"])

    session = start_test(client, headers)
    events = perfect_run(session["text"], wpm=100)
    response = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={"keystrokes": events},
        headers=headers,
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Log in to save your test result"
    assert db.query(TypingTestResult).count() == 0
    assert db.query(LeaderboardEntry).count() == 0


def test_verified_user_submission_enters_the_leaderboard(client, db):
    from conftest import mark_email_verified

    data = _register(client)
    mark_email_verified("bob")
    headers = _auth(data["access_token"])

    body = _complete_run(client, headers)
    assert body["result"]["result_status"] == "valid"
    assert body["rank"] is not None
    assert db.query(LeaderboardEntry).count() == 1


def test_verification_preserves_id_password_results_and_sessions(client, db):
    data = _register(client)
    first_token = _latest_token("bob@example.com")
    first_verify = client.get(f"/api/auth/verify-email?token={first_token}")
    assert first_verify.status_code == 200
    headers = _auth(first_verify.json()["access_token"])

    user = db.query(User).filter(User.username == "bob").one()
    original_id = user.id
    original_hash = user.password_hash
    _complete_run(client, headers)
    result_count = db.query(TypingTestResult).filter(TypingTestResult.user_id == user.id).count()
    assert result_count == 1

    changed = client.post(
        "/api/auth/change-email",
        json={"email": "bob-new@example.com", "password": "password123"},
        headers=headers,
    )
    assert changed.status_code == 200, changed.text
    db.expire_all()
    assert db.query(User).filter(User.id == original_id).one().is_email_verified is False
    next_token = _latest_token("bob-new@example.com")
    next_verify = client.get(f"/api/auth/verify-email?token={next_token}")
    assert next_verify.status_code == 200, next_verify.text

    db.expire_all()
    user = db.query(User).filter(User.username == "bob").one()
    assert user.id == original_id
    assert user.password_hash == original_hash
    assert user.is_email_verified is True
    assert user.email == "bob-new@example.com"
    assert db.query(TypingTestResult).filter(TypingTestResult.user_id == original_id).count() == result_count

    # The refresh token issued at registration is still valid; no session reset.
    refreshed = client.post(
        "/api/auth/refresh",
        json={"refresh_token": data["refresh_token"]},
    )
    assert refreshed.status_code == 200
