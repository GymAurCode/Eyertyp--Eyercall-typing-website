"""Anti-cheat and result submission integration tests."""

from tests.conftest import mark_email_verified, perfect_run, start_test


def _complete(client, session_id, keystrokes, headers, **extra):
    body = {"keystrokes": keystrokes}
    body.update(extra)
    return client.post(f"/api/tests/{session_id}/complete", json=body, headers=headers)


def _max_ms(session):
    return session.get("duration_seconds") * 1000 if session.get("duration_seconds") else None


def test_impossible_wpm_rejected(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    text = session["text"]
    # Type the full ~400 char text in 1.5s -> thousands of WPM
    events = []
    ts = 0
    for ch in text:
        ts += 15
        events.append({"k": ch, "t": "c", "ms": ts})
    res = _complete(client, session["session_id"], events, auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] in ("rejected", "suspicious")
    if body["status"] == "rejected":
        assert any("WPM" in r for r in body["reasons"])


def test_valid_run_is_valid(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=100, max_ms=_max_ms(session))
    res = _complete(client, session["session_id"], events, auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "valid"
    assert body["result"]["adjusted_wpm"] > 90
    assert body["result"]["adjusted_wpm"] < 110
    assert body["is_new_personal_best"] is True
    assert body["result"]["is_perfect"] is True


def test_duplicate_submission_is_idempotent(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=100, max_ms=_max_ms(session))
    first = _complete(client, session["session_id"], events, auth_headers)
    assert first.status_code == 200
    res2 = _complete(client, session["session_id"], events, auth_headers)
    # A duplicate submission must not be a 500 and must not create a duplicate
    # leaderboard entry; it returns the already-stored result.
    assert res2.status_code == 200
    body2 = res2.json()
    assert body2["result"]["id"] == first.json()["result"]["id"]
    assert body2["new_achievements"] == []
    # The duplicate must not have created an extra stored result.
    history = client.get("/api/tests/history?page=1&page_size=20", headers=auth_headers).json()
    assert history["total"] == 1


def test_anonymous_completion_returns_401(client):
    session = start_test(client, None, mode="words", word_count=10)
    events = perfect_run(session["text"], wpm=80)
    res = _complete(client, session["session_id"], events, None)
    assert res.status_code == 401
    assert "log in" in res.json()["detail"].lower()


def test_invalid_session_404(client, auth_headers):
    res = _complete(client, "does-not-exist", [{"k": "a", "t": "c", "ms": 100}], auth_headers)
    assert res.status_code == 404


def test_cannot_complete_someone_elses_session(client, registered_user, auth_headers):
    other = client.post(
        "/api/auth/register",
        json={"username": "mallory", "email": "m@example.com", "password": "password123"},
    )
    mark_email_verified("mallory")
    other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
    session = start_test(client, other_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=100, max_ms=_max_ms(session))
    res = _complete(client, session["session_id"], events, auth_headers)
    assert res.status_code == 403


def test_words_mode_completes(client, auth_headers):
    session = start_test(client, auth_headers, mode="words", word_count=10)
    events = perfect_run(session["text"], wpm=80, max_ms=_max_ms(session))
    res = _complete(client, session["session_id"], events, auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "valid"
    assert body["result"]["word_count"] == 10


def test_words_mode_too_fast_rejected(client, auth_headers):
    session = start_test(client, auth_headers, mode="words", word_count=10)
    # 50 chars in 50ms -> absurd
    events = []
    ts = 0
    for ch in session["text"]:
        ts += 1
        events.append({"k": ch, "t": "c", "ms": ts})
    res = _complete(client, session["session_id"], events, auth_headers)
    assert res.status_code == 200
    assert res.json()["status"] in ("rejected", "suspicious")


def test_history_pagination(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=100, max_ms=_max_ms(session))
    assert _complete(client, session["session_id"], events, auth_headers).status_code == 200

    res = client.get("/api/tests/history?page=1&page_size=5", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 1
    assert len(body["items"]) == 1
    assert body["items"][0]["mode"] == "time"


def test_history_requires_auth(client):
    assert client.get("/api/tests/history").status_code == 401


def test_result_detail(client, auth_headers):
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=100, max_ms=_max_ms(session))
    res = _complete(client, session["session_id"], events, auth_headers)
    result_id = res.json()["result"]["id"]
    detail = client.get(f"/api/tests/{result_id}", headers=auth_headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == result_id


# --- Personal Best celebration detection ---


def _jitter(events, offset=1):
    """Shift every keystroke timestamp so the keystroke log fingerprint differs
    while preserving the exact character count (used for same-WPM tests)."""
    return [{"k": e["k"], "t": e["t"], "ms": e["ms"] + offset} for e in events]


def test_first_time_mode_result_celebrates(client, auth_headers):
    """First-ever 15s test must establish a PB and report a celebration."""
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=90, max_ms=_max_ms(session))
    body = _complete(client, session["session_id"], events, auth_headers).json()
    assert body["status"] == "valid"
    assert body["is_new_personal_best"] is True
    pb = body["personal_best_celebration"]
    assert pb is not None
    assert pb["is_new_record"] is True
    assert pb["is_first_result"] is True
    assert pb["is_match"] is False
    assert pb["previous_wpm"] is None
    assert pb["wpm_diff"] == 0.0
    assert pb["mode_label"] == "15 Seconds"


def test_first_thirty_second_result_celebrates(client, auth_headers):
    """First-ever 30s test must establish a PB and report a celebration."""
    session = start_test(client, auth_headers, mode="time", duration_seconds=30)
    events = perfect_run(session["text"], wpm=90, max_ms=_max_ms(session))
    body = _complete(client, session["session_id"], events, auth_headers).json()
    assert body["status"] == "valid"
    assert body["is_new_personal_best"] is True
    pb = body["personal_best_celebration"]
    assert pb["is_new_record"] is True
    assert pb["is_first_result"] is True
    assert pb["mode_label"] == "30 Seconds"


def test_first_words_mode_result_celebrates(client, auth_headers):
    """First-ever 10-word test must establish a PB and report a celebration."""
    session = start_test(client, auth_headers, mode="words", word_count=10)
    events = perfect_run(session["text"], wpm=80)
    body = _complete(client, session["session_id"], events, auth_headers).json()
    assert body["status"] == "valid"
    assert body["is_new_personal_best"] is True
    pb = body["personal_best_celebration"]
    assert pb["is_new_record"] is True
    assert pb["is_first_result"] is True
    assert pb["mode_label"] == "10 Words"


def test_beating_personal_best_celebrates(client, auth_headers):
    """A result that beats the existing PB for the same config celebrates."""
    s1 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    b1 = _complete(
        client, s1["session_id"], perfect_run(s1["text"], wpm=70, max_ms=_max_ms(s1)), auth_headers
    ).json()
    assert b1["status"] == "valid"
    assert b1["personal_best_celebration"]["is_first_result"] is True
    previous_wpm = b1["result"]["adjusted_wpm"]

    s2 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    b2 = _complete(
        client, s2["session_id"], perfect_run(s2["text"], wpm=90, max_ms=_max_ms(s2)), auth_headers
    ).json()
    assert b2["status"] == "valid"
    assert b2["is_new_personal_best"] is True
    pb = b2["personal_best_celebration"]
    assert pb is not None
    assert pb["is_new_record"] is True
    assert pb["is_first_result"] is False
    assert pb["is_match"] is False
    assert pb["previous_wpm"] == round(previous_wpm, 1)
    assert pb["wpm_diff"] > 0
    assert pb["mode_label"] == "15 Seconds"


def test_matching_personal_best_does_not_celebrate(client, auth_headers):
    """Equal score (tie) is NOT a new record; no celebration animation fires."""
    s1 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    b1 = _complete(
        client, s1["session_id"], perfect_run(s1["text"], wpm=90, max_ms=_max_ms(s1)), auth_headers
    ).json()
    assert b1["personal_best_celebration"]["is_new_record"] is True
    first_wpm = b1["result"]["adjusted_wpm"]

    s2 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = _jitter(perfect_run(s2["text"], wpm=90, max_ms=_max_ms(s2)))
    b2 = _complete(client, s2["session_id"], events, auth_headers).json()
    assert b2["status"] == "valid"
    assert b2["result"]["adjusted_wpm"] == first_wpm
    assert b2["is_new_personal_best"] is False
    pb = b2["personal_best_celebration"]
    assert pb is not None
    assert pb["is_new_record"] is False
    assert pb["is_first_result"] is False
    assert pb["is_match"] is True


def test_lower_score_does_not_celebrate(client, auth_headers):
    """A score below the existing PB emits no celebration at all."""
    s1 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    b1 = _complete(
        client, s1["session_id"], perfect_run(s1["text"], wpm=90, max_ms=_max_ms(s1)), auth_headers
    ).json()
    assert b1["personal_best_celebration"]["is_new_record"] is True

    s2 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = _jitter(perfect_run(s2["text"], wpm=70, max_ms=_max_ms(s2)))
    b2 = _complete(client, s2["session_id"], events, auth_headers).json()
    assert b2["status"] == "valid"
    assert b2["is_new_personal_best"] is False
    assert b2["personal_best_celebration"] is None


def test_different_configs_have_independent_personal_bests(client, auth_headers):
    """A 30s result must not influence the first 15s result (and vice-versa)."""
    s1 = start_test(client, auth_headers, mode="time", duration_seconds=30)
    b1 = _complete(
        client, s1["session_id"], perfect_run(s1["text"], wpm=90, max_ms=_max_ms(s1)), auth_headers
    ).json()
    assert b1["personal_best_celebration"]["mode_label"] == "30 Seconds"
    assert b1["personal_best_celebration"]["is_first_result"] is True

    s2 = start_test(client, auth_headers, mode="time", duration_seconds=15)
    b2 = _complete(
        client, s2["session_id"], perfect_run(s2["text"], wpm=50, max_ms=_max_ms(s2)), auth_headers
    ).json()
    assert b2["status"] == "valid"
    pb = b2["personal_best_celebration"]
    assert pb["is_first_result"] is True
    assert pb["is_new_record"] is True
    assert pb["mode_label"] == "15 Seconds"


def test_custom_mode_configs_are_independent(client, auth_headers):
    """Custom 60s and Custom 90s are separate configurations; each first test celebrates."""
    s1 = start_test(client, auth_headers, mode="custom", duration_seconds=60, word_count=100)
    b1 = _complete(
        client, s1["session_id"], perfect_run(s1["text"], wpm=80, max_ms=_max_ms(s1)), auth_headers
    ).json()
    assert b1["status"] == "valid"
    assert b1["personal_best_celebration"]["mode_label"] == "Custom 60 Seconds"
    assert b1["personal_best_celebration"]["is_first_result"] is True

    s2 = start_test(client, auth_headers, mode="custom", duration_seconds=90, word_count=100)
    b2 = _complete(
        client, s2["session_id"], perfect_run(s2["text"], wpm=80, max_ms=_max_ms(s2)), auth_headers
    ).json()
    assert b2["status"] == "valid"
    assert b2["personal_best_celebration"]["mode_label"] == "Custom 90 Seconds"
    assert b2["personal_best_celebration"]["is_first_result"] is True


def test_duplicate_submission_celebration_is_consistent(client, auth_headers):
    """A replayed submission returns the stored result with consistent celebration data.

    The frontend dedups celebrations by result ID, so the same test never fires
    the animation more than once.
    """
    session = start_test(client, auth_headers, mode="time", duration_seconds=15)
    events = perfect_run(session["text"], wpm=90, max_ms=_max_ms(session))
    first = _complete(client, session["session_id"], events, auth_headers)
    body1 = first.json()
    assert body1["status"] == "valid"
    assert body1["personal_best_celebration"]["is_new_record"] is True
    assert body1["personal_best_celebration"]["is_first_result"] is True

    replay = _complete(client, session["session_id"], events, auth_headers).json()
    assert replay["result"]["id"] == body1["result"]["id"]
    assert replay["is_new_personal_best"] is True
    assert replay["personal_best_celebration"]["is_new_record"] is True
    assert replay["personal_best_celebration"]["is_first_result"] is True
