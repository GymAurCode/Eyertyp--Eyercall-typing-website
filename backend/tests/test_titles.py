from __future__ import annotations

import uuid
from datetime import datetime, time, timedelta, timezone

import pytest
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.models import (
    DailyLeaderboardSnapshot,
    EquippedTitle,
    LeaderboardEntry,
    Season,
    TitleAwardEvent,
    UserTitle,
)
from app.services.season import ensure_current_season
from app.services.title_awards import SEASON_HOLD_DAYS
from app.services.titles import (
    catalog_title,
    ensure_daily_snapshots,
    evaluate_titles,
)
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


def _run(client, auth, wpm, duration=15):
    session = start_test(client, auth, mode="time", duration_seconds=duration)
    events = perfect_run(session["text"], wpm=wpm, max_ms=duration * 1000)
    result = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={"keystrokes": events},
        headers=auth,
    )
    assert result.status_code == 200, result.text
    return result


def _submit(client, headers, username, email, wpm, duration=15):
    payload = _register(client, username, email)
    auth = {"Authorization": f"Bearer {payload['access_token']}"}
    _run(client, auth, wpm, duration)
    return auth, payload["user"]["id"]


def _seed_snapshot(db, user_id, username, day, rank, season_id=None):
    db.add(
        DailyLeaderboardSnapshot(
            snapshot_date=day.isoformat(),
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
            wpm=120.0,
            accuracy=100.0,
            result_date=datetime.combine(day, time(12, 0), tzinfo=timezone.utc),
        )
    )


def _seed_run(db, user_id, username, end, days, rank, season_id=None):
    for offset in range(1, days + 1):
        _seed_snapshot(
            db,
            user_id,
            username,
            (end - timedelta(days=offset)).date(),
            rank,
            season_id,
        )


def _seed_entry(db, user_id, username, season, wpm, days_ago, now):
    entry = LeaderboardEntry(
        user_id=user_id,
        result_id=str(uuid.uuid4()),
        username=username,
        mode="time",
        duration_seconds=15,
        word_count=None,
        language="en",
        punctuation=False,
        numbers=False,
        adjusted_wpm=wpm,
        accuracy=99.0,
        result_date=now - timedelta(days=days_ago),
        season_id=season.id,
    )
    db.add(entry)
    return entry


def test_catalog_uses_blue_global_and_gold_champion_identities():
    global_title = catalog_title("global_rank1")
    assert global_title["color"] == "#2f6bff"
    assert global_title["animation"] == "blue-shine"
    assert global_title["expires_in_days"] == 7

    champion = catalog_title("global_s1_rank1")
    assert champion["name"] == "S1 Global Champion"
    assert champion["color"] == "#ffd166"
    assert champion["animation"] == "gold-shine"


def test_top10_title_is_simple_without_glow_or_animation():
    top10 = catalog_title("global_s1_top10")
    assert top10["animation"] == "none"
    assert top10["glow"] == "transparent"
    assert top10["rarity"] == "rare"


def test_daily_snapshots_cover_the_last_completed_day_and_are_idempotent(client, db):
    _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    # Put the submission into a completed day; today's results must not leak
    # into yesterday's verified snapshot.
    db.query(LeaderboardEntry).update(
        {LeaderboardEntry.result_date: now - timedelta(days=2)}
    )
    db.query(DailyLeaderboardSnapshot).delete()
    db.commit()

    first = ensure_daily_snapshots(db, now)
    second = ensure_daily_snapshots(db, now)
    assert first > 0
    assert second == 0
    rows = db.query(DailyLeaderboardSnapshot).all()
    assert {row.snapshot_date for row in rows} == {
        (now - timedelta(days=1)).date().isoformat()
    }
    assert all(row.season_id is not None for row in rows)


