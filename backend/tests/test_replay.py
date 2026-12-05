"""Unit tests for the deterministic replay engine and scoring model."""

from app.services.replay import KeystrokeEvent, derive_metrics, replay


def ev(key, kind="c", ms=0):
    return KeystrokeEvent(key, kind, ms)


def _metrics(events, expected, elapsed, duration=None, wc=None, stop=False):
    return derive_metrics(events, expected, elapsed, duration, wc, stop_on_error=stop)


def test_perfect_run_metrics():
    expected = "the quick brown fox"
    events = [ev(c) for c in expected]
    m = _metrics(events, expected, elapsed=10000, duration=0)
    assert m["correct_chars"] == len(expected)
    assert m["incorrect_chars"] == 0
    assert m["accuracy"] == 100.0
    assert m["errors"] == 0


def test_zero_characters_no_division_error():
    m = _metrics([], "", elapsed=0)
    assert m["correct_chars"] == 0
    assert m["accuracy"] == 0.0
    assert m["raw_wpm"] == 0.0
    assert m["adjusted_wpm"] == 0.0


def test_one_character():
    m = _metrics([ev("a")], "a", elapsed=120)
    assert m["correct_chars"] == 1
    assert m["accuracy"] == 100.0
    # 1 char / 5 / 0.002 minutes = 100 wpm
    assert round(m["raw_wpm"], 1) == 100.0


def test_100_percent_accuracy_matches_raw():
    expected = "the quick brown fox jumps over the lazy dog"
    events = [ev(c) for c in expected]
    m = _metrics(events, expected, elapsed=60000)
    assert m["accuracy"] == 100.0
    assert abs(m["raw_wpm"] - m["adjusted_wpm"]) < 0.01


def test_zero_percent_accuracy():
    expected = "aaa"
    events = [ev("z"), ev("z"), ev("z")]
    m = _metrics(events, expected, elapsed=1000, stop=True)
    assert m["correct_chars"] == 0
    assert m["accuracy"] == 0.0
    # repeated wrong presses at the same position count as one distinct error
    assert m["errors"] == 1
    assert m["incorrect_chars"] == 1


def test_multiple_errors_distinct_positions():
    expected = "abc"
    # wrong, correct (advance), wrong, correct (advance), wrong
    events = [ev("x"), ev("a"), ev("y"), ev("b"), ev("z")]
    m = _metrics(events, expected, elapsed=1000, stop=True)
    assert m["errors"] == 3
    assert m["incorrect_chars"] == 3
    assert m["correct_chars"] == 2


def test_backspace_removes_error():
    expected = "ab"
    # type wrong 'x', then backspace, then correct 'a'
    events = [ev("x"), ev("", "b"), ev("a")]
    m = _metrics(events, expected, elapsed=500, stop=True)
    assert m["incorrect_chars"] == 0
    assert m["backspaces"] == 1
    assert m["correct_chars"] == 1


def test_fix_error_by_typing_correct():
    expected = "ab"
    # wrong 'x', then correct 'a' fixes and advances
    events = [ev("x"), ev("a")]
    m = _metrics(events, expected, elapsed=300, stop=True)
    assert m["correct_chars"] == 1
    assert m["incorrect_chars"] == 1
    assert m["errors"] == 1


def test_permissive_mode_advances_through_errors():
    expected = "abc"
    # every wrong keypress counts and the cursor keeps moving
    events = [ev("x"), ev("y"), ev("z")]
    m = _metrics(events, expected, elapsed=1000, stop=False)
    assert m["errors"] == 3
    assert m["incorrect_chars"] == 3
    assert m["correct_chars"] == 0
    assert replay(events, expected, stop_on_error=False)["pos"] == 3


def test_permissive_backspace_moves_back():
    expected = "ab"
    events = [ev("x"), ev("", "b"), ev("a")]
    m = _metrics(events, expected, elapsed=500, stop=False)
    assert m["backspaces"] == 1
    assert m["incorrect_chars"] == 1
    assert m["correct_chars"] == 1


def test_extra_chars_past_end():
    expected = "ab"
    events = [ev("a"), ev("b"), ev("c"), ev("d")]
    m = _metrics(events, expected, elapsed=500)
    assert m["extra_chars"] == 2
    assert m["correct_chars"] == 2


def test_elapsed_affects_wpm():
    expected = "the quick brown fox jumps over the lazy dog"
    events = [ev(c) for c in expected]
    fast = _metrics(events, expected, elapsed=30000)
    slow = _metrics(events, expected, elapsed=60000)
    assert fast["raw_wpm"] > slow["raw_wpm"]
    assert abs(fast["raw_wpm"] - 2 * slow["raw_wpm"]) < 1


def test_consistency_perfect_run():
    expected = "the quick brown fox jumps over the lazy dog"
    events = []
    for i, c in enumerate(expected):
        events.append(ev(c, ms=i * 100))
    m = _metrics(events, expected, elapsed=5000)
    assert m["consistency"] == 100.0


def test_word_completion_tracking():
    expected = "one two three"
    events = [ev(c) for c in expected]
    m = _metrics(events, expected, elapsed=5000, wc=3)
    assert m["total_words"] == 3


def test_replay_equals_expected():
    expected = "hello world"
    events = [ev(c) for c in expected]
    state = replay(events, expected)
    assert state["pos"] == len(expected)
