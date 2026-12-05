"""Deterministic keystroke replay engine.

Replays a keystroke log against the expected text to derive authoritative typing
metrics on the server. The frontend implements the identical algorithm so live
stats match final stats.

Replay model
------------
- A printable keypress is compared against the character under the cursor.
  Correct: advances the cursor. Wrong: an "error" is recorded at that position
  and the cursor stays; repeated wrong presses at the same position do not add
  new errors. Typing the correct character later advances past the error.
- Backspace removes the error (if the cursor is on one) or moves the cursor back.
- Keypresses past the end of the text are counted as extra characters.

Metrics
-------
- correct/incorrect/extra chars, backspaces, distinct errors.
- raw_wpm      = (correct + incorrect + extra) / 5 / minutes
- adjusted_wpm = raw_wpm - ((incorrect + extra) / 5 / minutes)
               = correct_chars / 5 / minutes   (net WPM)
- accuracy     = correct / (correct + incorrect) * 100
- consistency  = 100 * (1 - stddev(chunk_wpm) / mean(chunk_wpm)) over 5s chunks
"""

from __future__ import annotations

from statistics import fmean, stdev


class KeystrokeEvent:
    __slots__ = ("key", "kind", "ms")

    def __init__(self, key: str, kind: str, ms: int) -> None:
        self.key = key
        self.kind = kind  # "c" printable | "b" backspace
        self.ms = ms


def _norm_key(key: str) -> str:
    """Normalize a printable key to a single character the server can compare."""
    if len(key) == 1:
        return key
    # Multi-char or named key (e.g. "Enter", "Space", "Tab") collapsed to 1 char.
    return key[:1]


def replay(events: list[KeystrokeEvent], expected: str, stop_on_error: bool = False) -> dict:
    """Replay a keystroke log against expected text.

    stop_on_error=True  -> strict: errors block the cursor until fixed.
    stop_on_error=False -> permissive: cursor always advances, every wrong
                           keypress is an error (Monkeytype-style).
    """
    pos = 0
    correct = 0
    incorrect = 0
    extra = 0
    backspaces = 0
    errors = 0
    wrong_here: set[int] = set()
    typed = 0
    total_len = len(expected)
    last_ms = 0

    for ev in events:
        last_ms = max(last_ms, ev.ms)
        if ev.kind == "b":
            if stop_on_error and pos < total_len and pos in wrong_here:
                wrong_here.discard(pos)
                incorrect -= 1
                backspaces += 1
            elif pos > 0:
                pos -= 1
                backspaces += 1
            continue

        char = _norm_key(ev.key)
        typed += 1
        if pos >= total_len:
            extra += 1
            continue
        if char == expected[pos]:
            correct += 1
            pos += 1
        elif stop_on_error:
            if pos not in wrong_here:
                wrong_here.add(pos)
                errors += 1
                incorrect += 1
        else:
            errors += 1
            incorrect += 1
            pos += 1

    return {
        "pos": pos,
        "correct": correct,
        "incorrect": incorrect,
        "extra": extra,
        "backspaces": backspaces,
        "errors": errors,
        "typed": typed,
        "last_ms": last_ms,
        "wrong_here": wrong_here,
    }


def compute_consistency(
    events: list[KeystrokeEvent], expected: str, elapsed_ms: int, stop_on_error: bool = False
) -> float:
    """WPM consistency across 5-second chunks (0-100)."""
    if elapsed_ms <= 0:
        return 100.0
    chunk_ms = 5000
    chunks: dict[int, int] = {}
    cursor_pos = 0
    wrong_here: set[int] = set()
    total_len = len(expected)

    for ev in events:
        bucket = int(ev.ms // chunk_ms)
        if ev.kind == "b":
            if stop_on_error and cursor_pos in wrong_here:
                wrong_here.discard(cursor_pos)
            elif cursor_pos > 0:
                cursor_pos -= 1
            continue
        char = _norm_key(ev.key)
        if cursor_pos >= total_len:
            chunks[bucket] = chunks.get(bucket, 0) + 1
            continue
        if char == expected[cursor_pos]:
            chunks[bucket] = chunks.get(bucket, 0) + 1
            cursor_pos += 1
        elif stop_on_error:
            if cursor_pos not in wrong_here:
                wrong_here.add(cursor_pos)
                chunks[bucket] = chunks.get(bucket, 0) + 1
        else:
            chunks[bucket] = chunks.get(bucket, 0) + 1
            cursor_pos += 1

    speeds = [c / 5 / (chunk_ms / 60000) for c in chunks.values() if c > 0]
    if len(speeds) < 2:
        return 100.0
    mean = fmean(speeds)
    if mean <= 0:
        return 100.0
    sd = stdev(speeds)
    return max(0.0, min(100.0, (1 - sd / mean) * 100))


def derive_metrics(
    events: list[KeystrokeEvent],
    expected: str,
    elapsed_ms: int,
    duration_seconds: int | None,
    word_count: int | None,
    stop_on_error: bool = False,
) -> dict:
    state = replay(events, expected, stop_on_error)
    minutes = max(elapsed_ms, 1) / 60000.0

    raw_wpm = (state["correct"] + state["incorrect"] + state["extra"]) / 5 / minutes
    adjusted_wpm = state["correct"] / 5 / minutes

    denom = state["correct"] + state["incorrect"]
    accuracy = (state["correct"] / denom * 100.0) if denom > 0 else 0.0

    consistency = compute_consistency(events, expected, elapsed_ms, stop_on_error)

    missed = max(0, len(expected) - state["pos"])
    total_keystrokes = state["typed"]

    completed_words = 0
    seen = 0
    for i in range(0, state["pos"]):
        if expected[i] == " ":
            seen += 1
            completed_words = seen
        elif seen > 0 and completed_words == 0:
            pass
    if completed_words == 0 and state["pos"] > 0:
        completed_words = 1
    if state["pos"] >= len(expected):
        completed_words = len(expected.split())

    return {
        "raw_wpm": round(raw_wpm, 2),
        "adjusted_wpm": round(adjusted_wpm, 2),
        "accuracy": round(accuracy, 2),
        "consistency": round(consistency, 2),
        "correct_chars": state["correct"],
        "incorrect_chars": state["incorrect"],
        "extra_chars": state["extra"],
        "missed_chars": missed,
        "backspaces": state["backspaces"],
        "errors": state["errors"],
        "total_keystrokes": total_keystrokes,
        "total_words": completed_words or (word_count or 1),
        "elapsed_ms": elapsed_ms,
        "expected_length": len(expected),
    }
