"""
Health, root, and the one uvicorn warning that is not an application error.

The root route exists so that a request to the bare origin (a browser tab, a
probe, a stale bookmark) is answered with 200 instead of a logged 404 -- see
`GET /` in app/main.py. The log filter exists because uvicorn logs "Invalid
HTTP request received." for any client that speaks TLS or HTTP/2 at the
plain-HTTP port, which is a fact about the client, not this service.
"""

import logging

from app.main import _MalformedHttpRequestNoise


def test_health_routes(client):
    for path in ("/health", "/api/health"):
        response = client.get(path)

        assert response.status_code == 200
        assert response.json()["status"] == "ok"


def test_root_reports_the_api_is_up(client):
    response = client.get("/")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["app"]


def _record(message: str) -> logging.LogRecord:
    return logging.LogRecord(
        name="uvicorn.error",
        level=logging.WARNING,
        pathname=__file__,
        lineno=1,
        msg=message,
        args=(),
        exc_info=None,
    )


def test_drops_the_malformed_http_warning_and_nothing_else():
    noise = _MalformedHttpRequestNoise()

    assert noise.filter(_record("Invalid HTTP request received.")) is False
    assert noise.filter(_record("GET /api/health HTTP/1.1 200 OK")) is True
    # Arguments are interpolated before the match, so a "%s" message works.
    record = logging.LogRecord(
        name="uvicorn.error",
        level=logging.WARNING,
        pathname=__file__,
        lineno=1,
        msg="%s HTTP request received.",
        args=("Invalid",),
        exc_info=None,
    )
    assert noise.filter(record) is False


def test_the_filter_is_installed_on_uvicorns_logger():
    logger = logging.getLogger("uvicorn.error")

    assert any(isinstance(f, _MalformedHttpRequestNoise) for f in logger.filters)
