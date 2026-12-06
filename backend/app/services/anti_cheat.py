"""Server-authoritative result validation and anti-cheat.

The server is the authority. WPM/accuracy are NEVER trusted from the client; the
keystroke log is replayed against the server-generated expected text.

Status outcomes:
- valid:      all checks pass, enters leaderboard/PB/stats/achievements.
- suspicious: anomaly detected; stored but does NOT affect rankings.
- rejected:   impossible or inconsistent; stored but excluded everywhere.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import TestResult, TestSession
from app.services import replay
from app.services.replay import KeystrokeEvent

settings = get_settings()

TIME_MODE_LAST_KEY_TOLERANCE_MS = 6000
MAX_ELAPSED_MS = 30 * 60 * 1000
MAX_KEYSTROKES = 20000


def validate_completion(
    session: TestSession,
    user_id: str,
    events: list[KeystrokeEvent],
    client_started_at: int | None,
    client_elapsed_ms: int | None,
    db: Session,
) -> tuple[dict, str, list[str]]:
    """Returns (metrics, status, reasons). Raises nothing; all failures are
    expressed through the result status."""
    reasons: list[str] = []

    if session.status != "active":
        return {}, "rejected", ["session is not active"]

    # --- Elapsed time (server-authoritative) ---
    elapsed_ms: int | None = None
    last_ms = max((e.ms for e in events), default=0)
    first_ms = min((e.ms for e in events), default=0)

    if session.mode == "time":
        duration_ms = (session.duration_seconds or 0) * 1000
        if duration_ms <= 0:
            return {}, "rejected", ["invalid duration"]
        elapsed_ms = duration_ms
        last_offset = last_ms - first_ms
        if abs(last_offset - duration_ms) > TIME_MODE_LAST_KEY_TOLERANCE_MS:
            reasons.append(f"time-mode last keystroke off by {abs(last_offset - duration_ms)}ms")
    else:
        if len(events) < 1:
            return {}, "rejected", ["no keystrokes submitted"]
        elapsed_ms = last_ms - first_ms
        if elapsed_ms < 0:
            return {}, "rejected", ["invalid keystroke timeline"]

    if elapsed_ms is None or elapsed_ms <= 0:
        return {}, "rejected", ["invalid elapsed time"]

    # --- Replay ---
    metrics = replay.derive_metrics(
        events,
        session.expected_text,
        elapsed_ms,
        session.duration_seconds,
        session.word_count,
        session.stop_on_error,
    )

    keystrokes = metrics["total_keystrokes"]
    if keystrokes == 0:
        return {}, "rejected", ["no characters typed"]

    # --- Impossible WPM ---
    if metrics["raw_wpm"] > settings.MAX_HUMAN_WPM * 1.3:
        return metrics, "rejected", [f"impossible raw WPM {metrics['raw_wpm']:.0f}"]
    if metrics["raw_wpm"] > settings.MAX_HUMAN_WPM:
        reasons.append(f"raw WPM {metrics['raw_wpm']:.0f} exceeds human maximum")
    if metrics["adjusted_wpm"] > settings.MAX_HUMAN_WPM:
        reasons.append(f"adjusted WPM {metrics['adjusted_wpm']:.0f} exceeds human maximum")

    # --- Impossible timing for words/quote/custom modes ---
    if session.mode != "time":
        if elapsed_ms > MAX_ELAPSED_MS:
            reasons.append(f"elapsed {elapsed_ms}ms exceeds maximum")
        # Minimum plausible time: typing every correct char at MAX_HUMAN_WPM.
        min_ms = metrics["correct_chars"] / (5 * settings.MAX_HUMAN_WPM) * 60000
        if elapsed_ms < min_ms * 0.85:
            return metrics, "rejected", [f"impossibly fast: {metrics['correct_chars']} chars in {elapsed_ms}ms"]

    # --- Consistency checks ---
    if metrics["incorrect_chars"] + metrics["extra_chars"] + metrics["correct_chars"] != keystrokes:
        return {}, "rejected", ["keystroke accounting mismatch"]
    if not (0 <= metrics["accuracy"] <= 100):
        return {}, "rejected", ["invalid accuracy"]
    if metrics["adjusted_wpm"] < 0:
        return {}, "rejected", ["negative WPM"]

    # --- Abnormally high accuracy at extreme speed is a red flag only when combined with impossible time ---
    if session.mode == "time" and metrics["accuracy"] == 100.0 and metrics["raw_wpm"] > 150:
        reasons.append("perfect accuracy at very high speed")

    # --- Duplicate / repeated identical submission detection ---
    # The fingerprint is derived from the exact keystroke log + user + config.
    # Two identical logs (bots replaying a script) collide; a real human's
    # timings make identical logs effectively impossible.
    fingerprint = _fingerprint(user_id, session, events, metrics)

    cutoff = datetime.now(timezone.utc) - timedelta(
        minutes=settings.DUPLICATE_RESULT_FINGERPRINT_WINDOW_MINUTES
    )
    repeated = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user_id,
            TestResult.fingerprint == fingerprint,
            TestResult.is_synthetic.is_(False),
            TestResult.synthetic_batch_id.is_(None),
            TestResult.created_at >= cutoff,
        )
        .count()
    )
    if repeated >= 1:
        reasons.append("duplicate or repeated identical result")

    status = "suspicious" if reasons else "valid"
    return metrics, status, reasons


def _fingerprint(
    user_id: str,
    session: TestSession,
    events: list[KeystrokeEvent],
    metrics: dict,
) -> str:
    log = "".join(f"{e.kind}:{e.key}:{e.ms};" for e in events)
    raw = "|".join(
        [
            user_id,
            session.mode,
            str(session.duration_seconds),
            str(session.word_count),
            str(session.punctuation),
            str(session.numbers),
            str(metrics["elapsed_ms"]),
            log,
        ]
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()