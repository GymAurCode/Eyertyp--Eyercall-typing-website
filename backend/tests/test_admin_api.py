import pytest

from app.models import (
    AdminAuditLog,
    LeaderboardEntry,
    Season,
    TestResult as ModelTestResult,
    TypingStatistic,
    User,
)
from tests.conftest import perfect_run, start_test


def _register_admin(client, db):
    response = client.post(
        "/api/auth/register",
        json={"username": "siteadmin", "email": "admin@example.com", "password": "password123"},
    )
    assert response.status_code == 201, response.text
    user = db.query(User).filter(User.username == "siteadmin").one()
    user.role = "admin"
    db.commit()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _submit_result(client, headers, wpm=80):
    session = start_test(client, headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=wpm, max_ms=15_000)
    response = client.post(
        f"/api/tests/{session['session_id']}/complete",
        json={"keystrokes": events},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()["result"]


def test_admin_endpoints_require_database_admin_role(client, auth_headers):
    for path in (
        "/api/admin/system",
        "/api/admin/users",
        "/api/admin/leaderboard",
        "/api/admin/suspicious",
    ):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=auth_headers).status_code == 403
    assert client.post(
        "/api/admin/users/missing/competition-results",
        json={
            "confirm": True,
            "mode": "time",
            "duration_seconds": 30,
            "target_wpm": 90,
            "target_accuracy": 95,
            "reason": "Admin role required",
        },
    ).status_code == 401
    assert client.patch(
        "/api/admin/results/missing/competition-approval",
        json={"approved": True, "confirm": True, "reason": "Admin role required"},
    ).status_code == 401
    assert client.post(
        "/api/admin/users/missing/competition-results",
        headers=auth_headers,
        json={
            "confirm": True,
            "mode": "time",
            "duration_seconds": 30,
            "target_wpm": 90,
            "target_accuracy": 95,
            "reason": "Admin role required",
        },
    ).status_code == 403


def test_admin_dashboard_user_search_and_profile_are_real_api_data(client, db):
    user_headers = {
        "Authorization": f"Bearer {client.post('/api/auth/register', json={'username': 'alice', 'email': 'alice@example.com', 'password': 'password123'}).json()['access_token']}"
    }
    _submit_result(client, user_headers)
    admin_headers = _register_admin(client, db)

    system = client.get("/api/admin/system", headers=admin_headers)
    assert system.status_code == 200, system.text
    assert system.json()["total_users"] == 2
    assert system.json()["total_typing_tests"] == 1
    assert system.json()["total_leaderboard_entries"] == 1
    assert system.json()["recent_activity"][0]["username"] == "alice"

    users = client.get("/api/admin/users?q=alice%40example.com", headers=admin_headers)
    assert users.status_code == 200, users.text
    user = users.json()["items"][0]
    assert user["username"] == "alice"
    profile = client.get(f"/api/admin/users/{user['id']}", headers=admin_headers)
    assert profile.status_code == 200, profile.text
    assert profile.json()["stats"]["total_tests"] == 1
    history = client.get(
        f"/api/admin/users/{user['id']}/results?category=standard",
        headers=admin_headers,
    )
    assert history.status_code == 200, history.text
    assert history.json()["total"] == 1