def test_snapshot_counts_one_best_result_per_user_with_deterministic_tie_break(
    client, db
):
    alice, alice_id = _submit(client, None, "alice", "alice@example.com", 120)
    _, bob_id = _submit(client, None, "bob", "bob@example.com", 110)
    _run(client, alice, 150)
    now = datetime.now(timezone.utc)
    yesterday = now - timedelta(days=1)
    start = yesterday.replace(hour=1, minute=0, second=0, microsecond=0)

    alice_entries = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.user_id == alice_id)
        .order_by(LeaderboardEntry.adjusted_wpm.desc())
        .all()
    )
    bob_entry = (
        db.query(LeaderboardEntry).filter(LeaderboardEntry.user_id == bob_id).one()
    )
    # Same WPM for both players; Alice's earlier result wins the tie. Her
    # second test in the same day must not create a second snapshot row.
    alice_entries[1].adjusted_wpm = 130.0
    alice_entries[1].result_date = start
    alice_entries[0].adjusted_wpm = 100.0
    alice_entries[0].result_date = start + timedelta(hours=3)
    bob_entry.adjusted_wpm = 130.0
    bob_entry.result_date = start + timedelta(hours=2)
    db.query(DailyLeaderboardSnapshot).delete()
    db.commit()

    ensure_daily_snapshots(db, now)
    db.commit()
    rows = (
        db.query(DailyLeaderboardSnapshot)
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.snapshot_date == yesterday.date().isoformat(),
        )
        .order_by(DailyLeaderboardSnapshot.rank)
        .all()
    )
    assert [(row.user_id, row.rank) for row in rows] == [
        (alice_id, 1),
        (bob_id, 2),
    ]
    assert rows[0].wpm == 130.0


def test_today_results_do_not_enter_yesterdays_snapshot(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    db.query(DailyLeaderboardSnapshot).delete()
    db.commit()
    ensure_daily_snapshots(db, now)
    # The only entry was submitted today, so the completed day is empty.
    assert (
        db.query(DailyLeaderboardSnapshot)
        .filter(DailyLeaderboardSnapshot.user_id == user_id)
        .count()
        == 0
    )


def test_global_titles_require_seven_verified_days_and_are_awarded_once(client, db):
    alice, alice_id = _submit(client, None, "alice", "alice@example.com", 120)
    bob_auth, bob_id = _submit(client, None, "bob", "bob@example.com", 110)
    carol_auth, carol_id = _submit(client, None, "carol", "carol@example.com", 95)
    # Different duration boards give Bob and Carol their own first places.
    _run(client, bob_auth, 110, duration=30)
    _run(client, carol_auth, 95, duration=60)
    now = datetime.now(timezone.utc)

    for offset in range(1, 8):
        day = (now - timedelta(days=offset)).date()
        _seed_snapshot(db, alice_id, "alice", day, 1)
        _seed_snapshot(db, bob_id, "bob", day, 2)
        _seed_snapshot(db, carol_id, "carol", day, 3)
    db.commit()

    summary = evaluate_titles(db, now)
    db.commit()
    assert summary["snapshot_date"] == now.date().isoformat()
    owned = {(row.user_id, row.title_id) for row in db.query(UserTitle).all()}
    assert (alice_id, "global_rank1") in owned
    assert (bob_id, "global_rank2") in owned
    assert (carol_id, "global_rank3") in owned
    for owner_id in (alice_id, bob_id, carol_id):
        assert (owner_id, "mythical") in owned

    first_awards = db.query(TitleAwardEvent).count()
    repeated = evaluate_titles(db, now)
    db.commit()
    assert repeated["awarded"] == 0
    assert db.query(TitleAwardEvent).count() == first_awards

    rank1 = (
        db.query(UserTitle)
        .filter(UserTitle.user_id == alice_id, UserTitle.title_id == "global_rank1")
        .one()
    )
    assert rank1.expires_at is not None
    assert now < rank1.expires_at <= now + timedelta(days=7, minutes=1)


def test_global_title_is_not_awarded_with_a_missing_day(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    # Seven rows, but one day in the window is missing.
    for offset in [1, 2, 3, 5, 6, 7, 8]:
        _seed_snapshot(db, user_id, "alice", (now - timedelta(days=offset)).date(), 1)
    db.commit()

    evaluate_titles(db, now)
    db.commit()
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == "global_rank1")
        .count()
        == 0
    )


