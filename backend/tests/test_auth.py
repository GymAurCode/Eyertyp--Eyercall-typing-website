def test_register_success(client):
    res = client.post(
        "/api/auth/register",
        json={"username": "bob", "email": "bob@example.com", "password": "password123"},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["access_token"]
    assert data["refresh_token"]
    assert data["user"]["username"] == "bob"
    assert "password" not in str(data)


def test_register_trims_username_and_email_before_validation(client):
    res = client.post(
        "/api/auth/register",
        json={
            "username": "  bob  ",
            "email": "  bob@example.com  ",
            "password": "password123",
        },
    )

    assert res.status_code == 201, res.text
    assert res.json()["user"]["username"] == "bob"
    assert res.json()["user"]["email"] == "bob@example.com"


def test_register_duplicate_username(client):
    payload = {"username": "bob", "email": "bob@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    payload2 = {"username": "bob", "email": "other@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload2).status_code == 409


def test_register_duplicate_email(client):
    payload = {"username": "bob", "email": "bob@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    payload2 = {"username": "bob2", "email": "bob@example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=payload2).status_code == 409


def test_register_weak_password(client):
    res = client.post(
        "/api/auth/register",
        json={"username": "bob", "email": "bob@example.com", "password": "short"},
    )
    assert res.status_code == 422


def test_register_invalid_username(client):
    res = client.post(
        "/api/auth/register",
        json={"username": "bad name!", "email": "bob@example.com", "password": "password123"},
    )
    assert res.status_code == 422


def test_login_with_username_and_email(client):
    client.post(
        "/api/auth/register",
        json={"username": "bob", "email": "bob@example.com", "password": "password123"},
    )
    assert client.post("/api/auth/login", json={"identifier": "bob", "password": "password123"}).status_code == 200
    assert client.post("/api/auth/login", json={"identifier": "bob@example.com", "password": "password123"}).status_code == 200


def test_login_wrong_password(client):
    client.post(
        "/api/auth/register",
        json={"username": "bob", "email": "bob@example.com", "password": "password123"},
    )
    res = client.post("/api/auth/login", json={"identifier": "bob", "password": "wrongpass1"})
    assert res.status_code == 401


def test_refresh_rotates_tokens(client, registered_user):
    old_refresh = registered_user["refresh_token"]
    res = client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
    assert res.status_code == 200
    data = res.json()
    assert data["access_token"]
    assert data["refresh_token"] != old_refresh
    # old refresh token must be revoked
    res2 = client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
    assert res2.status_code == 401


def test_logout_revokes_refresh(client, registered_user):
    res = client.post("/api/auth/logout", json={"refresh_token": registered_user["refresh_token"]},
                      headers={"Authorization": f"Bearer {registered_user['access_token']}"})
    assert res.status_code == 200
    res2 = client.post("/api/auth/refresh", json={"refresh_token": registered_user["refresh_token"]})
    assert res2.status_code == 401


def test_me_requires_auth(client):
    assert client.get("/api/users/me").status_code == 401
    assert client.get("/api/users/me", headers={"Authorization": "Bearer invalid.token.here"}).status_code == 401


def test_me_returns_user(client, registered_user):
    res = client.get("/api/users/me", headers={"Authorization": f"Bearer {registered_user['access_token']}"})
    assert res.status_code == 200
    assert res.json()["username"] == "alice"
