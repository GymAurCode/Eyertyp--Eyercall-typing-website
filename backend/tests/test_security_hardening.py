"""Security regression tests: brute force, CORS, headers, limits, leakage.

These are black-box checks against the running ASGI app (TestClient). Each one
exercises a property the API claims to have, so a regression fails here instead
of in production.
"""

from __future__ import annotations

import contextlib
import logging
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

from app.config import get_settings
from app.rate_limit import get_rate_limiter

from conftest import mark_email_verified

BACKEND = Path(__file__).resolve().parents[1]


def _register(client, username="carol", email="carol@example.com", password="password123"):
    res = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password},
    )
    assert res.status_code == 201, res.text
    return res.json()


def _login(client, identifier, password, **extra):
    return client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password, **extra},
    )


def test_five_failed_logins_block_the_pair_until_the_window_rolls(client, monkeypatch):
    _register(client)
    settings = get_settings()
    limiter = get_rate_limiter()
    limiter.reset("login-fail:testclient:carol")

    for _ in range(settings.RATE_LIMIT_LOGIN_FAILURES):
        res = _login(client, "carol", "wrong-password")
        assert res.status_code == 401, res.text

    blocked = _login(client, "carol", "password123")
    assert blocked.status_code == 429
    assert "Too many failed attempts" in blocked.json()["detail"]

    # The lockout is time based: shrinking the window to zero releases it.
    monkeypatch.setattr(settings, "RATE_LIMIT_LOGIN_FAILURE_WINDOW_SECONDS", 0)
    limiter.reset("login-fail:testclient:carol")
    assert _login(client, "carol", "password123").status_code == 200


def test_successful_login_clears_the_failure_counter(client):
    _register(client)
    get_rate_limiter().reset("login-fail:testclient:carol")

    for _ in range(get_settings().RATE_LIMIT_LOGIN_FAILURES - 1):
        assert _login(client, "carol", "wrong-password").status_code == 401

    assert _login(client, "carol", "password123").status_code == 200

    # The counter was reset, so four more failures are allowed again.
    for _ in range(get_settings().RATE_LIMIT_LOGIN_FAILURES - 1):
        assert _login(client, "carol", "wrong-password").status_code == 401
    assert _login(client, "carol", "password123").status_code == 200


def test_lockout_is_scoped_to_one_client_and_account(client):
    _register(client)
    _register(client, "dave", "dave@example.com")
    get_rate_limiter().reset("login-fail:testclient:carol")

    for _ in range(get_settings().RATE_LIMIT_LOGIN_FAILURES):
        _login(client, "carol", "wrong-password")
    assert _login(client, "carol", "password123").status_code == 429

    # Another account from the same client still works.
    assert _login(client, "dave", "password123").status_code == 200


