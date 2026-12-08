from datetime import datetime, timedelta, timezone
import uuid

from app.models import (
    DailyLeaderboardSnapshot,
    LeaderboardEntry,
    Season,
    UserTitle,
)
from app.services.season import ensure_current_season, next_season_end_at, season_for_date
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


def _snapshot(db, user_id, username, day, rank, season_id):
    db.add(
        DailyLeaderboardSnapshot(
            snapshot_date=day.date().isoformat(),
            board_key="overall",
            mode="overall",
            duration_seconds=None,
            word_count=None,
            language=None,
            season_id=season_id,
            rank=rank,
            user_id=user_id,
            username=username,
            avatar_url=None,
            wpm=150.0,
            accuracy=99.0,
            result_date=day,
        )
    )


def _submit_score(client, headers, wpm=100):
    session = start_test(client, headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=wpm, max_ms=session["duration_seconds"] * 1000)
    response = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={"keystrokes": events},
        headers=headers,
    )
    assert response.status_code == 200, response.text


def test_missed_season_recovery_preserves_lifetime_stats_and_awards_once(
    client, auth_headers, db
):
    _submit_score(client, auth_headers)
    season = db.query(Season).one()
    before_stats = client.get("/api/stats", headers=auth_headers).json()
    before_achievements = client.get("/api/achievements", headers=auth_headers).json()
    now = datetime.now(timezone.utc)
    season.start_at = now - timedelta(days=80)
    season.end_at = now - timedelta(days=45)
    score = db.query(LeaderboardEntry).filter(LeaderboardEntry.season_id == season.id).one()
    score.result_date = now - timedelta(days=60)
    db.commit()

    # Recovery is triggered by an ordinary API request, not only season routes.
    recovery_request = client.get("/api/stats", headers=auth_headers)
    assert recovery_request.status_code == 200
    db.expire_all()
    assert db.get(Season, season.id).status == "completed"
    assert db.query(Season).filter(Season.status == "active").count() == 1

    first_recovery = client.get("/api/seasons")
    second_recovery = client.get("/api/seasons")
    assert first_recovery.status_code == 200
    assert second_recovery.status_code == 200
    seasons = first_recovery.json()["seasons"]
    assert sum(season["status"] == "completed" for season in seasons) >= 2
    assert first_recovery.json()["current_season_id"] is not None

    after_stats = client.get("/api/stats", headers=auth_headers).json()
    after_achievements = client.get("/api/achievements", headers=auth_headers).json()
    assert after_stats["total_tests"] == before_stats["total_tests"] == 1
    assert after_stats["best_wpm"] == before_stats["best_wpm"]
    unlocked_before = {
        item["achievement"]["key"]
        for item in before_achievements["items"]
        if item["unlocked_at"]
    }
    unlocked_after = {
        item["achievement"]["key"]
        for item in after_achievements["items"]
        if item["unlocked_at"]
    }
    assert unlocked_after == unlocked_before
    # A season with no verified day-level history cannot prove the two
    # consistency requirements, so only the final-standing top-10 title is
    # awarded. It must never be assumed from a single final result.
    assert (
        db.query(UserTitle)
        .filter(UserTitle.title_id == f"global_s{season.season_number}_rank1")
        .count()
        == 0
    )
    assert (
        db.query(UserTitle)
        .filter(UserTitle.title_id == f"global_s{season.season_number}_top10")
        .count()
        == 1
    )


def test_seasonal_title_expiry_uses_the_following_seasons_end(db):
    current = ensure_current_season(db)
    following = Season(
        season_number=current.season_number + 1,
        start_at=current.end_at,
        end_at=current.end_at + timedelta(days=30),
        status="active",
    )
    db.add(following)
    db.commit()
    db.refresh(following)

    assert next_season_end_at(db, current) == following.end_at


