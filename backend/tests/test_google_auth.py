from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import pytest

from app.models import EmailVerificationToken, User
from app.services import email as email_service
from app.services.google_auth import GoogleAuthError, verify_google_identity
from app.services.turnstile import TurnstileError


@pytest.fixture(autouse=True)
def clear_outbox():
    email_service.OUTBOX.clear()
    yield
    email_service.OUTBOX.clear()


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

    monkeypatch.setattr(auth.settings, "TURNSTILE_SECRET_KEY", "")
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


def test_google_auth_requires_server_verified_turnstile_token_when_configured(client, monkeypatch):
    from app.api import auth

    _mock_identity(monkeypatch)
    monkeypatch.setattr(auth.settings, "TURNSTILE_SECRET_KEY", "configured-secret")
    verified_action_sets = []

    def reject_invalid(token, **kwargs):
        verified_action_sets.append(kwargs["allowed_actions"])
        if token != "real-token":
            raise TurnstileError("invalid")

    monkeypatch.setattr(auth, "verify_turnstile_token", reject_invalid)
    missing = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert missing.status_code == 400
    assert missing.json()["detail"] == "Security check failed. Please complete the challenge and try again."

    invalid = client.post(
        "/api/auth/google",
        json={
            "credential": "valid-google-id-token",
            "turnstile_token": "fake-token",
        },
    )
    assert invalid.status_code == 400

    valid_token = client.post(
        "/api/auth/google",
        json={
            "credential": "valid-google-id-token",
            "turnstile_token": "real-token",
        },
    )
    assert valid_token.status_code == 200
    assert valid_token.json()["status"] == "verification_required"
    assert verified_action_sets == [
        {"login", "register", "google"},
        {"login", "register", "google"},
        {"login", "register", "google"},
    ]


@pytest.mark.parametrize("page_action", ["login", "register"])
def test_google_auth_matches_siteverify_action_to_the_widget(client, db, monkeypatch, page_action):
    from app.api import auth
    from app.services import turnstile

    _mock_identity(monkeypatch)
    monkeypatch.setattr(auth.settings, "TURNSTILE_SECRET_KEY", "configured-secret")
    monkeypatch.setattr(auth.settings, "TURNSTILE_EXPECTED_HOSTNAME", "eyertype.com")
    monkeypatch.setattr(auth.settings, "TURNSTILE_EXPECTED_ACTION", "")
    siteverify_payloads = []

    def accept_siteverify(payload):
        siteverify_payloads.append(payload)
        return {
            "success": True,
            "hostname": "eyertype.com",
            "action": page_action,
            "challenge_ts": datetime.now(timezone.utc).isoformat(),
        }

    monkeypatch.setattr(turnstile, "_post_siteverify", accept_siteverify)

    if page_action == "login":
        db.add(
            User(
                username="googleuser",
                email="new.person@example.com",
                password_hash="unused",
                google_subject="google-subject-1",
                is_active=True,
                is_email_verified=True,
            )
        )
        db.commit()

    response = client.post(
        "/api/auth/google",
        json={
            "credential": "valid-google-id-token",
            "turnstile_token": "fresh-token",
        },
    )
    assert response.status_code == 200, response.text
    if page_action == "login":
        assert response.json()["access_token"]
    else:
        assert response.json()["status"] == "verification_required"
    assert siteverify_payloads == [
        {
            "secret": "configured-secret",
            "response": "fresh-token",
            "remoteip": "testclient",
        }
    ]


@pytest.mark.parametrize(
    "error_code",
    ["invalid-input-response", "timeout-or-duplicate"],
)
def test_google_auth_rejects_invalid_expired_and_reused_turnstile_tokens(
    client, monkeypatch, error_code
):
    from app.api import auth
    from app.services import turnstile

    _mock_identity(monkeypatch)
    monkeypatch.setattr(auth.settings, "TURNSTILE_SECRET_KEY", "configured-secret")
    monkeypatch.setattr(
        turnstile,
        "_post_siteverify",
        lambda _payload: {"success": False, "error-codes": [error_code]},
    )

    response = client.post(
        "/api/auth/google",
        json={
            "credential": "valid-google-id-token",
            "turnstile_token": "single-use-token",
        },
    )
    assert response.status_code == 400
    assert response.json()["detail"] == (
        "Security check failed. Please complete the challenge and try again."
    )