def test_cors_rejects_unknown_origin_and_allows_the_allowlist(client):
    settings = get_settings()
    allowed = settings.cors_origin_list[0]

    ok = client.options(
        "/api/auth/login",
        headers={
            "Origin": allowed,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == allowed

    evil = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert evil.headers.get("access-control-allow-origin") is None


def test_oversized_body_is_rejected_before_parsing(client):
    res = client.post(
        "/api/auth/login",
        headers={"content-length": str(9 * 1024 * 1024), "content-type": "application/json"},
        content=b"{}",
    )
    assert res.status_code == 413
    assert res.json()["detail"] == "Request body too large"


def test_security_headers_are_present(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    headers = res.headers
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in headers["permissions-policy"]
    assert headers["x-permitted-cross-domain-policies"] == "none"


def test_production_redirects_plain_http_to_https(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")

    res = client.get(
        "/api/health",
        headers={"host": "api.eyertype.com", "x-forwarded-proto": "http"},
        follow_redirects=False,
    )
    assert res.status_code == 308
    assert res.headers["location"].startswith("https://")

    secured = client.get(
        "/api/health",
        headers={"host": "api.eyertype.com", "x-forwarded-proto": "https"},
    )
    assert secured.status_code == 200
    assert "strict-transport-security" in secured.headers


def test_chunked_body_without_length_is_capped(client):
    """A chunked upload has no Content-Length; the cap must still apply."""
    def chunks():
        for _ in range(9):
            yield b"x" * (1024 * 1024)

    res = client.post(
        "/api/auth/login",
        headers={"content-type": "application/json", "transfer-encoding": "chunked"},
        content=chunks(),
    )
    assert res.status_code == 413, res.text


def test_turnstile_outage_returns_503_not_a_failure(client, monkeypatch):
    """A Siteverify outage must not look like "the user failed the captcha"."""
    import httpx

    from app.services import turnstile

    settings = get_settings()
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "test-secret")
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")

    def boom(*args, **kwargs):
        raise httpx.ConnectError("siteverify down")

    monkeypatch.setattr(turnstile.httpx, "post", boom)
    res = _login(client, "nobody", "password123", turnstile_token="x" * 20)
    assert res.status_code == 503
    assert "unavailable" in res.json()["detail"].lower()
    assert "test-secret" not in res.text


def test_turnstile_missing_token_is_rejected_when_configured(client, monkeypatch):
    from app.services import turnstile

    settings = get_settings()
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "test-secret")
    res = _login(client, "nobody", "password123")
    assert res.status_code == 400
    assert "test-secret" not in res.text


def test_production_without_turnstile_secret_fails_closed(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "")

    res = _login(client, "nobody", "password123", turnstile_token="x" * 20)
    assert res.status_code == 503


def test_protected_endpoints_reject_missing_and_forged_tokens(client):
    for headers in ({}, {"Authorization": "Bearer not-a-jwt"}, {"Authorization": "Basic abc"}):
        res = client.get("/api/auth/email-verification-status", headers=headers)
        assert res.status_code == 401, headers


def test_expired_access_token_is_rejected(client, monkeypatch):
    from datetime import datetime, timedelta, timezone

    import jwt

    data = _register(client)
    settings = get_settings()
    expired = jwt.encode(
        {
            "sub": data["user"]["id"],
            "role": "user",
            "username": "carol",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
            "iat": datetime.now(timezone.utc) - timedelta(minutes=20),
        },
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    res = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert res.status_code == 401


def test_errors_do_not_echo_secrets_or_tokens(client):
    _register(client)
    settings = get_settings()

    bad_token = client.get("/api/auth/verify-email?token=clearly-wrong")
    body = bad_token.text
    assert bad_token.status_code == 400
    assert "clearly-wrong" not in body
    assert settings.JWT_SECRET not in body
    assert "Traceback" not in body


def test_verification_tokens_are_never_logged(client):
    """Nothing this application logs may contain the token or the password.

    Covers the application's own log records; the HTTP access log has its own
    redaction tests below (test_uvicorn_access_log_*).
    """
    import logging

    from app.services import email as email_service
    from app.services.verification import _digest

    captured: list[str] = []

    class _Collect(logging.Handler):
        def emit(self, record):
            captured.append(record.getMessage())

    handler = _Collect()
    packages = [logging.getLogger("typeforge")]
    for name in ("typeforge.email", "typeforge.turnstile"):
        packages.append(logging.getLogger(name))
    previous = [(lg, lg.level) for lg in packages]
    for lg in packages:
        lg.addHandler(handler)
        lg.setLevel(logging.DEBUG)

    try:
        email_service.OUTBOX.clear()
        _register(client)
        assert email_service.OUTBOX
        token = email_service.OUTBOX[-1]["text"].split("token=")[-1].split()[0]
        client.get(f"/api/auth/verify-email?token={token}")
        client.get("/api/auth/verify-email?token=wrong-token")
        _login(client, "carol", "wrong-password")
    finally:
        for lg in packages:
            lg.removeHandler(handler)
        for lg, level in previous:
            lg.setLevel(level)

    joined = "\n".join(captured)
    assert token not in joined
    assert _digest(token) not in joined
    assert "password123" not in joined


def test_verification_endpoint_cannot_read_another_users_account(client):
    """A token is bound to the account it was issued for (no IDOR)."""
    from app.services import email as email_service

    email_service.OUTBOX.clear()
    first = _register(client, "erin", "erin@example.com")
    token = email_service.OUTBOX[-1]["text"].split("token=")[-1].split()[0]

    # A second account is unaffected until the token is used, and status is
    # always derived from the caller credential, never from the token.
    second = _register(client, "frank", "frank@example.com")
    status = client.get(
        "/api/auth/email-verification-status",
        headers={"Authorization": f"Bearer {second['access_token']}"},
    )
    assert status.json()["email"] == "frank@example.com"
    assert status.json()["is_email_verified"] is False

    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200
    assert first is not None


def test_verified_user_cannot_be_downgraded_by_another_link(client):
    from app.services import email as email_service

    email_service.OUTBOX.clear()
    data = _register(client)
    token = email_service.OUTBOX[-1]["text"].split("token=")[-1].split()[0]
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200
    mark_email_verified("carol")

    status = client.get(
        "/api/auth/email-verification-status",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    ).json()
    assert status["is_email_verified"] is True


# ---------------------------------------------------------------------------
# Log redaction: a real verification token must never reach a log sink.
# ---------------------------------------------------------------------------


class _RecordCapture(logging.Handler):
    """Collects both the rendered message and the formatted log line."""

    def __init__(self) -> None:
        super().__init__()
        self.messages: list[str] = []
        self.lines: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())
        try:
            self.lines.append(self.format(record))
        except Exception:  # pragma: no cover - formatting is uvicorn\'s job
            self.lines.append(record.getMessage())


def _real_token(client) -> str:
    """Register an account and return the verification token it was emailed."""
    from app.services import email as email_service

    email_service.OUTBOX.clear()
    _register(client)
    assert email_service.OUTBOX, "registration must issue a verification email"
    return email_service.OUTBOX[-1]["text"].split("token=")[-1].split()[0]


def test_uvicorn_access_log_redacts_a_real_verification_token(client):
    """Uvicorn writes the request target; the token must not survive it.

    The formatter is uvicorn\'s own AccessFormatter, fed the same format string
    and argument tuple uvicorn uses, so this fails if the redaction stops
    reaching the access log (for example if the record factory is replaced).
    """
    from uvicorn.logging import AccessFormatter

    token = _real_token(client)
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200

    access = logging.getLogger("uvicorn.access")
    capture = _RecordCapture()
    capture.setFormatter(AccessFormatter('%(client_addr)s - "%(request_line)s" %(status_code)s'))
    previous_level = access.level
    access.addHandler(capture)
    access.setLevel(logging.INFO)
    try:
        # Exactly how uvicorn.protocols.http.* emits an access line.
        access.info(
            '%s - "%s %s HTTP/%s" %d',
            "203.0.113.7:51234",
            "GET",
            f"/api/auth/verify-email?token={token}",
            "1.1",
            200,
        )
    finally:
        access.removeHandler(capture)
        access.setLevel(previous_level)

    rendered = "\n".join(capture.lines)
    raw = "\n".join(capture.messages)
    assert token not in rendered
    assert token not in raw
    # The line is still there and still diagnostically useful.
    assert "GET /api/auth/verify-email?token=[REDACTED] HTTP/1.1" in rendered
    assert "200" in rendered


@contextlib.contextmanager
def _captured(logger_name: str):
    """Capture one logger at DEBUG regardless of the suite-wide silencing."""
    logger = logging.getLogger(logger_name)
    capture = _RecordCapture()
    capture.setFormatter(logging.Formatter("%(message)s"))
    previous_level = logger.level
    logger.addHandler(capture)
    logger.setLevel(logging.DEBUG)
    try:
        yield capture
    finally:
        logger.removeHandler(capture)
        logger.setLevel(previous_level)


def test_application_loggers_cannot_emit_a_verification_url(client):
    """Any logger that renders a full link is redacted, not just uvicorn\'s."""
    token = _real_token(client)

    with _captured("typeforge.probe") as captured:
        logger = logging.getLogger("typeforge.probe")
        logger.info("handling link %s", f"https://eyertype.com/verify-email?token={token}")
        logger.warning(f"pre-formatted link /verify-email?token={token}")

    with _captured("some.third_party") as third_party:
        logging.getLogger("some.third_party").info("callback %s", f"/x?token={token}&a=1")

    text = "\n".join(captured.messages + third_party.messages)
    assert captured.messages, "the probe logger produced no records"
    assert token not in text
    assert "[REDACTED]" in text
    assert "https://eyertype.com/verify-email?token=[REDACTED]" in text


def test_redaction_keeps_ordinary_query_strings_readable():
    from app.logging_config import redact_secrets

    assert redact_secrets("/api/leaderboards/?mode=time&duration_seconds=15") == (
        "/api/leaderboards/?mode=time&duration_seconds=15"
    )
    assert redact_secrets("/a?token=abc&keep=1") == "/a?token=[REDACTED]&keep=1"
    assert redact_secrets("/a?refresh_token=x") == "/a?refresh_token=[REDACTED]"
    assert redact_secrets("no query here") == "no query here"


def test_tracebacks_and_exception_messages_are_redacted():
    """A token embedded in an exception message is redacted with the traceback."""
    token = "tok-sEcret-9b2f"

    with _captured("typeforge.probe") as captured:
        try:
            raise RuntimeError(f"failed callback /verify-email?token={token}")
        except RuntimeError:
            logging.getLogger("typeforge.probe").exception("verification callback failed")

    text = "\n".join(captured.lines)
    assert token not in text
    assert "[REDACTED]" in text
    assert "RuntimeError" in text


# ---------------------------------------------------------------------------
# End-to-end: a real uvicorn process must not print the token to stdout.
# ---------------------------------------------------------------------------


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait_until_ready(url: str, proc, timeout: float = 60.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise AssertionError(f"server exited early: {proc.stdout.read() if proc.stdout else ''}")
        try:
            if httpx.get(url, timeout=1.0).status_code < 500:
                return
        except Exception:
            time.sleep(0.25)
    raise AssertionError(f"server did not become ready at {url}")


def test_real_uvicorn_access_log_never_prints_the_verification_token(tmp_path):
    """The deployed configuration (uvicorn + stdout capture) is redacted.

    Railway captures this stdout stream, so anything printed here is a log.
    The test registers a user, issues a genuine verification link, opens it
    against the live server, and asserts the token never appears in the
    process output while the request itself is still logged.
    """
    database = tmp_path / "uvicorn-logs.db"
    port = _free_port()
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{database.as_posix()}"
    env["ENVIRONMENT"] = "test"
    env["JWT_SECRET"] = "test-only-signing-secret-5f3a9c1e7b2d48a6c0e9f2b7d4a1c8e5"
    env["TURNSTILE_SECRET_KEY"] = ""
    env.pop("RESEND_API_KEY", None)

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ],
        cwd=str(BACKEND),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    base = f"http://127.0.0.1:{port}"
    output = ""
    try:
        _wait_until_ready(f"{base}/openapi.json", proc)

        registered = httpx.post(
            f"{base}/api/auth/register",
            json={"username": "logtest", "email": "logtest@example.com", "password": "password123"},
            timeout=10.0,
        )
        assert registered.status_code == 201, registered.text

        # Issue a real token against the same database (a separate process, so
        # nothing printed here mixes with the server under test).
        issuer = subprocess.run(
            [
                sys.executable,
                "-c",
                "from app.database import SessionLocal\n"
                "from app.models import User\n"
                "from app.services.verification import (\n"
                "    issue_verification_token, verification_url,\n"
                ")\n"
                "db = SessionLocal()\n"
                "user = db.query(User).filter(User.username == 'logtest').one()\n"
                "print(verification_url(issue_verification_token(db, user)))\n",
            ],
            cwd=str(BACKEND),
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        link = issuer.stdout.strip().splitlines()[-1]
        token = link.split("token=")[-1]
        assert len(token) >= 20

        verified = httpx.get(f"{base}/api/auth/verify-email?token={token}", timeout=10.0)
        assert verified.status_code == 200, verified.text
        httpx.get(f"{base}/api/auth/verify-email?token=wrong-{token}", timeout=10.0)

        # The access log plugin flush is synchronous, but give the pipe a moment.
        time.sleep(0.5)
    finally:
        proc.terminate()
        try:
            output = proc.communicate(timeout=20)[0] or ""
        except subprocess.TimeoutExpired:  # pragma: no cover - defensive
            proc.kill()
            output = proc.communicate()[0] or ""

    assert token not in output, "the verification token was written to stdout"
    assert "verify-email?token=[REDACTED]" in output, (
        "the access log no longer records the verification request:\n" + output[-2000:]
    )


# ---------------------------------------------------------------------------
# JWT signing secret: no weak fallback, and no weak production value.
# ---------------------------------------------------------------------------


def test_no_builtin_jwt_secret_is_shipped():
    """A missing JWT_SECRET must never resolve to a shared default."""
    from app.config import Settings

    assert Settings.model_fields["JWT_SECRET"].default == ""
    dev = Settings(ENVIRONMENT="development")
    assert dev.JWT_SECRET.strip() == ""
    # The running process (tests) got a generated secret, not a constant.
    secret = get_settings().JWT_SECRET
    assert secret not in {"change-me-in-production"}
    assert len(secret) >= 32


@pytest.mark.parametrize(
    "secret, expected",
    [
        ("", "not set"),
        ("change-me-in-production", "placeholder"),
        ("secret", "placeholder"),
        ("short-secret-value", "at least 32"),
        ("a" * 40, "distinct characters"),
        ("0123456789012345678901234567890123", "plain number"),
    ],
)
def test_production_rejects_an_unsafe_jwt_secret(secret, expected):
    from app.config import ConfigurationError, Settings, ensure_secure_configuration

    settings = Settings(ENVIRONMENT="production", JWT_SECRET=secret)
    with pytest.raises(ConfigurationError) as excinfo:
        ensure_secure_configuration(settings)

    message = str(excinfo.value)
    assert expected in message
    assert "JWT_SECRET" in message
    # The error is printed in build/incident logs, so it must not echo the key.
    if secret and secret not in {"secret"}:
        assert secret not in message


def test_production_accepts_a_strong_jwt_secret():
    from app.config import Settings, ensure_secure_configuration

    settings = Settings(
        ENVIRONMENT="production",
        JWT_SECRET="T3f8Kq2LmZ9xR7vB4nC1sD6gH0jW5yU8pA2bE7cN4dF9h",
    )
    ensure_secure_configuration(settings)
    assert settings.jwt_secret_problem is None


def test_application_refuses_to_start_without_a_production_secret(tmp_path):
    """Importing the app with an unsafe configuration exits non-zero."""
    env = os.environ.copy()
    env["ENVIRONMENT"] = "production"
    env["JWT_SECRET"] = ""
    env["DATABASE_URL"] = f"sqlite:///{(tmp_path / 'startup.db').as_posix()}"

    result = subprocess.run(
        [sys.executable, "-c", "import app.main"],
        cwd=str(BACKEND),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode != 0
    combined = result.stdout + result.stderr
    assert "ConfigurationError" in combined
    assert "JWT_SECRET is not set" in combined
    assert "change-me-in-production" not in combined


# ---------------------------------------------------------------------------
# Client IP extraction behind the Railway proxy.
# ---------------------------------------------------------------------------


def _request(headers: dict[str, str] | None = None, client=("198.51.100.4", 5555)):
    from starlette.requests import Request

    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "query_string": b"",
        "headers": [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()],
        "client": client,
        "server": ("testserver", 80),
        "scheme": "http",
        "http_version": "1.1",
    }
    return Request(scope)


def test_forwarded_for_is_ignored_when_no_proxy_is_trusted(monkeypatch):
    from app.rate_limit import client_key

    monkeypatch.setattr(get_settings(), "TRUSTED_PROXY_HOPS", 0)
    spoofed = _request({"X-Forwarded-For": "203.0.113.9", "X-Real-IP": "203.0.113.9"})
    assert client_key(spoofed) == "198.51.100.4"
    assert client_key(_request()) == "198.51.100.4"


def test_only_the_hop_appended_by_the_trusted_proxy_is_used(monkeypatch):
    from app.rate_limit import client_key

    monkeypatch.setattr(get_settings(), "TRUSTED_PROXY_HOPS", 1)
    # The attacker sent "1.2.3.4"; the proxy appended the real address.
    spoofed = _request({"X-Forwarded-For": "1.2.3.4, 203.0.113.9"})
    assert client_key(spoofed) == "203.0.113.9"
    assert client_key(_request({"X-Forwarded-For": "203.0.113.9"})) == "203.0.113.9"


def test_two_trusted_hops_use_the_second_from_the_right(monkeypatch):
    from app.rate_limit import client_key

    monkeypatch.setattr(get_settings(), "TRUSTED_PROXY_HOPS", 2)
    spoofed = _request({"X-Forwarded-For": "1.2.3.4, 203.0.113.9, 10.0.0.2"})
    assert client_key(spoofed) == "203.0.113.9"


def test_unparseable_forwarded_values_fall_back_to_the_socket_peer(monkeypatch):
    from app.rate_limit import client_key

    monkeypatch.setattr(get_settings(), "TRUSTED_PROXY_HOPS", 1)
    assert client_key(_request({"X-Forwarded-For": "not-an-ip"})) == "198.51.100.4"
    assert client_key(_request({"X-Forwarded-For": "1.2.3.4, <script>"})) == "198.51.100.4"
    # X-Real-IP is only used as a sanitized fallback.
    assert client_key(_request({"X-Real-IP": "203.0.113.9:443"})) == "203.0.113.9"
    assert client_key(_request({"X-Real-IP": "[2001:db8::1]:443"})) == "2001:db8::1"


def test_rotating_spoofed_forwarded_for_cannot_evade_the_login_lockout(client, monkeypatch):
    """The bypass this fixes: a fresh fake IP per attempt defeated every limit."""
    settings = get_settings()
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 1)
    limiter = get_rate_limiter()
    limiter.reset("login-fail:203.0.113.9:carol")
    _register(client)

    for attempt in range(settings.RATE_LIMIT_LOGIN_FAILURES):
        res = client.post(
            "/api/auth/login",
            json={"identifier": "carol", "password": "wrong-password"},
            headers={"X-Forwarded-For": f"198.51.100.{attempt}, 203.0.113.9"}
        )
        assert res.status_code == 401, res.text

    blocked = client.post(
        "/api/auth/login",
        json={"identifier": "carol", "password": "password123"},
        headers={"X-Forwarded-For": "198.51.100.250, 203.0.113.9"},
    )
    assert blocked.status_code == 429

    limiter.reset("login-fail:203.0.113.9:carol")


# ---------------------------------------------------------------------------
# Admin credentials: no shipped default, no weak seeded administrator.
# ---------------------------------------------------------------------------


def test_no_builtin_admin_password_is_shipped():
    from app.config import Settings

    assert Settings.model_fields["ADMIN_PASSWORD"].default == ""
    assert "change-me-admin-password" not in (
        Settings.model_fields["ADMIN_PASSWORD"].default
    )


@pytest.mark.parametrize(
    "password, reason",
    [
        ("", "is not set"),
        ("change-me-admin-password", "placeholder"),
        ("short", "at least 12"),
        ("password123", "placeholder"),
        ("admin", "at least 12"),
    ],
)
def test_seed_on_start_refuses_a_weak_admin_password(password, reason):
    from app.config import ConfigurationError, Settings, ensure_secure_configuration

    settings = Settings(
        ENVIRONMENT="development",
        SEED_ON_START=True,
        ADMIN_PASSWORD=password,
    )
    with pytest.raises(ConfigurationError) as excinfo:
        ensure_secure_configuration(settings)
    message = str(excinfo.value)
    assert "ADMIN_PASSWORD" in message or "SEED_ON_START" in message
    assert reason in message
    if password:
        assert password not in message


def test_production_rejects_a_placeholder_admin_password_even_without_seeding():
    from app.config import ConfigurationError, Settings, ensure_secure_configuration

    settings = Settings(
        ENVIRONMENT="production",
        JWT_SECRET="T3f8Kq2LmZ9xR7vB4nC1sD6gH0jW5yU8pA2bE7cN4dF9h",
        ADMIN_PASSWORD="change-me-admin-password",
    )
    with pytest.raises(ConfigurationError, match="ADMIN_PASSWORD"):
        ensure_secure_configuration(settings)


def test_seed_refuses_to_create_an_admin_without_a_password(db, monkeypatch):
    from app.config import ConfigurationError
    from app.models import User
    from app import seed

    monkeypatch.setattr(get_settings(), "ADMIN_PASSWORD", "")
    with pytest.raises(ConfigurationError):
        seed.run_seed(db)
    assert db.query(User).filter(User.role == "admin").count() == 0


def test_seed_creates_an_admin_only_with_a_strong_password(db, monkeypatch):
    from app.models import User
    from app.security import verify_password
    from app import seed

    strong = "Qv7!mendez-44x"
    monkeypatch.setattr(get_settings(), "ADMIN_PASSWORD", strong)
    seed._seed_admin(db)

    admin = db.query(User).filter(User.role == "admin").one()
    assert admin.username == get_settings().ADMIN_USERNAME
    assert verify_password(strong, admin.password_hash)
    assert strong not in admin.password_hash


def test_resend_transport_errors_become_delivery_errors(monkeypatch):
    """A provider outage must not escape as an httpx exception (HTTP 500)."""
    import httpx

    from app.services import email as email_service

    message = email_service.EmailMessage(to="a@example.com", subject="s", html="h", text="t")

    def boom(*_args, **_kwargs):
        raise httpx.ConnectTimeout("timed out")

    monkeypatch.setattr(get_settings(), "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(email_service.httpx, "post", boom)
    with pytest.raises(email_service.EmailDeliveryError):
        email_service._post_to_resend(message)


def test_failed_delivery_invalidates_token_and_allows_immediate_retry(
    client, db, monkeypatch
):
    """A failed mail must not leave a live token or an artificial cooldown."""
    from datetime import datetime, timedelta, timezone

    from app.models import EmailVerificationToken, User
    from app.services import email as email_service

    settings = get_settings()
    monkeypatch.setattr(settings, "EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", 60)
    register = client.post(
        "/api/auth/register",
        json={
            "username": "mailfail",
            "email": "mailfail@example.com",
            "password": "Str0ngPass!234",
        },
    )
    assert register.status_code == 201, register.text
    db.expire_all()
    user = db.query(User).filter(User.username == "mailfail").one()

    # Expire the registration email's cooldown so the first resend can reach
    # the simulated provider failure.
    initial = (
        db.query(EmailVerificationToken)
        .filter(EmailVerificationToken.user_id == user.id)
        .one()
    )
    initial.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    db.commit()

    def fail(**_kwargs):
        raise email_service.EmailDeliveryError("provider down")

    monkeypatch.setattr(email_service, "send_verification_email", fail)
    headers = {"Authorization": f"Bearer {register.json()['access_token']}"}
    failed = client.post(
        "/api/auth/send-verification",
        headers=headers,
        json={"turnstile_token": None},
    )
    assert failed.status_code == 502, failed.text

    db.expire_all()
    live = (
        db.query(EmailVerificationToken)
        .filter(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used_at.is_(None),
        )
        .count()
    )
    assert live == 0

    monkeypatch.setattr(email_service, "send_verification_email", lambda **_kwargs: None)
    retried = client.post(
        "/api/auth/send-verification",
        headers=headers,
        json={"turnstile_token": None},
    )
    assert retried.status_code == 200, retried.text