def test_global_title_renews_at_seven_days_and_expires_when_position_is_lost(client, db):
    alice, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    # Bob is faster, so the server-generated snapshot for the later checkpoint
    # shows Alice outside first place.
    _submit(client, None, "bob", "bob@example.com", 140)
    now = datetime.now(timezone.utc)
    _seed_run(db, user_id, "alice", now, 7, 1)
    db.commit()

    evaluate_titles(db, now)
    db.commit()
    owned = (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == "global_rank1")
        .one()
    )
    first_expiry = owned.expires_at
    assert now < first_expiry <= now + timedelta(days=7, minutes=1)

    # Before the checkpoint nothing changes.
    evaluate_titles(db, now + timedelta(days=3))
    db.commit()
    db.refresh(owned)
    assert owned.expires_at == first_expiry

    # At the checkpoint the last completed day (day 6) is checked: Alice held #1.
    checkpoint_day = (now + timedelta(days=6)).date()
    _seed_snapshot(db, user_id, "alice", checkpoint_day, 1)
    db.commit()
    renewal = now + timedelta(days=7)
    evaluate_titles(db, renewal)
    db.commit()
    db.refresh(owned)
    assert owned.renewed_at == renewal
    assert owned.expires_at == renewal + timedelta(days=7)

    # Next checkpoint: Alice no longer holds #1, so the title expires exactly
    # at that checkpoint and its ownership record is kept.
    loss_time = renewal + timedelta(days=7)
    evaluate_titles(db, loss_time)
    db.commit()
    db.refresh(owned)
    assert owned.expires_at == loss_time
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == "global_rank1")
        .count()
        == 1
    )

    # Re-qualifying later creates a new active period without rewriting the
    # original earned_at or duplicating the ownership row.
    earned_at = owned.earned_at
    requalified_at = loss_time + timedelta(days=1)
    requal_days = [
        (requalified_at - timedelta(days=offset)).date() for offset in range(1, 8)
    ]
    # Replace any server-generated rows for those days with the verified
    # first-place rows this scenario needs.
    db.query(DailyLeaderboardSnapshot).filter(
        DailyLeaderboardSnapshot.snapshot_date.in_([day.isoformat() for day in requal_days])
    ).delete(synchronize_session=False)
    for day in requal_days:
        _seed_snapshot(db, user_id, "alice", day, 1)
    db.commit()
    evaluate_titles(db, requalified_at)
    db.commit()
    db.refresh(owned)
    assert owned.earned_at == earned_at
    assert owned.expires_at == requalified_at + timedelta(days=7)
    assert owned.renewed_at == requalified_at


def test_seasonal_global_one_requires_seven_days_and_expires_after_30_days(client, db):
    alice, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    season = ensure_current_season(db)
    now = datetime.now(timezone.utc)
    season.start_at = now - timedelta(days=30)
    season.end_at = now + timedelta(days=10)
    db.commit()

    _seed_run(db, user_id, "alice", now, SEASON_HOLD_DAYS, 1, season.id)
    db.commit()

    summary = evaluate_titles(db, now)
    db.commit()
    seasonal_id = f"season_global_rank1_{season.season_number}"
    assert summary["seasonal"] == 1
    owned = (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == seasonal_id)
        .one()
    )
    assert owned.season_id == season.id
    assert owned.expires_at == now + timedelta(days=30)

    repeated = evaluate_titles(db, now)
    db.commit()
    assert repeated["awarded"] == 0
    db.refresh(owned)
    assert owned.expires_at == now + timedelta(days=30)

    # 31 days later the award is inactive; the historical row remains.
    later = now + timedelta(days=31)
    evaluate_titles(db, later)
    db.commit()
    db.refresh(owned)
    assert owned.expires_at <= later
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == seasonal_id)
        .count()
        == 1
    )


