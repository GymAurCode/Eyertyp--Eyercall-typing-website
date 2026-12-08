"""Orchestration for test session start and result completion."""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import TestResult, TestSession, User, SuspiciousResult
from app.services import anti_cheat, stats as stats_service
from app.services.achievements import evaluate_achievements
from app.services.prestige import evaluate_prestige_after_result, PrestigeTier
from app.services.ranking import participant_count
from app.services.replay import KeystrokeEvent
from app.services.textgen import generate_test_text
from app.config import get_settings

settings = get_settings()
logger = logging.getLogger("typeforge")


def start_session(
    db: Session,
    user_id: str | None,
    mode: str,
    duration_seconds: int | None,
    word_count: int | None,
    language: str,
    punctuation: bool,
    numbers: bool,
    difficulty: str = "normal",
    stop_on_error: bool = False,
) -> TestSession:
    text = generate_test_text(
        mode=mode,
        duration_seconds=duration_seconds,
        word_count=word_count,
        language=language,
        punctuation=punctuation,
        numbers=numbers,
        difficulty=difficulty,
    )
    session = TestSession(
        user_id=user_id,
        mode=mode,
        duration_seconds=duration_seconds if mode in ("time", "custom") else None,
        word_count=word_count if mode in ("words", "custom") else None,
        language=language,
        punctuation=punctuation,
        numbers=numbers,
        stop_on_error=stop_on_error,
        expected_text=text,
        text_hash=hashlib.sha256(text.encode("utf-8")).hexdigest(),
        started_at=datetime.now(timezone.utc),
        status="active",
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def complete_session(
    db: Session,
    session: TestSession,
    user: User,
    events: list[KeystrokeEvent],
    client_started_at: int | None,
    client_elapsed_ms: int | None,
) -> dict:
    metrics, status, reasons = anti_cheat.validate_completion(
        session, user.id, events, client_started_at, client_elapsed_ms, db
    )

    if status == "rejected" and not metrics:
        # Session not active / already completed.
        raise AlreadyCompletedError()

    if status == "rejected":
        # Impossible metrics: record a rejected result but exclude everywhere.
        result = _build_result(session, user.id, metrics, client_started_at, client_elapsed_ms, status, reasons)
        _persist_rejected(db, session, result, reasons)
        return _response(db, session, user, result, None, reasons)

    elapsed_ms = metrics["elapsed_ms"]

    # Determine completed_at: time mode finishes at duration; others at last keystroke.
    completed_at = datetime.now(timezone.utc)
    if session.mode == "time":
        completed_at = session.started_at.replace(tzinfo=timezone.utc) + timedelta(
            seconds=session.duration_seconds or 0
        )
        if completed_at > datetime.now(timezone.utc):
            completed_at = datetime.now(timezone.utc)

    result = _build_result(session, user.id, metrics, client_started_at, client_elapsed_ms, status, reasons)
    result.completed_at = completed_at
    result.fingerprint = anti_cheat._fingerprint(user.id, session, events, metrics)

    if status == "suspicious":
        result.rejection_reasons = "; ".join(reasons)
        db.add(result)
        db.flush()
        session.status = "completed"
        session.completed_at = completed_at
        db.add(SuspiciousResult(result_id=result.id, user_id=user.id, reasons="; ".join(reasons), details=str(metrics)))
        db.commit()
        return _response(db, session, user, result, None, reasons)

    # VALID path
    db.add(result)
    db.flush()
    session.status = "completed"
    session.completed_at = completed_at

    is_new_pb, previous_best_wpm = stats_service.update_personal_best(db, user.id, result)
    result.is_personal_best = is_new_pb
    result.is_perfect = metrics["accuracy"] >= 99.99 and metrics["incorrect_chars"] == 0

    stats_service.update_stats(db, user.id, result)

    # Competitive surfaces (leaderboard entries, ranks, prestige, achievements)
    # require a verified address. The result itself is still saved and counted
    # toward personal bests, so no progress is lost while the user verifies.
    rank = None
    newly = []
    prestige_upgrade = None
    if user.is_email_verified:
        stats_service.add_leaderboard_entry(db, result, user.username)
        rank = stats_service.compute_rank(db, result)

        # Include AI opponents in the field size shown to the player.
        from app.models import LeaderboardEntry

        total_players = participant_count(
            db,
            [
                LeaderboardEntry.mode == result.mode,
                LeaderboardEntry.duration_seconds == result.duration_seconds,
                LeaderboardEntry.word_count == result.word_count,
                LeaderboardEntry.language == result.language,
                LeaderboardEntry.punctuation == result.punctuation,
                LeaderboardEntry.numbers == result.numbers,
            ],
        )

        # Evaluate prestige tier
        prestige_upgrade = evaluate_prestige_after_result(db, user.id, result, rank, total_players)

        newly = evaluate_achievements(db, user.id, result, is_new_pb, rank)
    db.commit()

    return _response(
        db, session, user, result, rank, reasons,
        is_new_pb=is_new_pb,
        previous_best_wpm=previous_best_wpm,
        newly=newly,
        prestige_upgrade=prestige_upgrade,
    )


def _build_result(session, user_id, metrics, client_started_at, client_elapsed_ms, status, reasons):
    started_at = session.started_at
    return TestResult(
        user_id=user_id,
        session_id=session.id,
        mode=session.mode,
        duration_seconds=session.duration_seconds,
        word_count=session.word_count,
        language=session.language,
        punctuation=session.punctuation,
        numbers=session.numbers,
        text_id=session.text_id,
        raw_wpm=metrics["raw_wpm"],
        adjusted_wpm=metrics["adjusted_wpm"],
        accuracy=metrics["accuracy"],
        consistency=metrics["consistency"],
        correct_chars=metrics["correct_chars"],
        incorrect_chars=metrics["incorrect_chars"],
        extra_chars=metrics["extra_chars"],
        missed_chars=metrics["missed_chars"],
        backspaces=metrics["backspaces"],
        errors=metrics["errors"],
        total_keystrokes=metrics["total_keystrokes"],
        total_words=metrics["total_words"],
        elapsed_ms=metrics["elapsed_ms"],
        started_at=started_at,
        completed_at=datetime.now(timezone.utc),
        result_status=status,
        client_started_at=client_started_at,
        client_elapsed_ms=client_elapsed_ms,
        rejection_reasons="; ".join(reasons) if reasons else None,
    )


def _persist_rejected(db, session, result, reasons):
    result.rejection_reasons = "; ".join(reasons) if reasons else "rejected"
    db.add(result)
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    db.commit()


def find_result_for_session(db: Session, session_id: str) -> TestResult | None:
    """Return the persisted result for a session, if one exists."""
    return db.query(TestResult).filter(TestResult.session_id == session_id).first()


def result_response_for_existing(db: Session, session: TestSession, result: TestResult) -> dict:
    """Build the completion response for an already-processed session.

    Makes test completion idempotent: a duplicate submission returns the
    stored result instead of creating duplicate leaderboard entries. New
    achievements are never re-unlocked on a replay.
    """
    rank = None
    if result.result_status == "valid":
        rank = stats_service.compute_rank(db, result)
    reasons = [r for r in (result.rejection_reasons or "").split("; ") if r]

    # Reconstruct the previous best for this exact configuration as it was
    # BEFORE this result was saved, so a replay (e.g. a retried save) still
    # reports an accurate personal-best celebration.
    previous_best_wpm = None
    if result.result_status == "valid":
        from sqlalchemy import func

        previous = (
            db.query(func.max(TestResult.adjusted_wpm))
            .filter(
                TestResult.user_id == result.user_id,
                TestResult.id != result.id,
                TestResult.result_status == "valid",
                TestResult.is_synthetic.is_(False),
                TestResult.synthetic_batch_id.is_(None),
                TestResult.mode == result.mode,
                TestResult.duration_seconds == result.duration_seconds,
                TestResult.word_count == result.word_count,
                TestResult.language == result.language,
                TestResult.punctuation == result.punctuation,
                TestResult.numbers == result.numbers,
                TestResult.created_at < result.created_at,
            )
            .scalar()
        )
        if previous is not None:
            previous_best_wpm = float(previous)

    return _response(
        db, session, None, result, rank, reasons,
        is_new_pb=result.is_personal_best,
        previous_best_wpm=previous_best_wpm,
    )


def _mode_label(mode: str, duration_seconds: int | None, word_count: int | None) -> str:
    if mode == "time" and duration_seconds:
        return f"{duration_seconds} Seconds"
    if mode == "words" and word_count:
        return f"{word_count} Words"
    if mode == "quote":
        return "Quote"
    if mode == "custom":
        if duration_seconds:
            return f"Custom {duration_seconds} Seconds"
        if word_count:
            return f"Custom {word_count} Words"
        return "Custom"
    return mode.title()


def _celebration_payload(result: TestResult, previous_best_wpm: float | None) -> dict | None:
    """Build the personal-best celebration payload for a valid result.

    `previous_best_wpm` is the best WPM for the exact same configuration
    BEFORE this result was persisted (None when the user had no prior result).

    The first completed test for a configuration always establishes a
    personal best, so it reports is_new_record=True.
    """
    if result.result_status != "valid":
        return None

    is_first_result = previous_best_wpm is None
    if is_first_result:
        is_new_record = True
        is_match = False
        wpm_diff = 0.0
    else:
        is_new_record = result.adjusted_wpm > previous_best_wpm
        is_match = result.adjusted_wpm == previous_best_wpm
        wpm_diff = result.adjusted_wpm - previous_best_wpm

    if not (is_new_record or is_match):
        return None

    return {
        "is_new_record": is_new_record,
        "is_match": is_match,
        "is_first_result": is_first_result,
        "new_wpm": round(result.adjusted_wpm, 1),
        "previous_wpm": round(previous_best_wpm, 1) if not is_first_result else None,
        "wpm_diff": round(wpm_diff, 1),
        "accuracy": round(result.accuracy, 1),
        "mode_label": _mode_label(result.mode, result.duration_seconds, result.word_count),
    }


def _response(
    db,
    session,
    user,
    result,
    rank,
    reasons,
    is_new_pb=False,
    previous_best_wpm=None,
    newly=None,
    prestige_upgrade=None,
):
    from app.schemas.test import TestResultOut

    response = {
        "status": result.result_status,
        "reasons": (reasons or []),
        "result": TestResultOut.model_validate(result),
        "personal_best": {"wpm": result.adjusted_wpm, "accuracy": result.accuracy} if result.is_personal_best else None,
        "is_new_personal_best": result.is_personal_best,
        "rank": {"rank": rank} if rank is not None else None,
        "new_achievements": [
            {"key": a.key, "name": a.name, "icon": a.icon} for a in (newly or [])
        ],
    }

    # Personal best celebration data
    celebration = _celebration_payload(result, previous_best_wpm)
    if celebration is not None:
        response["personal_best_celebration"] = celebration
        logger.debug(
            "[Personal Best Check] result=%s mode=%s duration=%s words=%s "
            "previous=%s is_first=%s is_new=%s celebration_triggered=%s",
            result.id,
            result.mode,
            result.duration_seconds,
            result.word_count,
            previous_best_wpm,
            celebration["is_first_result"],
            celebration["is_new_record"],
            celebration["is_new_record"],
        )

    if prestige_upgrade is not None:
        from app.services.prestige import TIER_CONFIG, PrestigeTier
        config = TIER_CONFIG[PrestigeTier(prestige_upgrade)]
        response["prestige_upgrade"] = {
            "new_tier": prestige_upgrade,
            "name": config["name"],
            "description": config["description"],
            "color": config["color"],
            "animation": config["animation"],
        }

    return response


class AlreadyCompletedError(Exception):
    pass