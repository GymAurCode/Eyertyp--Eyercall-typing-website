"""AI opponent and synthetic QA workflow tests."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError

from app.models import (
    BotProfile,
    LeaderboardEntry,
    PersonalBest,
    TestResult,
    TestSession,
    User,
)
from app.services.bots import (
    BOT_MAX_WPM,
    BOT_MIN_WPM,
    ensure_bot_opponents,
    refresh_bot_scores,
)
from app.services.qa_attempts import (
    SyntheticQARefused,
    cleanup_qa_attempts,
    seed_qa_attempts,
)
from app.services.ranking import best_entry_subquery, participant_count, rank_for_entry
from app.services.season import ensure_current_season
from tests.conftest import mark_email_verified, perfect_run, start_test


def _register(client, username: str, email: str) -> dict:
    """Register an account that counts as verified."""
    response = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": "password123"},
    )
    assert response.status_code == 201, response.text
    mark_email_verified(username)
    return response.json()


def _submit(client, headers, wpm=100, duration=60):
    session = start_test(client, headers, mode="time", duration_seconds=duration)
    events = perfect_run(session["text"], wpm=wpm, max_ms=duration * 1000)
    response = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={"keystrokes": events},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_bot_roster_never_duplicates_existing_human_name(db):
    db.add(
        User(
            username="AveryLane",
            email="averylane@example.com",
            password_hash="not-used-in-this-test",
        )
    )
    db.commit()

    profiles = ensure_bot_opponents(db)
    assert len(profiles) == 25
    assert db.query(BotProfile).filter(BotProfile.username == "AveryLane").count() == 0
    assert db.query(User).filter(func.lower(User.username) == "averylane").count() == 1
    assert refresh_bot_scores(db, force=True) == 125
    assert db.query(LeaderboardEntry).filter(LeaderboardEntry.username == "AveryLane").count() == 0


def test_bot_rename_preserves_existing_profile_ids(db):
    legacy = BotProfile(
        username="QuietKey",
        bot_title="Circuit Rookie",
        skill_level="beginner",
        base_wpm=54,
        base_accuracy=94.6,
        tests_completed=45,
        is_active=True,
    )
    db.add(legacy)
    db.commit()
    legacy_id = legacy.id

    profiles = ensure_bot_opponents(db)

    renamed = db.query(BotProfile).filter(BotProfile.username == "AveryLane").one()
    assert renamed.id == legacy_id
    assert len(profiles) == 26
    assert db.query(BotProfile).filter(BotProfile.username == "QuietKey").count() == 0


def test_bot_roster_scores_are_persisted_and_stable(db):
    now = datetime.now(timezone.utc)
    ensure_bot_opponents(db)
    assert db.query(BotProfile).count() == 26
    assert db.query(User).filter(User.username.in_([b.username for b in db.query(BotProfile)])).count() == 0

    assert refresh_bot_scores(db, now=now, force=True) == 130
    entries = db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id.isnot(None)).all()
    assert len(entries) == 130
    assert all(entry.user_id is None and entry.result_id is None for entry in entries)
    assert all(entry.season_id is None for entry in entries)
    assert all(BOT_MIN_WPM <= entry.adjusted_wpm <= BOT_MAX_WPM for entry in entries)
    assert all(entry.accuracy < 100 for entry in entries)
    assert db.query(TestResult).filter(TestResult.is_synthetic.is_(False)).count() == 0

    duplicates = (
        db.query(LeaderboardEntry.duration_seconds, LeaderboardEntry.adjusted_wpm, func.count())
        .filter(LeaderboardEntry.bot_id.isnot(None))
        .group_by(LeaderboardEntry.duration_seconds, LeaderboardEntry.adjusted_wpm)
        .having(func.count() > 1)
        .count()
    )
    assert duplicates == 0

    averages = {
        duration: db.query(func.avg(LeaderboardEntry.adjusted_wpm))
        .filter(LeaderboardEntry.bot_id.isnot(None), LeaderboardEntry.duration_seconds == duration)
        .scalar()
        for duration in (15, 30, 60, 120, 300)
    }
    assert averages[15] > averages[60] > averages[300]

    before = {entry.id: entry.adjusted_wpm for entry in entries}
    assert refresh_bot_scores(db, now=now, force=False) == 0
    assert {entry.id: entry.adjusted_wpm for entry in entries} == before
    assert refresh_bot_scores(db, now=now + timedelta(hours=1), force=False) == 0
    assert {entry.id: entry.adjusted_wpm for entry in entries} == before

    assert refresh_bot_scores(db, now=now + timedelta(days=1), force=True) == 130
    after = {entry.id: entry.adjusted_wpm for entry in entries}
    assert after != before


def test_bots_rank_with_humans_and_stay_distinguishable(client, db):
    ensure_bot_opponents(db)
    refresh_bot_scores(db, force=True)

    response = _register(client, "alice", "alice@example.com")
    headers = {"Authorization": f"Bearer {response['access_token']}"}
    completion = _submit(client, headers, wpm=150, duration=60)
    assert completion["status"] == "valid", completion

    board = client.get(
        "/api/leaderboards/?mode=time&duration_seconds=60&period=all_time",
        headers=headers,
    ).json()
    assert board["total_players"] == 27
    assert board["items"][0]["username"] == "alice"
    assert board["items"][0]["is_bot"] is False
    alice = next(item for item in board["items"] if item["username"] == "alice")
    assert alice["is_bot"] is False
    assert all(
        not item["is_bot"] or item["wpm"] <= BOT_MAX_WPM
        for item in board["items"]
    )
    assert alice["rank"] == completion["rank"]["rank"]
    assert any(item["is_bot"] and item["bot_title"] for item in board["items"])
    assert all("bot_id" not in item for item in board["items"])
    assert board["user_rank"] == alice["rank"]

    # Bot display names cannot be registered, case-insensitively.
    collision = client.post(
        "/api/auth/register",
        json={"username": "averylane", "email": "avery@example.com", "password": "password123"},
    )
    assert collision.status_code == 409

    # Title snapshots and title evaluation stay human-only.
    from app.services.titles import _board_rows

    human_rows = _board_rows(
        db,
        {"mode": "time", "duration_seconds": 60, "word_count": None},
        limit=100,
    )
    assert human_rows
    assert all(entry.bot_id is None for entry, _ in human_rows)
    assert all(entry.username == "alice" for entry, _ in human_rows)


def test_bots_are_visible_on_current_season_board(client, db):
    now = datetime.now(timezone.utc)
    season = ensure_current_season(db, now)
    ensure_bot_opponents(db)
    active_bot_count = db.query(BotProfile).filter(BotProfile.is_active.is_(True)).count()
    assert refresh_bot_scores(db, now=now, force=True) == active_bot_count * 5

    response = client.get(
        f"/api/leaderboards/?mode=overall&season_id={season.id}&language=en"
    )
    assert response.status_code == 200, response.text
    board = response.json()
    assert board["total_players"] == active_bot_count
    assert board["items"]
    assert all(item["is_bot"] for item in board["items"])


def test_leaderboard_serves_persisted_rows_when_bot_refresh_fails(
    client, db, monkeypatch, caplog, registered_user, auth_headers
):
    caplog.set_level("ERROR", logger="typeforge")
    ensure_bot_opponents(db)
    refresh_bot_scores(db, force=True)
    _submit(client, auth_headers, wpm=120, duration=60)

    def unavailable(*args, **kwargs):
        raise SQLAlchemyError("simulated bot snapshot failure: SELECT hidden")

    monkeypatch.setattr(
        "app.api.leaderboards.maybe_refresh_bot_scores",
        unavailable,
    )
    response = client.get(
        "/api/leaderboards/?mode=time&duration_seconds=60&period=all_time",
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    board = response.json()
    assert board["items"]
    assert any(item["is_bot"] for item in board["items"])
    assert any(item["username"] == "alice" and not item["is_bot"] for item in board["items"])
    assert board["total_players"] == 27
    assert "AI opponent score refresh failed" in caplog.text
    assert "SELECT hidden" not in response.text


def test_leaderboard_gets_throttle_bot_refreshes(client, db):
    ensure_bot_opponents(db)
    refresh_bot_scores(db, force=True)
    before = {
        entry.id: entry.adjusted_wpm
        for entry in db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id.isnot(None))
    }

    url = "/api/leaderboards/?mode=time&duration_seconds=60&period=all_time"
    assert client.get(url).status_code == 200
    db.expire_all()
    assert {
        entry.id: entry.adjusted_wpm
        for entry in db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id.isnot(None))
    } == before

    # Force the stored window to be stale, then prove a GET refreshes once and
    # only once. Refreshing the page cannot reroll opponents every time.
    stale = datetime.now(timezone.utc) - timedelta(hours=7)
    db.query(BotProfile).update({BotProfile.last_generated_at: stale})
    db.commit()
    assert client.get(url).status_code == 200
    db.expire_all()
    refreshed = {
        entry.id: entry.adjusted_wpm
        for entry in db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id.isnot(None))
    }
    assert refreshed != before
    assert client.get(url).status_code == 200
    db.expire_all()
    assert {
        entry.id: entry.adjusted_wpm
        for entry in db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id.isnot(None))
    } == refreshed


def test_client_supplied_score_fields_are_ignored(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=80, max_ms=15000)
    response = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={
            "keystrokes": events,
            "wpm": 9999,
            "adjusted_wpm": 9999,
            "accuracy": 100,
            "rank": 1,
        },
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    result = response.json()["result"]
    assert result["adjusted_wpm"] < 100
    assert result["accuracy"] <= 100


def test_qa_attempts_are_marked_correct_and_ranked(client, db):
    ensure_bot_opponents(db)
    refresh_bot_scores(db, force=True)

    response = _register(client, "1umermughal", "qa@example.com")
    headers = {"Authorization": f"Bearer {response['access_token']}"}
    genuine = _submit(client, headers, wpm=70, duration=60)
    genuine_id = genuine["result"]["id"]

    report = seed_qa_attempts(
        db,
        username="1umermughal",
        count=28,
        now=datetime.now(timezone.utc),
    )
    assert report["attempts"] == 28
    assert 99.0 <= report["wpm_avg"] <= 105.0
    assert 97.0 <= report["accuracy_avg"] <= 99.0
    assert report["leaderboard_rank"] is not None

    rows = db.query(TestResult).filter(TestResult.synthetic_batch_id == report["batch_id"]).all()
    assert len(rows) == 28
    assert all(row.is_synthetic and row.user_id for row in rows)
    assert all(row.elapsed_ms == 60000 for row in rows)
    assert all(0 < row.accuracy < 100 for row in rows)
    assert all(row.correct_chars + row.incorrect_chars > 0 for row in rows)
    assert all(abs(row.adjusted_wpm - row.correct_chars / 5) < 0.06 for row in rows)
    assert all(abs(row.raw_wpm - (row.correct_chars + row.incorrect_chars) / 5) < 0.06 for row in rows)
    assert all(
        abs(row.accuracy - row.correct_chars / (row.correct_chars + row.incorrect_chars) * 100) < 0.02
        for row in rows
    )
    assert all(row.completed_at - row.started_at == timedelta(seconds=60) for row in rows)
    sessions = db.query(TestSession).filter(TestSession.id.in_([row.session_id for row in rows])).all()
    assert len(sessions) == 28
    assert len({session.expected_text for session in sessions}) == 28
    assert len({session.text_hash for session in sessions}) == 28

    # Synthetic attempts cannot create genuine title/snapshot standings.
    from app.services.titles import _board_rows

    title_rows = _board_rows(
        db,
        {"mode": "time", "duration_seconds": 60, "word_count": None},
        limit=100,
    )
    assert title_rows
    assert title_rows[0][0].result_id == genuine_id

    # Synthetic records remain leaderboard-only QA data, not public history.
    history = client.get("/api/tests/history?page=1&page_size=50", headers=headers).json()
    assert history["total"] == 1
    assert history["items"][0]["id"] == genuine_id
    assert all("is_synthetic" not in item for item in history["items"])
    assert client.get(f"/api/tests/{rows[0].id}", headers=headers).status_code == 404
    profile = client.get("/api/users/1umermughal").json()
    assert all(result["id"] != rows[0].id for result in profile["recent_results"])
    stats_history = client.get("/api/stats/history?days=30", headers=headers).json()
    assert sum(day["tests"] for day in stats_history["activity"]) == 1

    filters = [
        LeaderboardEntry.mode == "time",
        LeaderboardEntry.duration_seconds == 60,
        LeaderboardEntry.word_count.is_(None),
        LeaderboardEntry.language == "en",
        LeaderboardEntry.punctuation.is_(False),
        LeaderboardEntry.numbers.is_(False),
    ]
    target = db.query(User).filter(User.username == "1umermughal").one()
    best = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.user_id == target.id, *filters)
        .order_by(LeaderboardEntry.adjusted_wpm.desc(), LeaderboardEntry.result_date.asc())
        .first()
    )
    expected_rank = rank_for_entry(db, best_entry_subquery(db, filters), best)
    assert report["leaderboard_rank"] == expected_rank
    assert report["total_players"] == participant_count(db, filters)

    # Idempotent re-run, and cleanup leaves the genuine result untouched.
    assert seed_qa_attempts(db, username="1umermughal", count=28)["already_existed"] is True
    assert db.query(TestResult).filter(TestResult.user_id == target.id).count() == 29
    cleanup = cleanup_qa_attempts(db, report["batch_id"])
    assert cleanup["deleted_results"] == 28
    assert db.query(TestResult).filter(TestResult.user_id == target.id).count() == 1
    assert db.get(TestResult, genuine_id) is not None
    assert db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == genuine_id).count() == 1
    assert (
        db.query(PersonalBest)
        .filter(PersonalBest.user_id == target.id)
        .one()
        .result_id
        == genuine_id
    )


def test_qa_writes_refused_outside_staging_or_test(monkeypatch, db):
    monkeypatch.setenv("ENVIRONMENT", "production")
    with pytest.raises(SyntheticQARefused):
        seed_qa_attempts(db, username="1umermughal")
    with pytest.raises(SyntheticQARefused):
        cleanup_qa_attempts(db, "qa-1min-1umermughal")