def test_unverified_gap_breaks_seasonal_streak(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    season = ensure_current_season(db)
    now = datetime.now(timezone.utc)
    season.start_at = now - timedelta(days=30)
    season.end_at = now + timedelta(days=10)
    db.commit()

    for offset in [1, 3, 4, 5, 6, 7, 8]:
        _seed_snapshot(
            db, user_id, "alice", (now - timedelta(days=offset)).date(), 1, season.id
        )
    db.commit()

    summary = evaluate_titles(db, now)
    db.commit()
    assert summary["seasonal"] == 0
    assert (
        db.query(UserTitle)
        .filter(
            UserTitle.user_id == user_id,
            UserTitle.title_id == f"season_global_rank1_{season.season_number}",
        )
        .count()
        == 0
    )


def test_completed_season_needs_all_three_requirements_for_champion_and_podium(client, db):
    from app.services.season import _finalize_season

    alice, alice_id = _submit(client, None, "alice", "alice@example.com", 120)
    bob, bob_id = _submit(client, None, "bob", "bob@example.com", 110)
    carol, carol_id = _submit(client, None, "carol", "carol@example.com", 100)
    now = datetime.now(timezone.utc)
    season = Season(
        season_number=77,
        start_at=now - timedelta(days=25),
        end_at=now - timedelta(days=1),
        status="active",
    )
    db.add(season)
    db.flush()

    # Alice held #1 for 15 days; Bob held #2 for 15 days; both satisfy the
    # 15-day top-10 requirement. Carol has no qualifying history.
    for offset in range(1, 16):
        day = (now - timedelta(days=offset)).date()
        _seed_snapshot(db, alice_id, "alice", day, 1, season.id)
        _seed_snapshot(db, bob_id, "bob", day, 2, season.id)
    _seed_entry(db, alice_id, "alice", season, 160, 2, now)
    _seed_entry(db, bob_id, "bob", season, 150, 2, now)
    _seed_entry(db, carol_id, "carol", season, 140, 2, now)
    db.commit()

    assert _finalize_season(db, season) is True
    db.commit()

    owned = {(row.user_id, row.title_id) for row in db.query(UserTitle).all()}
    assert (alice_id, "global_s77_rank1") in owned
    assert (alice_id, "global_s77_top10") in owned
    assert (bob_id, "global_s77_rank2") in owned
    assert (bob_id, "global_s77_top10") in owned
    assert (carol_id, "global_s77_top10") in owned
    assert (carol_id, "global_s77_rank3") not in owned
    # S1 Global No. 1 is separate from the champion title.
    assert (alice_id, "season_global_rank1_77") in owned


def test_season_champion_is_rejected_for_final_day_only_first_place(client, db):
    from app.services.season import _finalize_season

    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    season = Season(
        season_number=78,
        start_at=now - timedelta(days=20),
        end_at=now - timedelta(days=1),
        status="active",
    )
    db.add(season)
    db.flush()
    _seed_snapshot(
        db, user_id, "alice", (now - timedelta(days=1)).date(), 1, season.id
    )
    _seed_entry(db, user_id, "alice", season, 160, 2, now)
    db.commit()

    _finalize_season(db, season)
    db.commit()
    owned = {(row.user_id, row.title_id) for row in db.query(UserTitle).all()}
    assert (user_id, "global_s78_rank1") not in owned
    assert (user_id, "global_s78_top10") in owned
    assert (user_id, "season_global_rank1_78") not in owned


def test_completed_season_titles_are_idempotent(client, db):
    from app.services.season import _finalize_season

    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    season = Season(
        season_number=79,
        start_at=now - timedelta(days=25),
        end_at=now - timedelta(days=1),
        status="active",
    )
    db.add(season)
    db.flush()
    for offset in range(1, 16):
        _seed_snapshot(
            db, user_id, "alice", (now - timedelta(days=offset)).date(), 1, season.id
        )
    _seed_entry(db, user_id, "alice", season, 160, 2, now)
    db.commit()

    assert _finalize_season(db, season) is True
    db.commit()
    awards = db.query(TitleAwardEvent).count()
    titles = db.query(UserTitle).count()
    # A second call cannot re-finalize the season or duplicate awards.
    assert _finalize_season(db, season) is False
    db.commit()
    assert db.query(TitleAwardEvent).count() == awards
    assert db.query(UserTitle).count() == titles


def test_title_checklist_reads_real_progress_from_the_api(client, db, auth_headers):
    user_id = client.get("/api/auth/me", headers=auth_headers).json()["id"]
    season = db.query(Season).filter(Season.status == "active").one()
    now = datetime.now(timezone.utc)
    season.start_at = now - timedelta(days=30)
    season.end_at = now + timedelta(days=10)
    for offset in range(1, 16):
        rank = 1 if offset <= 7 else 2
        _seed_snapshot(
            db,
            user_id,
            "alice",
            (now - timedelta(days=offset)).date(),
            rank,
            season.id,
        )
    db.commit()

    response = client.get("/api/seasons/titles/me", headers=auth_headers)
    assert response.status_code == 200, response.text
    catalog = {item["title_id"]: item for item in response.json()["catalog"]}

    global_one = catalog["global_rank1"]
    assert global_one["owned"] is True
    assert global_one["requirements"][0]["completed"] is True
    assert global_one["progress_completed"] == 1
    assert global_one["progress_total"] == 1
    assert global_one["next_check_label"] == "Next verification"

    champion = catalog[f"global_s{season.season_number}_rank1"]
    assert champion["progress_total"] == 3
    assert champion["progress_completed"] == 2
    statuses = {item["key"]: item["status"] for item in champion["requirements"]}
    assert statuses["season_hold_1"] == "completed"
    assert statuses["season_top10_days"] == "completed"
    assert statuses["season_finish_1"] == "pending"
    assert champion["next_check_label"] == "Season ends"

    seasonal_one = catalog[f"season_global_rank1_{season.season_number}"]
    assert seasonal_one["owned"] is True
    assert seasonal_one["next_check_label"] == "Expires"
    assert seasonal_one["requirements"][0]["completed"] is True


def test_expired_equipped_title_is_removed_but_ownership_is_kept(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    _submit(client, None, "bob", "bob@example.com", 140)
    now = datetime.now(timezone.utc)
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="global_rank1",
            season_id=None,
            earned_at=now - timedelta(days=14),
            expires_at=now - timedelta(days=1),
        )
    )
    db.add(EquippedTitle(user_id=user_id, title_id="global_rank1"))
    db.commit()

    evaluate_titles(db, now)
    db.commit()
    assert db.query(EquippedTitle).filter(EquippedTitle.user_id == user_id).count() == 0
    assert (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == "global_rank1")
        .count()
        == 1
    )


