from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.models import DailyLeaderboardSnapshot, EquippedTitle, Season, TitleAwardEvent, UserTitle
from app.services.season import ensure_current_season, next_season_end_at
from app.services.titles import (
    SEASON_STREAK_DAYS,
    catalog_title,
    ensure_daily_snapshots,
    evaluate_titles,
)
from tests.conftest import perfect_run, start_test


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
    register = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": "password123"},
    )
    assert register.status_code == 201, register.text
    payload = register.json()
    auth = {"Authorization": f"Bearer {payload['access_token']}"}
    _run(client, auth, wpm, duration)
    return auth, payload["user"]["id"]


def test_catalog_uses_blue_global_and_gold_champion_identities():
    global_title = catalog_title("global_rank1")
    assert global_title["color"] == "#2f6bff"
    assert global_title["animation"] == "blue-shine"
    assert global_title["expires_in_days"] == 7

    champion = catalog_title("global_s1_rank1")
    assert champion["name"] == "S1 Global Champion"
    assert champion["color"] == "#ffd166"
    assert champion["animation"] == "gold-shine"


def test_daily_snapshots_are_idempotent_per_utc_day(client, db):
    _submit(client, None, "alice", "alice@example.com", 120)
    # The completion endpoint evaluates titles, so clear the rows it created to
    # exercise the snapshot writer itself.
    db.query(DailyLeaderboardSnapshot).delete()
    db.commit()
    now = datetime.now(timezone.utc)
    first = ensure_daily_snapshots(db, now)
    second = ensure_daily_snapshots(db, now)
    assert first > 0
    assert second == 0
    rows = db.query(DailyLeaderboardSnapshot).all()
    assert {row.snapshot_date for row in rows} == {now.date().isoformat()}


def test_global_and_mythical_titles_are_awarded_once(client, db):
    alice, alice_id = _submit(client, None, "alice", "alice@example.com", 125)
    bob_auth, bob_id = _submit(client, None, "bob", "bob@example.com", 110)
    carol_auth, carol_id = _submit(client, None, "carol", "carol@example.com", 95)
    _submit(client, None, "dave", "dave@example.com", 80)
    # Different duration boards give Bob and Carol their own first places.
    _run(client, bob_auth, 110, duration=30)
    _run(client, carol_auth, 95, duration=60)

    now = datetime.now(timezone.utc)
    summary = evaluate_titles(db, now)
    db.commit()
    assert summary["snapshot_date"] == now.date().isoformat()
    rows = db.query(UserTitle).all()
    owned = {(row.user_id, row.title_id) for row in rows}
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
    assert db.query(UserTitle).count() == len(rows)

    rank1 = (
        db.query(UserTitle)
        .filter(UserTitle.user_id == alice_id, UserTitle.title_id == "global_rank1")
        .one()
    )
    assert rank1.expires_at is not None
    assert rank1.expires_at > now
    assert rank1.expires_at <= now + timedelta(days=7, minutes=1)


def test_seasonal_title_requires_seven_consecutive_snapshot_days(client, db):
    auth, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    season = ensure_current_season(db)
    db.commit()
    now = datetime.now(timezone.utc)

    for offset in range(1, SEASON_STREAK_DAYS):
        snapshot_day = (now - timedelta(days=offset)).date().isoformat()
        db.add(
            DailyLeaderboardSnapshot(
                snapshot_date=snapshot_day,
                board_key="overall",
                mode="overall",
                duration_seconds=None,
                word_count=None,
                language=None,
                season_id=season.id,
                rank=1,
                user_id=user_id,
                username="alice",
                avatar_url=None,
                wpm=120.0,
                accuracy=100.0,
                result_date=now - timedelta(days=offset),
            )
        )
    db.commit()

    summary = evaluate_titles(db, now)
    db.commit()
    seasonal_id = f"season_global_rank1_{season.season_number}"
    assert summary["seasonal"] == 1
    owned = (
        db.query(UserTitle)
        .filter(UserTitle.user_id == user_id, UserTitle.title_id == seasonal_id)
        .all()
    )
    assert len(owned) == 1
    assert owned[0].season_id == season.id
    assert owned[0].expires_at == next_season_end_at(db, season)
    assert owned[0].expires_at > now

    repeated = evaluate_titles(db, now)
    db.commit()
    assert repeated["awarded"] == 0
    assert db.query(UserTitle).filter(UserTitle.title_id == seasonal_id).count() == 1


def test_unverified_gap_breaks_seasonal_streak(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    season = ensure_current_season(db)
    db.commit()
    now = datetime.now(timezone.utc)

    # Six rows ending yesterday, but the day before yesterday is missing.
    offsets = [1, 3, 4, 5, 6, 7]
    for offset in offsets:
        snapshot_day = (now - timedelta(days=offset)).date().isoformat()
        db.add(
            DailyLeaderboardSnapshot(
                snapshot_date=snapshot_day,
                board_key="overall",
                mode="overall",
                duration_seconds=None,
                word_count=None,
                language=None,
                season_id=season.id,
                rank=1,
                user_id=user_id,
                username="alice",
                avatar_url=None,
                wpm=120.0,
                accuracy=100.0,
                result_date=now - timedelta(days=offset),
            )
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


def test_expired_equipped_title_is_removed_but_ownership_is_kept(client, db):
    _, user_id = _submit(client, None, "alice", "alice@example.com", 120)
    # Bob overtakes Alice, so Alice's stale rank-1 title is not renewed.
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