def test_earned_titles_are_permanent_and_cannot_be_equipped_by_another_user(
    client, auth_headers, db
):
    _submit_score(client, auth_headers)
    me = client.get("/api/auth/me", headers=auth_headers).json()
    season = db.query(Season).one()
    now = datetime.now(timezone.utc)
    season.start_at = now - timedelta(days=25)
    season.end_at = now - timedelta(seconds=1)
    score = db.query(LeaderboardEntry).filter(LeaderboardEntry.season_id == season.id).one()
    score.result_date = season.end_at - timedelta(seconds=1)
    # Seven consecutive days at #1 plus fifteen verified top-10 days are the
    # requirements for the champion title; the final result alone is not.
    for offset in range(1, 16):
        _snapshot(db, me["id"], me["username"], now - timedelta(days=offset), 1, season.id)
    db.commit()
    assert client.get("/api/seasons").status_code == 200

    season_number = season.season_number
    titles_response = client.get("/api/seasons/titles/me", headers=auth_headers)
    assert titles_response.status_code == 200
    awarded = next(
        title
        for title in titles_response.json()["titles"]
        if title["title_id"] == f"global_s{season_number}_rank1"
    )
    title_id = awarded["title_id"]
    assert awarded["name"] == f"S{season_number} Global Champion"
    assert awarded["tier"] == "season_champion"

    equip_response = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": title_id},
        headers=auth_headers,
    )
    assert equip_response.status_code == 200
    assert equip_response.json()["equipped_title_id"] == title_id
    refreshed = client.get("/api/seasons/titles/me", headers=auth_headers).json()
    assert any(title["title_id"] == title_id for title in refreshed["titles"])

    other_user = _register(client, "bob", "bob@example.com")
    other_headers = {"Authorization": f"Bearer {other_user['access_token']}"}
    unauthorized = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": title_id},
        headers=other_headers,
    )
    assert unauthorized.status_code == 403


def test_season_rewards_follow_leaderboard_tie_break_order(client, registered_user, db):
    season_id = client.get("/api/seasons").json()["current_season_id"]
    season = db.get(Season, season_id)
    now = datetime.now(timezone.utc)
    other_user = _register(client, "bob", "bob@example.com")
    earlier_user_id = other_user["user"]["id"]
    current_user_id = registered_user["user"]["id"]
    season.start_at = now - timedelta(days=30)
    season.end_at = now - timedelta(seconds=1)
    for offset in range(1, 16):
        day = now - timedelta(days=offset)
        _snapshot(db, earlier_user_id, "bob", day, 1, season_id)
        _snapshot(db, current_user_id, "alice", day, 2, season_id)
    db.add_all(
        [
            LeaderboardEntry(
                user_id=earlier_user_id,
                result_id=str(uuid.uuid4()),
                username="bob",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=150,
                accuracy=99.0,
                result_date=now - timedelta(days=2),
                season_id=season_id,
            ),
            LeaderboardEntry(
                user_id=current_user_id,
                result_id=str(uuid.uuid4()),
                username="alice",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=150,
                accuracy=99.0,
                result_date=now - timedelta(days=1),
                season_id=season_id,
            ),
        ]
    )
    db.commit()

    response = client.get("/api/seasons")

    assert response.status_code == 200
    title_id = f"global_s{season.season_number}_rank1"
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == earlier_user_id, UserTitle.title_id == title_id)
        .count()
        == 1
    )
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == current_user_id, UserTitle.title_id == title_id)
        .count()
        == 0
    )
    # Both players satisfy the day-level requirements, so the final tie-break
    # decides the champion and the runner-up receives the separate #2 title.
    assert (
        db.query(UserTitle)
        .filter(
            UserTitle.user_id == current_user_id,
            UserTitle.title_id == f"global_s{season.season_number}_rank2",
        )
        .count()
        == 1
    )
    assert (
        db.query(UserTitle)
        .filter(
            UserTitle.user_id == earlier_user_id,
            UserTitle.title_id == f"global_s{season.season_number}_rank2",
        )
        .count()
        == 0
    )