@pytest.mark.parametrize(
    ("hostname", "action"),
    [
        ("attacker.example", "login"),
        ("eyertype.com", "send_verification"),
        ("eyertype.com", ""),
    ],
)
def test_google_auth_rejects_siteverify_metadata_mismatch(
    client, monkeypatch, hostname, action
):
    from app.api import auth
    from app.services import turnstile

    _mock_identity(monkeypatch)
    monkeypatch.setattr(auth.settings, "TURNSTILE_SECRET_KEY", "configured-secret")
    monkeypatch.setattr(auth.settings, "TURNSTILE_EXPECTED_HOSTNAME", "eyertype.com")
    monkeypatch.setattr(auth.settings, "TURNSTILE_EXPECTED_ACTION", "")
    monkeypatch.setattr(
        turnstile,
        "_post_siteverify",
        lambda _payload: {
            "success": True,
            "hostname": hostname,
            "action": action,
            "challenge_ts": datetime.now(timezone.utc).isoformat(),
        },
    )

    response = client.post(
        "/api/auth/google",
        json={
            "credential": "valid-google-id-token",
            "turnstile_token": "fresh-token",
        },
    )
    assert response.status_code == 400
    assert response.json()["detail"] == (
        "Security check failed. Please complete the challenge and try again."
    )


def test_new_google_account_requires_eyertype_verification_before_session(client, db, monkeypatch):
    _mock_identity(monkeypatch)
    response = client.post(
        "/api/auth/google",
        json={"credential": "valid-google-id-token"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "verification_required"
    assert payload["email"] == "new.person@example.com"
    assert "access_token" not in payload and "refresh_token" not in payload
    assert len(email_service.OUTBOX) == 1
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    assert user.google_subject == "google-subject-1"
    assert user.is_email_verified is False
    assert user.email_verified_at is None
    assert user.password_hash != "valid-google-id-token"
    assert db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.used_at.is_(None),
    ).count() == 1

    manual = client.post(
        "/api/auth/register",
        json={"username": "manual", "email": "manual@example.com", "password": "password123"},
    )
    denied = client.get(
        "/api/stats/analytics",
        headers={"Authorization": f"Bearer {manual.json()['access_token']}"},
    )
    assert denied.status_code == 403


def test_google_resend_obeys_cooldown_without_creating_duplicate_tokens(client, db, monkeypatch):
    _mock_identity(monkeypatch)
    first = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert first.status_code == 200
    assert first.json()["status"] == "verification_required"
    initial_token = db.query(EmailVerificationToken).one()

    second = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert second.status_code == 200
    assert second.json()["status"] == "verification_required"
    assert second.json()["resend_available_seconds"] > 0
    assert len(email_service.OUTBOX) == 1
    assert db.query(EmailVerificationToken).filter(EmailVerificationToken.used_at.is_(None)).count() == 1

    initial_token.created_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db.commit()
    resent = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert resent.status_code == 200
    assert resent.json()["status"] == "verification_required"
    assert len(email_service.OUTBOX) == 2
    assert db.query(EmailVerificationToken).filter(EmailVerificationToken.used_at.is_(None)).count() == 1


def test_google_verified_identity_does_not_skip_eyertype_email_verification(client, db, monkeypatch):
    from app.api import auth

    registered = client.post(
        "/api/auth/register",
        json={"username": "existing", "email": "new.person@example.com", "password": "password123"},
    )
    assert registered.status_code == 201
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    old_password_hash = user.password_hash

    _mock_identity(monkeypatch)
    response = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "verification_required"
    assert "access_token" not in payload
    db.refresh(user)
    assert user.google_subject == "google-subject-1"
    assert user.password_hash == old_password_hash
    assert user.is_email_verified is False

    link = next(
        line.strip()
        for line in email_service.OUTBOX[-1]["text"].splitlines()
        if "/verify-email?" in line
    )
    verification_token = parse_qs(urlparse(link).query)["token"][0]
    verified = client.get(f"/api/auth/verify-email?token={verification_token}")
    assert verified.status_code == 200, verified.text
    body = verified.json()
    assert body["is_email_verified"] is True
    assert body["access_token"] and body["refresh_token"]
    assert body["user"]["is_email_verified"] is True
    db.refresh(user)
    assert user.is_email_verified is True


def test_verified_google_account_gets_session_without_another_verification_email(client, db, monkeypatch):
    _mock_identity(monkeypatch)
    user_response = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    user.is_email_verified = True
    user.email_verified_at = datetime.now(timezone.utc)
    db.commit()
    email_service.OUTBOX.clear()

    response = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert response.status_code == 200
    assert response.json()["access_token"]
    assert response.json()["user"]["is_email_verified"] is True
    assert email_service.OUTBOX == []
    assert user_response.json()["status"] == "verification_required"


def test_failed_google_verification_email_leaves_no_usable_token(client, db, monkeypatch):
    from app.api import auth

    _mock_identity(monkeypatch)

    def fail_delivery(**_kwargs):
        raise email_service.EmailDeliveryError("provider failure")

    monkeypatch.setattr(auth.email_service, "send_verification_email", fail_delivery)
    response = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert response.status_code == 502
    assert db.query(EmailVerificationToken).filter(
        EmailVerificationToken.used_at.is_(None)
    ).count() == 0
    user = db.query(User).filter(User.email == "new.person@example.com").one()
    assert user.is_email_verified is False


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
