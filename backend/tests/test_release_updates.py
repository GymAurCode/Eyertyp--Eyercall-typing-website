from __future__ import annotations

from datetime import datetime, timezone

from app.database import SessionLocal
from app.models import ReleaseUpdate, User
from tests.conftest import mark_email_verified


def _register(client, username: str) -> dict:
    response = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "password123",
        },
    )
    assert response.status_code == 201, response.text
    mark_email_verified(username)
    return response.json()


def _admin_headers(client) -> dict[str, str]:
    result = _register(client, "release_admin")
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.username == "release_admin").first()
        assert user is not None
        user.role = "admin"
        session.commit()
    finally:
        session.close()
    return {"Authorization": f"Bearer {result['access_token']}"}


def _release_body(title: str = "EyerType update") -> dict:
    return {
        "title": title,
        "version": "1.2.0",
        "is_featured": False,
        "release_date": None,
        "entries": [
            {
                "category": "Bug Fix",
                "description": "Fixed a saved-result issue.",
            },
            {
                "category": "Improvement",
                "description": "Improved leaderboard loading.",
            },
        ],
    }


def test_release_admin_workflow_and_per_user_read_state(client):
    admin_headers = _admin_headers(client)
    first_user = _register(client, "release_reader")
    second_user = _register(client, "release_reader_two")
    first_headers = {"Authorization": f"Bearer {first_user['access_token']}"}
    second_headers = {"Authorization": f"Bearer {second_user['access_token']}"}

    assert client.get("/api/admin/releases").status_code == 401
    assert client.get("/api/admin/releases", headers=first_headers).status_code == 403
    assert (
        client.post(
            "/api/admin/releases",
            json=_release_body(),
            headers=first_headers,
        ).status_code
        == 403
    )

    draft_response = client.post(
        "/api/admin/releases",
        json=_release_body(),
        headers=admin_headers,
    )
    assert draft_response.status_code == 201, draft_response.text
    draft = draft_response.json()
    assert draft["status"] == "draft"
    assert draft["created_by"]
    assert len(draft["entries"]) == 2
    assert client.get("/api/releases").json()["total"] == 0

    first_state = client.post(
        "/api/releases/notifications", json={"read_ids": []}, headers=first_headers
    )
    assert first_state.json() == {"unread_count": 0, "latest_unread": None}

    published_response = client.post(
        f"/api/admin/releases/{draft['id']}/publish",
        headers=admin_headers,
    )
    assert published_response.status_code == 200
    assert published_response.json()["status"] == "published"
    assert published_response.json()["published_at"]
    assert published_response.json()["release_date"]

    edited_body = _release_body("EyerType release improvements")
    edited_body["is_featured"] = True
    edited_body["entries"] = [
        {"category": "Performance", "description": "Faster leaderboard loading."}
    ]
    edited = client.patch(
        f"/api/admin/releases/{draft['id']}",
        json=edited_body,
        headers=admin_headers,
    )
    assert edited.status_code == 200
    assert edited.json()["status"] == "published"
    assert edited.json()["title"] == "EyerType release improvements"
    assert edited.json()["is_featured"] is True
    assert len(edited.json()["entries"]) == 1

    history = client.get("/api/releases?page=1&page_size=5")
    assert history.status_code == 200
    assert history.json()["total"] == 1
    assert history.json()["items"][0]["id"] == draft["id"]
    assert history.json()["items"][0]["title"] == "EyerType release improvements"

    for headers in (first_headers, second_headers):
        state = client.post(
            "/api/releases/notifications", json={"read_ids": []}, headers=headers
        ).json()
        assert state["unread_count"] == 1
        assert state["latest_unread"]["id"] == draft["id"]

    read_response = client.post(
        f"/api/releases/{draft['id']}/read", headers=first_headers
    )
    assert read_response.status_code == 200
    assert read_response.json() == {"is_read": True}
    assert client.post(
        f"/api/releases/{draft['id']}/read", headers=first_headers
    ).status_code == 200
    assert client.post(
        "/api/releases/notifications", json={"read_ids": []}, headers=first_headers
    ).json()["unread_count"] == 0
    assert client.post(
        "/api/releases/notifications", json={"read_ids": []}, headers=second_headers
    ).json()["unread_count"] == 1
    assert client.get(
        "/api/releases", headers=first_headers
    ).json()["items"][0]["is_read"] is True


