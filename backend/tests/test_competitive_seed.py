from __future__ import annotations

import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

from app.models import (
    EquippedTitle,
    LeaderboardEntry,
    PersonalBest,
    Season,
    TestResult as TypingResult,
    TestSession as TypingSession,
    TitleAwardEvent,
    TypingStatistic,
    User,
    UserTitle,
)
from app.config import Settings
from app.security import hash_password
from app.services.competitive_seed import (
    SEED_BATCH_ID,
    TITLE_ID,
    build_seed_plan,
    seed_competitive_user,
)

BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture
def season_one(db):
    season = Season(
        season_number=1,
        start_at=datetime(2025, 1, 1, tzinfo=timezone.utc),
        end_at=datetime(2025, 2, 1, tzinfo=timezone.utc),
        status="completed",
    )
    db.add(season)
    db.commit()
    return season


def test_seed_plan_calculates_targets_with_the_replay_engine():
    plan = build_seed_plan()
    assert len(plan) == 30
    assert sum(row.mode == "words" and row.word_count == 10 for row in plan) == 10
    assert sum(row.mode == "time" and row.duration_seconds == 30 for row in plan) == 10
    assert sum(row.mode == "time" and row.duration_seconds == 60 for row in plan) == 10
    expected = [
        ("words", None, 10, 112.01, 100.0),
        ("time", 30, None, 94.0, 92.16),
        ("time", 60, None, 89.0, 96.95),
    ]
    for mode, duration, word_count, wpm, accuracy in expected:
        rows = [
            row for row in plan
            if row.mode == mode
            and row.duration_seconds == duration
            and row.word_count == word_count
        ]
        best = max(rows, key=lambda row: row.metrics["adjusted_wpm"])
        assert best.metrics["adjusted_wpm"] == wpm
        assert best.metrics["accuracy"] == accuracy