def test_equip_switches_and_persists_the_selected_owned_title(
    client, db, registered_user, auth_headers
):
    user_id = registered_user["user"]["id"]
    now = datetime.now(timezone.utc)
    db.add_all(
        [
            UserTitle(
                user_id=user_id,
                title_id="season_global_rank1_1",
                season_id=None,
                earned_at=now,
                expires_at=None,
            ),
            UserTitle(
                user_id=user_id,
                title_id="mythical",
                season_id=None,
                earned_at=now,
                expires_at=None,
            ),
        ]
    )
    db.commit()

    first = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": "season_global_rank1_1"},
        headers=auth_headers,
    )
    assert first.status_code == 200, first.text
    assert first.json()["equipped_title_id"] == "season_global_rank1_1"

    second = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": "mythical"},
        headers=auth_headers,
    )
    assert second.status_code == 200, second.text
    assert second.json()["equipped_title_id"] == "mythical"
    assert db.query(EquippedTitle).filter(EquippedTitle.user_id == user_id).count() == 1
    assert db.get(EquippedTitle, user_id).title_id == "mythical"
    assert client.get("/api/auth/me", headers=auth_headers).json()["title"][
        "title_id"
    ] == "mythical"


def test_equipped_title_is_exposed_and_survives_auth_and_profile_round_trips(
    client, db, registered_user, auth_headers
):
    user_id = registered_user["user"]["id"]
    username = registered_user["user"]["username"]
    now = datetime.now(timezone.utc)
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="season_global_rank1_1",
            season_id=None,
            earned_at=now,
            expires_at=None,
        )
    )
    db.add(EquippedTitle(user_id=user_id, title_id="season_global_rank1_1"))
    db.commit()

    auth_me = client.get("/api/auth/me", headers=auth_headers)
    assert auth_me.status_code == 200, auth_me.text
    assert auth_me.json()["title"]["title_id"] == "season_global_rank1_1"
    assert auth_me.json()["title"]["tier"] == "season_global_rank1"

    profile = client.get(f"/api/users/{username}")
    assert profile.status_code == 200, profile.text
    assert profile.json()["title"]["title_id"] == "season_global_rank1_1"

    public = client.get(f"/api/users/{username}/public")
    assert public.status_code == 200, public.text
    assert public.json()["title"]["title_id"] == "season_global_rank1_1"

    analytics = client.get("/api/stats/analytics", headers=auth_headers)
    assert analytics.status_code == 200, analytics.text
    assert analytics.json()["profile"]["title"]["title_id"] == "season_global_rank1_1"


