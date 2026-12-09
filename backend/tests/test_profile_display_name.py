from app.models import User


def test_display_name_update_changes_only_display_name(client, db, registered_user):
    headers = {"Authorization": f"Bearer {registered_user['access_token']}"}
    response = client.patch(
        "/api/users/me/display-name",
        json={"display_name": "  A typing star  "},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    assert response.json()["display_name"] == "A typing star"
    user = db.query(User).filter(User.id == registered_user["user"]["id"]).one()
    assert user.display_name == "A typing star"
    assert user.username == "alice"
    assert user.email == "alice@example.com"
    assert user.google_subject is None


def test_display_name_update_requires_authentication(client):
    response = client.patch(
        "/api/users/me/display-name",
        json={"display_name": "New name"},
    )
    assert response.status_code == 401


def test_display_name_update_requires_verified_account(client, db):
    created = client.post(
        "/api/auth/register",
        json={"username": "newuser", "email": "newuser@example.com", "password": "password123"},
    )
    response = client.patch(
        "/api/users/me/display-name",
        json={"display_name": "New name"},
        headers={"Authorization": f"Bearer {created.json()['access_token']}"},
    )
    assert response.status_code == 403
    assert db.query(User).filter(User.username == "newuser").one().display_name is None


def test_display_name_update_validates_length_and_control_characters(client, auth_headers):
    for invalid in ("", " " * 3, "x" * 51, "bad\nname"):
        response = client.patch(
            "/api/users/me/display-name",
            json={"display_name": invalid},
            headers=auth_headers,
        )
        assert response.status_code == 422