def test_season_leaderboard_returns_at_most_100_and_calculates_rank_beyond_page(
    client, auth_headers, registered_user, db
):
    season_response = client.get("/api/seasons")
    season_id = season_response.json()["current_season_id"]
    account_id = registered_user["user"]["id"]
    now = datetime.now(timezone.utc)

    entries = []
    for index in range(105):
        user_id = account_id if index == 104 else str(uuid.uuid4())
        entries.append(
            LeaderboardEntry(
                user_id=user_id,
                result_id=str(uuid.uuid4()),
                username="alice" if index == 104 else f"player{index}",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=200 - index,
                accuracy=99.0,
                result_date=now - timedelta(minutes=index),
                season_id=season_id,
            )
        )
    entries.extend(
        [
            LeaderboardEntry(
                user_id=str(uuid.uuid4()),
                result_id=str(uuid.uuid4()),
                username="flagged",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=300,
                accuracy=99.0,
                result_date=now,
                season_id=season_id,
                flagged=True,
            ),
            LeaderboardEntry(
                user_id=str(uuid.uuid4()),
                result_id=str(uuid.uuid4()),
                username="legacy",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=250,
                accuracy=99.0,
                result_date=now,
                season_id=None,
            ),
            LeaderboardEntry(
                user_id=str(uuid.uuid4()),
                result_id=str(uuid.uuid4()),
                username="out-of-season",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=275,
                accuracy=99.0,
                result_date=now - timedelta(days=400),
                season_id=season_id,
            ),
        ]
    )
    db.add_all(entries)
    db.commit()

    response = client.get(
        f"/api/leaderboards/?mode=time&duration_seconds=15&season_id={season_id}",
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["items"]) == 100
    assert body["total_players"] == 105
    assert body["user_rank"] == 105
    assert body["user_best"]["rank"] == 105


def test_season_leaderboard_user_rank_uses_displayed_tie_break_order(
    client, auth_headers, registered_user, db
):
    season_id = client.get("/api/seasons").json()["current_season_id"]
    user_id = registered_user["user"]["id"]
    now = datetime.now(timezone.utc)
    db.add_all(
        [
            LeaderboardEntry(
                user_id=str(uuid.uuid4()),
                result_id=str(uuid.uuid4()),
                username="earlier",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=150,
                accuracy=99.0,
                result_date=now - timedelta(minutes=2),
                season_id=season_id,
            ),
            LeaderboardEntry(
                user_id=user_id,
                result_id=str(uuid.uuid4()),
                username="alice",
                mode="time",
                duration_seconds=15,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=150,
                accuracy=99.0,
                result_date=now - timedelta(minutes=1),
                season_id=season_id,
            ),
        ]
    )
    db.commit()

    response = client.get(
        f"/api/leaderboards/?mode=time&duration_seconds=15&season_id={season_id}",
        headers=auth_headers,
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["items"][0]["username"] == "earlier"
    assert body["user_rank"] == body["user_best"]["rank"] == 2


def test_ensure_current_season_does_not_replace_existing_completed_seasons(db):
    now = datetime.now(timezone.utc)
    completed = Season(
        season_number=7,
        start_at=now - timedelta(days=70),
        end_at=now - timedelta(days=40),
        status="completed",
    )
    db.add(completed)
    db.commit()

    current = ensure_current_season(db, now)
    db.commit()

    assert current.season_number > completed.season_number
    assert db.get(Season, completed.id).status == "completed"

def test_season_for_date_maps_result_dates_to_their_season(db):
    now = datetime.now(timezone.utc)
    past = Season(
        season_number=8,
        start_at=now - timedelta(days=60),
        end_at=now - timedelta(days=31),
        status="completed",
    )
    current = Season(
        season_number=9,
        start_at=now - timedelta(days=30),
        end_at=now + timedelta(days=1),
        status="active",
    )
    db.add_all([past, current])
    db.commit()

    assert season_for_date(db, past.start_at) == past
    assert season_for_date(db, now - timedelta(days=45)) == past
    assert season_for_date(db, current.start_at) == current
    assert season_for_date(db, now) == current
    assert season_for_date(db, current.end_at) is None
    assert season_for_date(db, now - timedelta(days=400)) is None