def test_unapproved_competition_result_stays_out_of_public_ranking(client, db):
    user_response = client.post(
        "/api/auth/register",
        json={"username": "competition_user", "email": "competition@example.com", "password": "password123"},
    )
    user_headers = {"Authorization": f"Bearer {user_response.json()['access_token']}"}
    result_payload = _submit_result(client, user_headers, wpm=85)
    result = db.get(ModelTestResult, result_payload["id"])
    result.synthetic_batch_id = "competitive-seed-1umermughal-v1"
    db.commit()
    admin_headers = _register_admin(client, db)

    public = client.get("/api/leaderboards/?mode=time&duration_seconds=15")
    assert public.status_code == 200, public.text
    assert public.json()["items"] == []

    admin_board = client.get(
        "/api/admin/leaderboard?mode=time&duration_seconds=15",
        headers=admin_headers,
    )
    assert admin_board.status_code == 200, admin_board.text
    assert admin_board.json()["items"] == []
    profile = client.get(
        f"/api/admin/users/{result.user_id}",
        headers=admin_headers,
    )
    assert profile.status_code == 200
    assert profile.json()["stats"] is None
    assert profile.json()["personal_bests"] == []

    approval = client.patch(
        f"/api/admin/results/{result.id}/competition-approval",
        headers=admin_headers,
        json={"approved": True, "confirm": True, "reason": "Approved competition result"},
    )
    assert approval.status_code == 200, approval.text
    assert approval.json()["eligible"] is True
    db.expire_all()
    assert db.get(ModelTestResult, result.id).competition_approved_by is not None
    public = client.get("/api/leaderboards/?mode=time&duration_seconds=15")
    assert public.status_code == 200, public.text
    item = next(row for row in public.json()["items"] if row["username"] == "competition_user")
    assert item["is_competition"] is True
    assert item["wpm"] == round(result.adjusted_wpm, 1)


def test_admin_competition_attempts_use_replay_scoring_and_existing_boards(client, db):
    target_response = client.post(
        "/api/auth/register",
        json={"username": "1umermughal", "email": "owner@example.com", "password": "password123"},
    )
    target_id = target_response.json()["user"]["id"]
    admin_headers = _register_admin(client, db)

    standard_response = client.post(
        "/api/auth/register",
        json={"username": "student", "email": "student@example.com", "password": "password123"},
    )
    standard_headers = {"Authorization": f"Bearer {standard_response.json()['access_token']}"}
    standard_session = start_test(client, standard_headers, mode="time", duration_seconds=30)
    standard_events = perfect_run(standard_session["text"], wpm=80, max_ms=30_000)
    standard_result_response = client.post(
        f"/api/tests/{standard_session['session_id']}/complete",
        json={"keystrokes": standard_events},
        headers=standard_headers,
    )
    assert standard_result_response.status_code == 200, standard_result_response.text

    cases = [
        ("words", None, 10, 112, 98, "/api/leaderboards/?mode=words&word_count=10"),
        ("time", 30, None, 98, 95, "/api/leaderboards/?mode=time&duration_seconds=30"),
        ("time", 60, None, 89, 97, "/api/leaderboards/?mode=time&duration_seconds=60"),
    ]
    created = []
    for mode, duration, word_count, target_wpm, target_accuracy, board_path in cases:
        response = client.post(
            f"/api/admin/users/{target_id}/competition-results",
            headers=admin_headers,
            json={
                "confirm": True,
                "mode": mode,
                "duration_seconds": duration,
                "word_count": word_count,
                "target_wpm": target_wpm,
                "target_accuracy": target_accuracy,
                "reason": "Create competition attempt",
            },
        )
        assert response.status_code == 201, response.text
        result = response.json()["result"]
        assert result["is_synthetic"] is True
        assert result["is_competition"] is True
        assert result["competition_approved_at"] is not None
        assert result["adjusted_wpm"] == pytest.approx(target_wpm, abs=0.1)
        assert result["accuracy"] == pytest.approx(target_accuracy, abs=1.0)
        assert response.json()["leaderboard_eligible"] is True
        listed = client.get(board_path)
        item = next(row for row in listed.json()["items"] if row["username"] == "1umermughal")
        assert item["is_competition"] is True
        assert item["wpm"] == pytest.approx(result["adjusted_wpm"], abs=0.1)
        created.append((result, board_path))

    for result, board_path in created:
        approval = client.patch(
            f"/api/admin/results/{result['id']}/competition-approval",
            headers=admin_headers,
            json={"approved": True, "confirm": True, "reason": "Approved for competition"},
        )
        assert approval.status_code == 200, approval.text
        response = client.get(board_path)
        assert response.status_code == 200, response.text
        item = next(row for row in response.json()["items"] if row["username"] == "1umermughal")
        assert item["is_competition"] is True
        assert item["wpm"] == pytest.approx(result["adjusted_wpm"], abs=0.1)
        assert item["accuracy"] == pytest.approx(result["accuracy"], abs=0.1)

    ranked = client.get("/api/leaderboards/?mode=time&duration_seconds=30")
    names = [item["username"] for item in ranked.json()["items"]]
    assert names.index("1umermughal") < names.index("student")
    global_board = client.get("/api/leaderboards/?mode=overall")
    global_owner = next(
        item for item in global_board.json()["items"] if item["username"] == "1umermughal"
    )
    assert global_owner["is_competition"] is True
    assert global_owner["wpm"] == pytest.approx(created[0][0]["adjusted_wpm"], abs=0.1)
    admin_ranked = client.get(
        "/api/admin/leaderboard?mode=time&duration_seconds=30",
        headers=admin_headers,
    )
    owner_row = next(row for row in admin_ranked.json()["items"] if row["username"] == "1umermughal")
    assert owner_row["rank"] == 1
    assert owner_row["is_competition"] is True

    assert db.query(ModelTestResult).filter_by(user_id=target_id, is_synthetic=True).count() == 3
    assert db.query(LeaderboardEntry).filter_by(user_id=target_id).count() == 3
    owner_profile = client.get(f"/api/admin/users/{target_id}", headers=admin_headers)
    assert owner_profile.status_code == 200
    assert owner_profile.json()["stats"] is not None
    assert owner_profile.json()["stats"]["total_tests"] == 3
    assert len(owner_profile.json()["personal_bests"]) == 3

    season = db.query(Season).filter(Season.status == "active").one()
    assert {entry.season_id for entry in db.query(LeaderboardEntry).filter_by(user_id=target_id)} == {
        season.id
    }
    season_board = client.get(
        f"/api/leaderboards/?mode=overall&period=all_time&season_id={season.id}"
    )
    assert season_board.status_code == 200, season_board.text
    season_owner = next(
        row for row in season_board.json()["items"] if row["username"] == "1umermughal"
    )
    assert season_owner["wpm"] == pytest.approx(created[0][0]["adjusted_wpm"], abs=0.1)