def test_equip_rejects_unowned_and_expired_titles(client, db, registered_user, auth_headers):
    user_id = registered_user["user"]["id"]
    response = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": "mythical"},
        headers=auth_headers,
    )
    assert response.status_code == 403

    now = datetime.now(timezone.utc)
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="season_global_rank1_1",
            season_id=None,
            earned_at=now - timedelta(days=2),
            expires_at=now - timedelta(days=1),
        )
    )
    db.commit()
    expired = client.patch(
        "/api/seasons/titles/me/equipped",
        json={"title_id": "season_global_rank1_1"},
        headers=auth_headers,
    )
    assert expired.status_code == 403
    assert db.query(EquippedTitle).filter(EquippedTitle.user_id == user_id).count() == 0


def test_titles_endpoint_handles_user_with_no_earned_titles(
    client, db, registered_user, auth_headers
):
    db.query(Season).delete()
    db.commit()
    response = client.get("/api/seasons/titles/me", headers=auth_headers)
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["titles"] == []
    assert payload["equipped_title_id"] is None
    assert payload["catalog"]
    assert all(not title["owned"] for title in payload["catalog"])


def test_titles_endpoint_still_returns_owned_titles_if_evaluation_fails(
    client, db, registered_user, auth_headers, monkeypatch
):
    user_id = registered_user["user"]["id"]
    now = datetime.now(timezone.utc)
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="mythical",
            season_id=None,
            earned_at=now,
            expires_at=None,
        )
    )
    db.commit()

    def unavailable(*args, **kwargs):
        raise SQLAlchemyError("simulated title snapshot failure: SELECT hidden")

    monkeypatch.setattr("app.api.seasons.evaluate_titles", unavailable)
    response = client.get("/api/seasons/titles/me", headers=auth_headers)
    assert response.status_code == 200, response.text
    payload = response.json()
    assert [title["title_id"] for title in payload["titles"]] == ["mythical"]
    assert payload["catalog"]
    assert "SELECT hidden" not in response.text


def test_global_title_ownership_cannot_duplicate(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    now = datetime.now(timezone.utc)
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="global_rank2",
            season_id=None,
            earned_at=now,
        )
    )
    db.commit()
    db.add(
        UserTitle(
            user_id=user_id,
            title_id="global_rank2",
            season_id=None,
            earned_at=now,
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()