def test_seed_is_idempotent_and_title_is_equipable(client, db, season_one):
    season_one.status = "active"
    db.commit()
    report = seed_competitive_user(
        db,
        email="seeded@example.com",
        password="secure-test-password",
        now=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    assert report["status"] == "seeded"
    assert report["user_status"] == "created"
    assert report["results_created"] == 30
    assert db.get(User, report["user_id"]).is_email_verified is True
    assert report["counts"] == {"10 Words": 10, "30 Seconds": 10, "1 Minute": 10}
    assert db.query(User).filter(User.username == "1umermughal").count() == 1
    assert db.query(TypingResult).filter(TypingResult.synthetic_batch_id == SEED_BATCH_ID).count() == 30
    assert db.query(TypingResult).filter(
        TypingResult.synthetic_batch_id == SEED_BATCH_ID,
        TypingResult.client_started_at.isnot(None),
    ).count() == 0
    assert db.query(TypingResult).filter(
        TypingResult.synthetic_batch_id == SEED_BATCH_ID,
        TypingResult.is_synthetic.is_(True),
    ).count() == 30
    assert db.query(TypingSession).filter(TypingSession.user_id == report["user_id"]).count() == 30
    assert db.query(LeaderboardEntry).filter(LeaderboardEntry.user_id == report["user_id"]).count() == 30
    assert db.query(PersonalBest).filter(PersonalBest.user_id == report["user_id"]).count() == 0
    assert db.query(TypingStatistic).filter(TypingStatistic.user_id == report["user_id"]).count() == 0
    assert db.query(UserTitle).filter(
        UserTitle.user_id == report["user_id"],
        UserTitle.title_id == TITLE_ID,
        UserTitle.season_id == season_one.id,
    ).count() == 1
    assert db.query(TitleAwardEvent).filter(
        TitleAwardEvent.user_id == report["user_id"],
        TitleAwardEvent.title_id == TITLE_ID,
        TitleAwardEvent.season_id == season_one.id,
    ).count() == 1

    login = client.post(
        "/api/auth/login",
        json={"identifier": "1umermughal", "password": "secure-test-password"},
    )
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    titles = client.get("/api/seasons/titles/me", headers=headers)
    assert titles.status_code == 200, titles.text
    champion = next(row for row in titles.json()["titles"] if row["title_id"] == TITLE_ID)
    assert champion["name"] == "S1 Global Champion"
    assert champion["color"] == "#ffd166"
    assert champion["animation"] == "gold-shine"
    assert champion["is_synthetic"] is True

    equipped = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": TITLE_ID},
        headers=headers,
    )
    assert equipped.status_code == 200, equipped.text
    assert equipped.json()["equipped_title_id"] == TITLE_ID
    assert db.get(EquippedTitle, report["user_id"]).title_id == TITLE_ID
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["title"]["name"] == "S1 Global Champion"
    assert me.json()["title"]["is_synthetic"] is True
    profile = client.get("/api/users/1umermughal")
    assert profile.status_code == 200, profile.text
    assert profile.json()["title"]["name"] == "S1 Global Champion"
    assert profile.json()["title"]["is_synthetic"] is True
    assert len(profile.json()["recent_results"]) == 0
    assert profile.json()["stats"]["total_tests"] == 0
    assert profile.json()["stats"]["best_wpm"] == 0
    assert profile.json()["personal_bests"] == []
    board = client.get("/api/leaderboards/?mode=time&duration_seconds=30&limit=100")
    assert board.status_code == 200, board.text
    assert all(item["username"] != "1umermughal" for item in board.json()["items"])
    own_board = client.get(
        "/api/leaderboards/?mode=time&duration_seconds=30&limit=100",
        headers=headers,
    )
    assert own_board.status_code == 200, own_board.text
    assert own_board.json()["user_best"] is None

    repeated = seed_competitive_user(
        db,
        email="seeded@example.com",
        password="secure-test-password",
        now=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    assert repeated["status"] == "already exists"
    assert db.query(TypingResult).filter(TypingResult.synthetic_batch_id == SEED_BATCH_ID).count() == 30
    assert db.query(UserTitle).filter(
        UserTitle.user_id == report["user_id"],
        UserTitle.title_id == TITLE_ID,
        UserTitle.season_id == season_one.id,
    ).count() == 1


def test_seed_refresh_replaces_intact_batch_scores(db, season_one):
    season_one.status = "active"
    db.commit()
    first = seed_competitive_user(
        db, email="seeded@example.com", password="secure-test-password"
    )
    user_id = first["user_id"]
    row = (
        db.query(TypingResult)
        .filter(
            TypingResult.user_id == user_id,
            TypingResult.mode == "time",
            TypingResult.duration_seconds == 30,
        )
        .order_by(TypingResult.adjusted_wpm.desc())
        .first()
    )
    assert row is not None
    entry = db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == row.id).one()
    row.adjusted_wpm = 1.0
    row.is_synthetic = False
    entry.adjusted_wpm = 1.0
    db.commit()

    refreshed = seed_competitive_user(
        db,
        email="seeded@example.com",
        password="secure-test-password",
        refresh_existing=True,
    )
    assert refreshed["status"] == "refreshed"
    assert refreshed["results_updated"] == 30
    assert refreshed["results_created"] == 0
    best = (
        db.query(TypingResult)
        .filter(
            TypingResult.user_id == user_id,
            TypingResult.mode == "time",
            TypingResult.duration_seconds == 30,
        )
        .order_by(TypingResult.adjusted_wpm.desc())
        .first()
    )
    assert best.adjusted_wpm == 94.0
    assert best.accuracy == 92.16
    assert not db.get(TypingResult, row.id).is_synthetic
    assert db.get(TypingResult, row.id).synthetic_batch_id == SEED_BATCH_ID
    assert db.query(TypingStatistic).filter(TypingStatistic.user_id == user_id).count() == 0
    assert db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == best.id).one().adjusted_wpm == 94.0
    assert db.query(TypingResult).filter(TypingResult.synthetic_batch_id == SEED_BATCH_ID).count() == 30