def test_eligibility_changes_are_audited_and_affect_public_rankings(client, db):
    user_response = client.post(
        "/api/auth/register",
        json={"username": "ranked", "email": "ranked@example.com", "password": "password123"},
    )
    user_headers = {"Authorization": f"Bearer {user_response.json()['access_token']}"}
    result = _submit_result(client, user_headers)
    admin_headers = _register_admin(client, db)

    response = client.patch(
        f"/api/admin/results/{result['id']}/eligibility",
        headers=admin_headers,
        json={"eligible": False, "confirm": True, "reason": "Incorrect source record"},
    )
    assert response.status_code == 200, response.text
    assert client.get("/api/leaderboards/?mode=time&duration_seconds=15").json()["items"] == []
    audit = db.query(AdminAuditLog).filter_by(target_id=result["id"]).one()
    assert audit.action == "result.eligibility_changed"
    assert audit.old_values == {"eligible": True}
    assert audit.new_values == {"eligible": False}


def test_result_correction_is_validated_audited_and_recalculates_aggregates(client, db):
    user_response = client.post(
        "/api/auth/register",
        json={"username": "correction_user", "email": "correction@example.com", "password": "password123"},
    )
    user_headers = {"Authorization": f"Bearer {user_response.json()['access_token']}"}
    result_payload = _submit_result(client, user_headers, wpm=80)
    admin_headers = _register_admin(client, db)

    invalid = client.patch(
        f"/api/admin/results/{result_payload['id']}",
        headers=admin_headers,
        json={"confirm": True, "reason": "Fix source values", "adjusted_wpm": 250},
    )
    assert invalid.status_code == 422
    assert db.get(ModelTestResult, result_payload["id"]).adjusted_wpm == result_payload["adjusted_wpm"]

    corrected = client.patch(
        f"/api/admin/results/{result_payload['id']}",
        headers=admin_headers,
        json={
            "confirm": True,
            "reason": "Fix source values",
            "adjusted_wpm": 70,
            "accuracy": 95,
        },
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["result"]["adjusted_wpm"] == 70
    assert corrected.json()["result"]["accuracy"] == 95
    entry = db.query(LeaderboardEntry).filter_by(result_id=result_payload["id"]).one()
    assert entry.adjusted_wpm == 70
    assert entry.accuracy == 95
    stat = db.get(TypingStatistic, user_response.json()["user"]["id"])
    assert stat.best_wpm == 70
    audit = db.query(AdminAuditLog).filter_by(target_id=result_payload["id"]).one()
    assert audit.action == "result.corrected"
    assert audit.old_values["adjusted_wpm"] == result_payload["adjusted_wpm"]
    assert audit.new_values["adjusted_wpm"] == 70


def test_removing_result_requires_confirmation_and_preserves_audit_snapshot(client, db):
    user_response = client.post(
        "/api/auth/register",
        json={"username": "history_user", "email": "history@example.com", "password": "password123"},
    )
    user_headers = {"Authorization": f"Bearer {user_response.json()['access_token']}"}
    result = _submit_result(client, user_headers)
    admin_headers = _register_admin(client, db)

    unconfirmed = client.request(
        "DELETE",
        f"/api/admin/results/{result['id']}",
        headers=admin_headers,
        json={"confirm": False, "reason": "Wrong test record"},
    )
    assert unconfirmed.status_code == 400
    assert db.get(ModelTestResult, result["id"]) is not None

    removed = client.request(
        "DELETE",
        f"/api/admin/results/{result['id']}",
        headers=admin_headers,
        json={"confirm": True, "reason": "Wrong test record"},
    )
    assert removed.status_code == 200, removed.text
    assert db.get(ModelTestResult, result["id"]) is None
    audit = db.query(AdminAuditLog).filter_by(target_id=result["id"]).one()
    assert audit.action == "result.deleted"
    assert audit.old_values["adjusted_wpm"] == result["adjusted_wpm"]


def test_analytics_empty_history_returns_zeroed_shape(client, auth_headers):
    response = client.get("/api/stats/analytics?period=3months", headers=auth_headers)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["summary"]["total_tests"] == 0
    assert data["summary"]["best_wpm"] == 0
    assert data["wpm_trend"] == []


def test_analytics_leaderboard_ranks_return_numeric_best_wpm(client, auth_headers):
    result = _submit_result(client, auth_headers, wpm=80)
    response = client.get(
        "/api/stats/analytics?period=3months",
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    rank = next(
        item
        for item in response.json()["leaderboard_ranks"]
        if item["mode"] == "time" and item["duration_seconds"] == 15
    )
    assert rank["best_wpm"] == round(result["adjusted_wpm"], 1)


def test_unhandled_error_response_keeps_allowed_cors_header(client, auth_headers, monkeypatch):
    from app.api import analytics

    def fail_rank_lookup(*_args):
        raise RuntimeError("controlled test failure")

    monkeypatch.setattr(analytics, "_leaderboard_ranks", fail_rank_lookup)
    response = client.get(
        "/api/stats/analytics?period=3months",
        headers={**auth_headers, "Origin": "http://localhost:5173"},
    )
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_admin_recalculate_rebuilds_public_caches_without_demo_rows(client, db):
    user_response = client.post(
        "/api/auth/register",
        json={"username": "cache_user", "email": "cache@example.com", "password": "password123"},
    )
    user_headers = {"Authorization": f"Bearer {user_response.json()['access_token']}"}
    result_payload = _submit_result(client, user_headers)
    result = db.get(ModelTestResult, result_payload["id"])
    result.synthetic_batch_id = "demo-batch"
    db.commit()
    admin_headers = _register_admin(client, db)

    response = client.post(
        f"/api/admin/users/{result.user_id}/recalculate",
        headers=admin_headers,
        json={"confirm": True, "reason": "Exclude known competition batch"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["stats"]["total_tests"] == 0
    assert response.json()["personal_bests"] == []
    audit = db.query(AdminAuditLog).filter_by(target_id=result.user_id).one()
    assert audit.action == "user.statistics_recalculated"
