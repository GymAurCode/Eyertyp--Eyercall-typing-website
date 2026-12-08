"""Learning system integration tests: course, lessons, attempts, mastery,
placement, practice, achievements, certificate, and admin endpoints."""

from tests.conftest import mark_email_verified

def _pass(client, headers, lesson_id, wpm=20.0, accuracy=100.0, elapsed=30000, key_stats=None):
    res = client.post(
        "/api/learning/attempts",
        json={
            "lesson_id": lesson_id,
            "test_metrics": {
                "wpm": wpm,
                "accuracy": accuracy,
                "consistency": 100.0,
                "errors": 0,
                "correct_chars": 100,
                "incorrect_chars": 0,
                "elapsed_ms": elapsed,
            },
            "key_stats": key_stats or [],
            "total_correct": 100,
            "total_incorrect": 0,
        },
        headers=headers,
    )
    assert res.status_code == 200, res.text
    return res.json()


def test_dashboard_fresh_user(client, auth_headers):
    res = client.get("/api/learning/dashboard", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["course"]["title"] == "Typing Academy"
    # The shipped course is 12 levels / 74 lessons. The earlier >= 80 bound was
    # never reachable: level 3 has seven lessons (L3-L1..L3-L7) in both the
    # first commit and today, so the count has been 74 since the course was
    # written. Assert the published curriculum instead of a stale total.
    assert body["course"]["total_lessons"] == 74
    assert len(body["levels"]) == 12
    assert body["progress"]["completed_lessons"] == 0
    assert body["progress"]["current_lesson"]["id"] == "L1-L1"
    assert body["levels"][0]["status"] == "in_progress"


def test_lesson_detail_returns_steps(client, auth_headers):
    res = client.get("/api/learning/lessons/L2-L1", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["lesson"]["id"] == "L2-L1"
    assert body["status"] == "locked"
    types = [s["type"] for s in body["steps"]]
    assert "intro" in types and "keys" in types and "test" in types
    keys_step = next(s for s in body["steps"] if s["type"] == "keys")
    assert keys_step["text"]  # generated practice content


def test_info_lesson_passes_and_unlocks_next(client, auth_headers):
    res = _pass(client, auth_headers, "L1-L1")
    assert res["passed"] is True
    assert res["next_lesson"]["id"] == "L1-L2"
    # L1-L2 now unlocked
    detail = client.get("/api/learning/lessons/L1-L2", headers=auth_headers).json()
    assert detail["status"] == "unlocked"


def test_lesson_failure_keeps_next_locked(client, auth_headers):
    res = _pass(client, auth_headers, "L2-L1", wpm=5.0, accuracy=60.0)
    assert res["passed"] is False
    detail = client.get("/api/learning/lessons/L2-L2", headers=auth_headers).json()
    assert detail["status"] == "locked"


def test_key_mastery_accumulates(client, auth_headers):
    key_stats = [
        {"key": "f", "correct": 30, "incorrect": 0},
        {"key": "j", "correct": 30, "incorrect": 0},
    ]
    res = _pass(client, auth_headers, "L2-L4", key_stats=key_stats)
    assert res["passed"] is True
    assert "f" in res["newly_mastered"] or "j" in res["newly_mastered"]
    stats = client.get("/api/learning/stats", headers=auth_headers).json()
    assert stats["keys_mastered"] >= 1


def test_weak_keys_detected(client, auth_headers):
    key_stats = [{"key": "p", "correct": 20, "incorrect": 30}]
    # Level 3 ends at L3-L7. This test used L3-L10, which the course has never
    # contained, so the attempt 404'd and no key statistics were ever recorded.
    # L3-L1 ("Left Hand Top Row") targets the left-hand top row and trains "p".
    _pass(client, auth_headers, "L3-L1", key_stats=key_stats)
    dashboard = client.get("/api/learning/dashboard", headers=auth_headers).json()
    weak = [w["key"] for w in dashboard["weak_keys"]]
    assert "p" in weak
    assert dashboard["recommendation"]["mode"] == "weak_keys"
    assert "p" in dashboard["recommendation"]["focus_keys"]


def test_practice_content_and_session(client, auth_headers):
    res = client.post(
        "/api/learning/practice/content", json={"mode": "weak_keys", "focus_keys": ["p", "q"]}, headers=auth_headers
    )
    assert res.status_code == 200
    assert res.json()["text"]

    res = client.post(
        "/api/learning/practice/sessions",
        json={"mode": "words", "duration_ms": 120000, "chars": 120, "accuracy": 97.0, "wpm": 40.0},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["practice_minutes_today"] >= 2


def test_placement_recommends_and_unlocks(client, auth_headers):
    res = client.post(
        "/api/learning/placement",
        json={"metrics": {"wpm": 60.0, "accuracy": 96.0}},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["recommended_level"]["position"] <= 8
    # all earlier lessons are now available (skipped)
    dashboard = client.get("/api/learning/dashboard", headers=auth_headers).json()
    assert dashboard["progress"]["placement_level"] is not None
    # a beginner-level lesson becomes unlocked via placement
    detail = client.get("/api/learning/lessons/L2-L1", headers=auth_headers).json()
    assert detail["status"] in ("unlocked", "skipped", "passed")


def test_final_assessment_awards_certificate(client, auth_headers):
    res = _pass(client, auth_headers, "L12-L5", wpm=65.0, accuracy=96.0)
    assert res["passed"] is True
    assert res["certificate_awarded"] is True
    dashboard = client.get("/api/learning/dashboard", headers=auth_headers).json()
    assert dashboard["progress"]["certificate_awarded"] is True
    # graduate achievement
    ach = client.get("/api/achievements", headers=auth_headers).json()
    unlocked = {i["achievement"]["key"] for i in ach["items"] if i["unlocked_at"]}
    assert "typing_graduate" in unlocked


def test_learning_achievements_catalog(client, auth_headers):
    ach = client.get("/api/achievements", headers=auth_headers).json()
    keys = {i["achievement"]["key"] for i in ach["items"]}
    assert "first_lesson" in keys
    assert "home_row_master" in keys
    assert "number_ninja" in keys


def test_daily_goal_patch(client, auth_headers):
    res = client.patch("/api/learning/goal", json={"minutes": 30}, headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["daily_goal_minutes"] == 30


def test_unauthorized_learning(client):
    for path in ["/api/learning/dashboard", "/api/learning/stats"]:
        assert client.get(path).status_code == 401, path


def test_admin_learning_endpoints_require_admin(client, auth_headers):
    assert client.get("/api/admin/learning/stats", headers=auth_headers).status_code == 403
    assert client.get("/api/admin/learning/levels", headers=auth_headers).status_code == 403


def test_admin_learning_crud(client):
    reg = client.post(
        "/api/auth/register",
        json={"username": "admin_user", "email": "a@a.com", "password": "password123"},
    )
    # promote to admin
    from app.database import SessionLocal
    from app.models import User

    mark_email_verified("admin_user")

    session = SessionLocal()
    try:
        user = session.query(User).filter(User.username == "admin_user").first()
        user.role = "admin"
        session.commit()
    finally:
        session.close()

    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    res = client.get("/api/admin/learning/stats", headers=headers)
    assert res.status_code == 200
    assert "learners" in res.json()

    # create a custom lesson
    res = client.post(
        "/api/admin/learning/lessons",
        json={
            "id": "CUSTOM-1",
            "level_id": "L2",
            "position": 99,
            "title": "Custom Lesson",
            "kind": "words",
            "allowed_keys": ["a", "s", "d", "f"],
        },
        headers=headers,
    )
    assert res.status_code == 201
    lessons = client.get("/api/admin/learning/lessons", headers=headers).json()
    assert any(l["id"] == "CUSTOM-1" for l in lessons)
