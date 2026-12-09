from datetime import datetime, timedelta, timezone

import pytest

from app.models import User
from app.services.google_auth import GoogleAuthError, verify_google_identity


def _claims(**overrides):
    claims = {
        "iss": "https://accounts.google.com",
        "aud": "web-client-id",
        "sub": "google-subject-1",
        "email": "new.person+typing@example.com",
        "email_verified": True,
        "exp": (datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp(),
    }
    return {**claims, **overrides}


def test_google_verifier_accepts_verified_identity_and_rejects_bad_claims(monkeypatch):
    from app.services import google_auth

    monkeypatch.setattr(google_auth.id_token, "verify_oauth2_token", lambda *_args, **_kwargs: _claims())
    assert verify_google_identity("opaque-google-id-token", "web-client-id") == {
        "sub": "google-subject-1",
        "email": "new.person+typing@example.com",
    }

    for bad_claims in (
        {"iss": "https://attacker.example"},
        {"aud": "different-client"},
        {"sub": ""},
        {"email_verified": False},
        {"exp": 1},
        {"exp": "not-a-time"},
    ):
        monkeypatch.setattr(
            google_auth.id_token,
            "verify_oauth2_token",
            lambda *_args, claims=bad_claims, **_kwargs: _claims(**claims),
        )
        with pytest.raises(GoogleAuthError):
            verify_google_identity("opaque-google-id-token", "web-client-id")


def _mock_identity(monkeypatch, *, subject="google-subject-1", email="new.person@example.com"):
    from app.api import auth

    monkeypatch.setattr(auth.settings, "GOOGLE_CLIENT_ID", "web-client-id")
    monkeypatch.setattr(
        auth,
        "verify_google_identity",
        lambda credential, audience: (
            {"sub": subject, "email": email}
            if credential == "valid-google-id-token" and audience == "web-client-id"
            else (_ for _ in ()).throw(GoogleAuthError("invalid"))
        ),
    )


def test_google_endpoint_fails_closed_when_unconfigured_or_token_invalid(client, monkeypatch):
    from app.api import auth

    monkeypatch.setattr(auth.settings, "GOOGLE_CLIENT_ID", "")
    unavailable = client.post("/api/auth/google", json={"credential": "anything"})
    assert unavailable.status_code == 503
    assert unavailable.json()["detail"] == "Google sign-in is not configured"

    monkeypatch.setattr(auth.settings, "GOOGLE_CLIENT_ID", "web-client-id")
    monkeypatch.setattr(
        auth,
        "verify_google_identity",
        lambda *_args: (_ for _ in ()).throw(GoogleAuthError("invalid")),
    )
    invalid = client.post("/api/auth/google", json={"credential": "bad-token"})
    assert invalid.status_code == 401


def test_google_auth_creates_verified_account_and_issues_app_session(client, db, monkeypatch):
    _mock_identity(monkeypatch)
    response = client.post(
        "/api/auth/google",
        json={"credential": "valid-google-id-token"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["access_token"] and payload["refresh_token"]
    assert payload["user"]["is_email_verified"] is True
    assert 3 <= len(payload["user"]["username"]) <= 32
    assert payload["user"]["username"].replace("_", "").isalnum()
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    assert user.google_subject == "google-subject-1"
    assert user.password_hash != "valid-google-id-token"
    assert user.email_verified_at is not None
    again = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert again.status_code == 200
    assert again.json()["user"]["id"] == payload["user"]["id"]


def test_google_auth_safely_links_verified_email_without_changing_password(client, db, monkeypatch):
    registered = client.post(
        "/api/auth/register",
        json={"username": "existing", "email": "new.person@example.com", "password": "password123"},
    )
    assert registered.status_code == 201
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    old_password_hash = user.password_hash

    _mock_identity(monkeypatch)
    response = client.post(
        "/api/auth/google",
        json={"credential": "valid-google-id-token"},
    )
    assert response.status_code == 200, response.text
    db.refresh(user)
    assert user.google_subject == "google-subject-1"
    assert user.password_hash == old_password_hash
    assert user.is_email_verified is True


def test_google_auth_rejects_conflicting_subject_and_inactive_accounts(client, db, monkeypatch):
    client.post(
        "/api/auth/register",
        json={"username": "existing", "email": "new.person@example.com", "password": "password123"},
    )
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    user.google_subject = "different-google-subject"
    db.commit()
    _mock_identity(monkeypatch)
    conflict = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert conflict.status_code == 409

    user.google_subject = "google-subject-1"
    user.is_active = False
    db.commit()
    inactive = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert inactive.status_code == 403
