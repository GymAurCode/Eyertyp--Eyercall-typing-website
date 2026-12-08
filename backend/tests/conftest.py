import os
import shutil
import sys
import tempfile
import uuid
from pathlib import Path

# Ensure backend is importable and force an isolated test database BEFORE app import.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TEST_DATABASE = Path(tempfile.gettempdir()) / f"eyertype-tests-{uuid.uuid4().hex}.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DATABASE.as_posix()}"
os.environ["ENVIRONMENT"] = "test"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database import Base, engine, SessionLocal
from app.main import app
from app.rate_limit import _rate_limiter

# Suppress noisy warning logs during tests.
import logging

logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
logging.getLogger("typeforge").setLevel(logging.CRITICAL)


@pytest.fixture(scope="session", autouse=True)
def _fresh_database_file():
    yield
    engine.dispose()
    for suffix in ("", "-journal", "-wal", "-shm"):
        try:
            os.remove(str(_TEST_DATABASE) + suffix)
        except FileNotFoundError:
            pass


@pytest.fixture(autouse=True)
def _reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        from app.services.achievements import ensure_achievement_catalog
        from app.services.learning_achievements import ensure_learning_achievement_catalog
        from app.services.learning_course import ensure_learning_course

        ensure_achievement_catalog(session)
        ensure_learning_achievement_catalog(session)
        ensure_learning_course(session)
        session.commit()
    finally:
        session.close()
    try:
        from app.rate_limit import get_rate_limiter

        get_rate_limiter()._mem.clear()
    except Exception:
        pass
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db() -> Session:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    from app.api.deps import get_db
    from app.database import SessionLocal as _SL

    def _override():
        session = _SL()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override
    c = TestClient(app, raise_server_exceptions=True)
    yield c
    app.dependency_overrides.clear()


def mark_email_verified(username: str) -> None:
    """Mark an existing test account verified, as a production account would be.

    Most fixtures model established, already-verified users. Tests that need an
    unverified account register one separately and skip this helper.
    """
    from datetime import datetime, timezone

    from app.database import SessionLocal
    from app.models import User

    session = SessionLocal()
    try:
        user = session.query(User).filter(User.username == username).first()
        assert user is not None
        user.is_email_verified = True
        user.email_verified_at = datetime.now(timezone.utc)
        session.commit()
    finally:
        session.close()


@pytest.fixture
def registered_user(client):
    res = client.post(
        "/api/auth/register",
        json={"username": "alice", "email": "alice@example.com", "password": "password123"},
    )
    assert res.status_code == 201, res.text
    data = res.json()
    mark_email_verified("alice")
    data["user"]["is_email_verified"] = True
    return {
        "username": "alice",
        "email": "alice@example.com",
        "password": "password123",
        "access_token": data["access_token"],
        "refresh_token": data["refresh_token"],
        "user": data["user"],
    }


@pytest.fixture
def auth_headers(registered_user):
    return {"Authorization": f"Bearer {registered_user['access_token']}"}


def start_test(client, headers, **config):
    body = {"mode": "time", "duration_seconds": 15}
    body.update(config)
    res = client.post("/api/tests/start", json=body, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()


def perfect_run(text, wpm=100, max_ms=None):
    """Build a keystroke log typing `text` flawlessly at `wpm` (ms-offset based)."""
    events = []
    ts = 0
    step = 60000 / (wpm * 5)
    for ch in text:
        ts += step
        if max_ms is not None and ts > max_ms:
            break
        events.append({"k": ch, "t": "c", "ms": int(ts)})
    return events