def test_seed_refuses_unrelated_existing_account_without_mutation(db, season_one):
    existing = User(
        username="1umermughal",
        email="existing@example.com",
        password_hash=hash_password("password123"),
        role="user",
    )
    db.add(existing)
    db.commit()
    user_id = existing.id

    with pytest.raises(RuntimeError, match="conflicts with the configured seed email"):
        seed_competitive_user(db, email="seeded@example.com", password="secure-test-password")

    assert db.query(User).filter(User.username == "1umermughal").count() == 1
    assert db.get(User, user_id).email == "existing@example.com"
    assert db.query(TypingResult).filter(TypingResult.synthetic_batch_id == SEED_BATCH_ID).count() == 0
    assert db.query(UserTitle).filter(UserTitle.user_id == user_id).count() == 0


def test_seed_adds_batch_to_verified_existing_account_without_changing_credentials(
    db, season_one
):
    season_one.status = "active"
    db.commit()
    password_hash = hash_password("secure-test-password")
    existing = User(
        username="1umermughal",
        email="seeded@example.com",
        password_hash=password_hash,
        role="user",
        is_active=True,
    )
    db.add(existing)
    db.commit()
    user_id = existing.id

    report = seed_competitive_user(
        db, email="seeded@example.com", password="secure-test-password"
    )

    assert report["status"] == "seeded"
    assert report["user_status"] == "already exists"
    assert report["users_created"] == 0
    assert report["sessions_created"] == 30
    assert report["results_created"] == 30
    assert db.query(User).filter(User.username == "1umermughal").count() == 1
    assert db.get(User, user_id).password_hash == password_hash
    assert db.query(TypingSession).filter(TypingSession.user_id == user_id).count() == 30
    assert db.query(TypingResult).filter(
        TypingResult.user_id == user_id,
        TypingResult.synthetic_batch_id == SEED_BATCH_ID,
    ).count() == 30

    repeated = seed_competitive_user(
        db, email="seeded@example.com", password="secure-test-password"
    )
    assert repeated["status"] == "already exists"
    assert repeated["user_status"] == "already exists"
    assert repeated["sessions_created"] == 0
    assert db.query(TypingSession).filter(TypingSession.user_id == user_id).count() == 30


def test_seed_refuses_production_environment_without_writes(monkeypatch, db, season_one):
    monkeypatch.setenv("ENVIRONMENT", "production")
    with pytest.raises(RuntimeError, match="production requires the explicit operator confirmation"):
        seed_competitive_user(db, email="seeded@example.com", password="secure-test-password")
    assert db.query(User).filter(User.username == "1umermughal").count() == 0

    report = seed_competitive_user(
        db,
        email="seeded@example.com",
        password="secure-test-password",
        allow_production=True,
    )
    assert report["status"] == "seeded"
    assert report["users_created"] == 1
    assert report["sessions_created"] == 30
    assert report["results_created"] == 30
    assert report["leaderboard_entries_created"] == 30


def test_railway_postgres_url_uses_psycopg_v3_and_preserves_escaped_password():
    settings = Settings(
        DATABASE_URL="postgres://qa:pa%24%40ss@db.example:5432/eyertype"
    )
    assert settings.sqlalchemy_database_url == (
        "postgresql+psycopg://qa:pa%24%40ss@db.example:5432/eyertype"
    )


def test_preview_does_not_connect_and_apply_requires_explicit_confirmation():
    env = os.environ.copy()
    env["DATABASE_URL"] = "postgresql://invalid.invalid/preview_must_not_connect"
    env["ENVIRONMENT"] = "production"
    # Production refuses to start without a strong signing secret; this value is
    # a test fixture and never reaches a real deployment.
    env["JWT_SECRET"] = "test-only-signing-secret-7c1f4a9e2b6d8305a1e7c4f928b6d035"
    script = BACKEND / "scripts" / "seed_competitive_user.py"

    preview = subprocess.run(
        [sys.executable, str(script), "preview"],
        cwd=BACKEND,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    assert preview.returncode == 0, preview.stdout + preview.stderr
    assert '"environment": "preview only; database not contacted"' in preview.stdout
    assert '"test_number": 30' in preview.stdout

    apply_without_confirmation = subprocess.run(
        [sys.executable, str(script), "apply"],
        cwd=BACKEND,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    assert apply_without_confirmation.returncode == 2
    assert "--confirm-production" in apply_without_confirmation.stderr