def test_release_search_guest_state_unpublish_and_delete(client):
    admin_headers = _admin_headers(client)
    first = client.post(
        "/api/admin/releases",
        json=_release_body("Performance release"),
        headers=admin_headers,
    ).json()
    second = client.post(
        "/api/admin/releases",
        json=_release_body("Security release"),
        headers=admin_headers,
    ).json()

    # Ensure this second publication sorts after the first even on coarse clocks.
    first_published_at = client.post(
        f"/api/admin/releases/{first['id']}/publish", headers=admin_headers
    ).json()["published_at"]
    session = SessionLocal()
    try:
        release = session.get(ReleaseUpdate, second["id"])
        assert release is not None
        release.published_at = datetime(2030, 1, 1, tzinfo=timezone.utc)
        release.release_date = release.published_at
        release.status = "published"
        session.commit()
    finally:
        session.close()

    guest_state = client.post(
        "/api/releases/notifications", json={"read_ids": [first["id"]]}
    )
    assert guest_state.status_code == 200
    assert guest_state.json()["unread_count"] == 1
    assert guest_state.json()["latest_unread"]["id"] == second["id"]
    assert first_published_at

    searched = client.get(
        "/api/admin/releases?status=published&q=Security",
        headers=admin_headers,
    )
    assert searched.status_code == 200
    assert [item["id"] for item in searched.json()["items"]] == [second["id"]]

    unpublished = client.post(
        f"/api/admin/releases/{second['id']}/unpublish",
        headers=admin_headers,
    )
    assert unpublished.status_code == 200
    assert unpublished.json()["status"] == "draft"
    assert client.post(f"/api/releases/{second['id']}/read").status_code == 401
    assert client.get("/api/releases").json()["total"] == 1
    guest_state = client.post(
        "/api/releases/notifications", json={"read_ids": [first["id"]]}
    )
    assert guest_state.json() == {"unread_count": 0, "latest_unread": None}

    deleted = client.delete(
        f"/api/admin/releases/{second['id']}", headers=admin_headers
    )
    assert deleted.status_code == 204
    assert client.get(
        "/api/admin/releases?status=all", headers=admin_headers
    ).json()["total"] == 1


def test_release_descriptions_are_sanitized_and_inputs_are_bounded(client):
    admin_headers = _admin_headers(client)
    body = _release_body()
    body["entries"] = [
        {
            "category": "General Update",
            "description": "**Safe** <script>alert(1)</script> javascript:alert(2)",
        }
    ]
    response = client.post(
        "/api/admin/releases", json=body, headers=admin_headers
    )
    assert response.status_code == 201, response.text
    description = response.json()["entries"][0]["description"]
    assert "<script>" not in description
    assert "javascript:" not in description
    assert "**Safe**" in description

    invalid = _release_body()
    invalid["entries"][0]["category"] = "Made Up"
    assert (
        client.post(
            "/api/admin/releases", json=invalid, headers=admin_headers
        ).status_code
        == 422
    )
    assert client.post(
        "/api/admin/releases",
        json={**_release_body(), "unexpected": True},
        headers=admin_headers,
    ).status_code == 422


def test_guest_read_ids_do_not_replace_authenticated_read_state(client):
    admin_headers = _admin_headers(client)
    reader = _register(client, "release_state_reader")
    reader_headers = {"Authorization": f"Bearer {reader['access_token']}"}
    release = client.post(
        "/api/admin/releases",
        json=_release_body(),
        headers=admin_headers,
    ).json()
    client.post(
        f"/api/admin/releases/{release['id']}/publish",
        headers=admin_headers,
    )

    state = client.post(
        "/api/releases/notifications",
        json={"read_ids": [release["id"]]},
        headers=reader_headers,
    )
    assert state.json()["unread_count"] == 1
    assert state.json()["latest_unread"]["id"] == release["id"]
