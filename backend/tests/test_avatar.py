"""Profile picture upload, replacement, removal and delivery."""

from __future__ import annotations

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
GIF = b"GIF89a" + b"\x00" * 32
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 16


def _upload(client, headers, data: bytes, name: str = "avatar.png", mime: str = "image/png"):
    return client.post(
        "/api/users/me/avatar",
        files={"file": (name, data, mime)},
        headers=headers,
    )


def test_upload_serves_the_image_and_updates_the_profile(client, auth_headers, registered_user):
    res = _upload(client, auth_headers, PNG)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["avatar_url"] == "/api/users/alice/avatar?v=1"

    served = client.get(body["avatar_url"])
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/png"
    assert served.content == PNG
    assert "immutable" in served.headers["cache-control"]

    me = client.get("/api/users/me", headers=auth_headers)
    assert me.json()["avatar_url"] == body["avatar_url"]
    profile = client.get("/api/users/alice")
    assert profile.json()["user"]["avatar_url"] == body["avatar_url"]


def test_upload_detects_the_real_format_and_versions_the_url(client, auth_headers):
    first = _upload(client, auth_headers, PNG).json()["avatar_url"]
    second = _upload(client, auth_headers, JPEG, "photo", "application/octet-stream")
    assert second.status_code == 200, second.text
    assert second.json()["avatar_url"] == "/api/users/alice/avatar?v=2"

    served = client.get(second.json()["avatar_url"])
    assert served.headers["content-type"] == "image/jpeg"
    assert served.content == JPEG

    # The old URL still resolves (cache-busting, not deletion).
    assert client.get(first).status_code == 200


def test_webp_and_gif_are_accepted(client, auth_headers):
    assert _upload(client, auth_headers, GIF).status_code == 200
    assert _upload(client, auth_headers, WEBP).status_code == 200


def test_non_images_and_empty_files_are_rejected(client, auth_headers):
    script = _upload(client, auth_headers, b"<svg onload=alert(1)>", "x.svg", "image/svg+xml")
    assert script.status_code == 415
    assert script.json()["detail"] == "Upload a PNG, JPEG, WebP or GIF image."

    empty = _upload(client, auth_headers, b"")
    assert empty.status_code == 400

    assert client.get("/api/users/me/avatar", headers=auth_headers).status_code == 404


def test_oversized_images_are_rejected(client, auth_headers):
    big = PNG + b"\x00" * (1024 * 1024)
    res = _upload(client, auth_headers, big)
    assert res.status_code == 413
    assert client.get("/api/users/me/avatar", headers=auth_headers).status_code == 404


def test_avatar_endpoints_require_authentication(client):
    assert _upload(client, {}, PNG).status_code == 401
    assert client.delete("/api/users/me/avatar").status_code == 401
    assert client.get("/api/users/alice/avatar").status_code == 404


def test_removing_the_avatar_clears_the_profile(client, auth_headers):
    assert _upload(client, auth_headers, PNG).status_code == 200

    removed = client.delete("/api/users/me/avatar", headers=auth_headers)
    assert removed.status_code == 200
    assert removed.json()["avatar_url"] is None
    assert client.get("/api/users/alice/avatar").status_code == 404

    profile = client.get("/api/users/alice").json()
    assert profile["user"]["avatar_url"] is None
