"""Leaderboard, stats, profile, achievements, settings integration tests."""

from app.models import (
    Achievement,
    TestResult as ModelTestResult,
    UserAchievement,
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


def _submit_clean(client, headers, wpm=100, **config):
    session = start_test(client, headers, **config)
    max_ms = session.get("duration_seconds") * 1000 if session.get("duration_seconds") else None
    events = perfect_run(session["text"], wpm=wpm, max_ms=max_ms)
    res = client.post(f"/api/tests/{session['session_id']}/complete", json={"keystrokes": events}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_leaderboard_populated(client, auth_headers):
    _submit_clean(client, auth_headers, mode="time", duration_seconds=15)
    res = client.get("/api/leaderboards/?mode=time&duration_seconds=15&period=all_time", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert len(body["items"]) == 1
    assert body["items"][0]["username"] == "alice"
    assert body["user_rank"] == 1


def test_leaderboards_separated_by_config(client, auth_headers):
    _submit_clean(client, auth_headers, mode="time", duration_seconds=15)
    res30 = client.get("/api/leaderboards/?mode=time&duration_seconds=30&period=all_time", headers=auth_headers)
    assert res30.status_code == 200
    assert len(res30.json()["items"]) == 0
    assert res30.json()["user_rank"] is None


def test_leaderboard_ranking_order(client):
    def reg(username, email):
        r = _register(client, username, email)
        return {"Authorization": f"Bearer {r['access_token']}"}

    h1 = reg("fast", "fast@example.com")
    h2 = reg("slow", "slow@example.com")
    _submit_clean(client, h1, wpm=120, mode="time", duration_seconds=15)
    _submit_clean(client, h2, wpm=60, mode="time", duration_seconds=15)
    res = client.get("/api/leaderboards/?mode=time&duration_seconds=15&period=all_time", headers=h1)
    items = res.json()["items"]
    assert items[0]["username"] == "fast"
    assert items[1]["username"] == "slow"
    assert res.json()["user_rank"] == 1


def test_stats_summary(client, auth_headers):
    _submit_clean(client, auth_headers, mode="time", duration_seconds=15)
    res = client.get("/api/stats", headers=auth_headers)
    assert res.status_code == 200
    s = res.json()
    assert s["total_tests"] == 1
    assert s["best_wpm"] > 0
    assert s["avg_accuracy"] == 100.0


def test_stats_history(client, auth_headers):
    completion = _submit_clean(client, auth_headers, mode="time", duration_seconds=15)
    res = client.get("/api/stats/history?days=30", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["current_streak"] == 1
    assert len(body["wpm_series"]) == 30
    assert any(p["wpm"] > 0 for p in body["wpm_series"])
    result = completion["result"]
    activity_day = next(
        point for point in body["activity"] if point["date"] == result["completed_at"][:10]
    )
    assert activity_day["tests"] == 1
    assert activity_day["time_ms"] == result["elapsed_ms"]


def test_stats_history_excludes_suspicious_results(client, auth_headers, db):
    valid = _submit_clean(client, auth_headers, wpm=80, mode="time", duration_seconds=15)
    suspicious = _submit_clean(client, auth_headers, wpm=120, mode="time", duration_seconds=15)
    db.query(ModelTestResult).filter(
        ModelTestResult.id == suspicious["result"]["id"]
    ).update({ModelTestResult.result_status: "suspicious"})
    db.commit()

    res = client.get("/api/stats/history?days=30", headers=auth_headers)
    assert res.status_code == 200
    activity = res.json()["activity"]
    assert sum(point["tests"] for point in activity) == 1
    assert sum(point["time_ms"] for point in activity) == valid["result"]["elapsed_ms"]


def test_profile_public(client, auth_headers, registered_user):
    _submit_clean(client, auth_headers, mode="time", duration_seconds=15)
    res = client.get("/api/users/alice")
    assert res.status_code == 200
    body = res.json()
    assert body["user"]["username"] == "alice"
    assert body["stats"]["total_tests"] == 1
    assert len(body["personal_bests"]) == 1
    assert len(body["recent_results"]) == 1


def test_profile_404(client):
    assert client.get("/api/users/nobody").status_code == 404


def test_achievements_unlock_on_valid_result(client, auth_headers, db, registered_user):
    _submit_clean(client, auth_headers, wpm=120, mode="time", duration_seconds=15)
    user_id = registered_user["user"]["id"]
    first_test = db.query(Achievement).filter_by(key="first_test").one()
    unlocked = (
        db.query(UserAchievement)
        .filter_by(user_id=user_id, achievement_id=first_test.id)
        .one()
    )
    unlocked.achievement_id = first_test.id.ljust(36)
    db.commit()

    retry = _submit_clean(client, auth_headers, wpm=100, mode="time", duration_seconds=15)
    assert retry["status"] == "valid"
    assert sum(
        row.achievement_id.rstrip() == first_test.id.rstrip()
        for row in db.query(UserAchievement)
        .filter_by(user_id=user_id)
        .all()
    ) == 1

    res = client.get("/api/achievements", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    unlocked_keys = {i["achievement"]["key"] for i in body["items"] if i["unlocked_at"]}
    assert "first_test" in unlocked_keys
    assert "wpm_100" in unlocked_keys
    assert "perfect_accuracy" in unlocked_keys


def test_public_profile_lists_achievements(client, auth_headers):
    _submit_clean(client, auth_headers, wpm=120, mode="time", duration_seconds=15)
    res = client.get("/api/users/alice/public")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["is_private"] is False
    keys = {item["key"] for item in body["achievements"]}
    assert "first_test" in keys
    sample = body["achievements"][0]
    assert {"key", "name", "icon", "description"} <= set(sample)


def test_settings_default_and_patch(client, auth_headers):
    res = client.get("/api/settings", headers=auth_headers)
    assert res.status_code == 200
    defaults = res.json()
    assert defaults["theme"] == "default"
    assert defaults["show_wpm"] is False
    assert defaults["show_accuracy"] is False
    patched = client.patch(
        "/api/settings",
        json={"theme": "nord", "font_size": 26, "show_wpm": True},
        headers=auth_headers,
    )
    assert patched.status_code == 200
    assert patched.json()["theme"] == "nord"
    assert patched.json()["font_size"] == 26
    assert patched.json()["show_wpm"] is True
    assert patched.json()["show_accuracy"] is False
    accuracy_patch = client.patch(
        "/api/settings",
        json={"show_accuracy": True},
        headers=auth_headers,
    )
    assert accuracy_patch.status_code == 200
    assert accuracy_patch.json()["show_wpm"] is True
    assert accuracy_patch.json()["show_accuracy"] is True


def test_invalid_settings_patch(client, auth_headers):
    res = client.patch("/api/settings", json={"font_size": 5}, headers=auth_headers)
    assert res.status_code == 422


def test_unauthorized_access(client):
    for path in ["/api/stats", "/api/tests/history", "/api/settings", "/api/achievements"]:
        assert client.get(path).status_code == 401, path


def test_admin_role_required(client, auth_headers):
    assert client.get("/api/admin/system", headers=auth_headers).status_code == 403
