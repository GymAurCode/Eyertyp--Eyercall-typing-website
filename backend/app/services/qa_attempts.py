"""Staging/test-only synthetic attempts for the 1-minute leaderboard.

This module exists to exercise leaderboard storage and ranking against a real
existing account. It never creates accounts, never runs in production, and
marks every record it writes with ``is_synthetic`` and a batch id so cleanup
is exact. It deliberately does not award personal bests, achievements,
prestige, or titles.
"""

from __future__ import annotations

import hashlib
import os
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import LeaderboardEntry, PersonalBest, TestResult, TestSession, User
from app.services.ranking import best_entry_subquery, participant_count, rank_for_entry
from app.services.textgen import generate_word_text, words_needed_for_duration

QA_MIN_ATTEMPTS = 25
QA_MAX_ATTEMPTS = 30
QA_DURATION_SECONDS = 60
QA_BATCH_PREFIX = "qa-1min-"


class SyntheticQARefused(RuntimeError):
    """Raised before any write when the environment is not staging/test."""


def _assert_allowed() -> None:
    environment = (
        os.environ.get("ENVIRONMENT")
        or get_settings().ENVIRONMENT
    ).strip().lower()
    if environment not in {"staging", "test"}:
        raise SyntheticQARefused(
            f"Synthetic QA attempts are disabled in environment={environment!r}; "
            "use staging or test."
        )


def _now(value: datetime | None = None) -> datetime:
    value = value or datetime.now(timezone.utc)
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _batch_for(username: str) -> str:
    return (QA_BATCH_PREFIX + username.strip().lower())[:64]


def _target_user(db: Session, username: str) -> User:
    rows = (
        db.query(User)
        .filter(func.lower(User.username) == username.strip().lower())
        .all()
    )
    if not rows:
        raise LookupError(f"Existing user {username!r} was not found; this tool never creates users.")
    if len(rows) > 1:
        raise LookupError(f"Username {username!r} is ambiguous ({len(rows)} rows); refusing to write.")
    return rows[0]


def _stats_for(rng: random.Random) -> tuple[int, int, float, float, float]:
    # Target 102 WPM / 98% with believable spread, clamped to avoid outliers.
    wpm = max(91.0, min(113.0, rng.gauss(102.0, 4.0)))
    accuracy = max(96.5, min(99.2, rng.gauss(98.0, 0.55)))
    correct = max(1, int(round(wpm * 5)))
    incorrect = max(1, int(round(correct * (100.0 - accuracy) / accuracy)))
    actual_accuracy = correct / (correct + incorrect) * 100.0
    raw_wpm = (correct + incorrect) / 5.0
    return correct, incorrect, raw_wpm, correct / 5.0, actual_accuracy


def _summary(db: Session, user: User, batch_id: str, attempts: int, already_existed: bool) -> dict:
    rows = (
        db.query(TestResult)
        .filter(TestResult.user_id == user.id, TestResult.synthetic_batch_id == batch_id)
        .order_by(TestResult.completed_at.asc())
        .all()
    )
    if not rows:
        return {"batch_id": batch_id, "attempts": 0, "already_existed": already_existed}

    filters = [
        LeaderboardEntry.mode == "time",
        LeaderboardEntry.duration_seconds == QA_DURATION_SECONDS,
        LeaderboardEntry.word_count.is_(None),
        LeaderboardEntry.language == "en",
        LeaderboardEntry.punctuation.is_(False),
        LeaderboardEntry.numbers.is_(False),
    ]
    best = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.user_id == user.id, *filters)
        .order_by(
            LeaderboardEntry.adjusted_wpm.desc(),
            LeaderboardEntry.result_date.asc(),
            LeaderboardEntry.id.asc(),
        )
        .first()
    )
    rank = rank_for_entry(db, best_entry_subquery(db, filters), best) if best else None
    total = participant_count(db, filters)
    wpms = [row.adjusted_wpm for row in rows]
    accuracies = [row.accuracy for row in rows]

    return {
        "batch_id": batch_id,
        "attempts": len(rows),
        "already_existed": already_existed,
        "username": user.username,
        "duration_seconds": QA_DURATION_SECONDS,
        "wpm_avg": round(sum(wpms) / len(wpms), 2),
        "wpm_min": round(min(wpms), 2),
        "wpm_max": round(max(wpms), 2),
        "accuracy_avg": round(sum(accuracies) / len(accuracies), 2),
        "accuracy_min": round(min(accuracies), 2),
        "accuracy_max": round(max(accuracies), 2),
        "leaderboard_rank": rank,
        "total_players": total,
        "leaderboard_wpm": round(best.adjusted_wpm, 1) if best else None,
        "leaderboard_accuracy": round(best.accuracy, 1) if best else None,
    }


def seed_qa_attempts(
    db: Session,
    username: str = "1umermughal",
    count: int = 28,
    batch_id: str | None = None,
    now: datetime | None = None,
    seed: int = 20260218,
) -> dict:
    """Create marked 60-second attempts for one existing user, idempotently."""
    _assert_allowed()
    if not isinstance(count, int) or not (QA_MIN_ATTEMPTS <= count <= QA_MAX_ATTEMPTS):
        raise ValueError(f"count must be between {QA_MIN_ATTEMPTS} and {QA_MAX_ATTEMPTS}")
    now = _now(now)
    user = _target_user(db, username)
    batch_id = (batch_id or _batch_for(user.username)).strip()[:64]
    if not batch_id:
        raise ValueError("batch_id must not be empty")

    existing = (
        db.query(func.count(TestResult.id))
        .filter(
            TestResult.synthetic_batch_id == batch_id,
            TestResult.user_id == user.id,
        )
        .scalar()
        or 0
    )
    if existing:
        return _summary(db, user, batch_id, existing, already_existed=True)

    # A batch id must never belong to a different account.
    foreign_batch = (
        db.query(func.count(TestResult.id))
        .filter(
            TestResult.synthetic_batch_id == batch_id,
            TestResult.user_id != user.id,
        )
        .scalar()
        or 0
    )
    if foreign_batch:
        raise ValueError(f"Batch {batch_id!r} belongs to another account; choose a different --batch-id.")

    # Refuse a second batch for the same user/config unless it is the same
    # idempotent batch id. This prevents accidental stacking of QA attempts.
    other_batches = (
        db.query(func.count(TestResult.id))
        .filter(
            TestResult.user_id == user.id,
            TestResult.is_synthetic.is_(True),
            TestResult.synthetic_batch_id.isnot(None),
            TestResult.synthetic_batch_id != batch_id,
            TestResult.mode == "time",
            TestResult.duration_seconds == QA_DURATION_SECONDS,
        )
        .scalar()
        or 0
    )
    if other_batches:
        raise ValueError("This account already has synthetic 1-minute attempts; run cleanup first.")

    rng = random.Random(seed)
    words_per_attempt = words_needed_for_duration(QA_DURATION_SECONDS)

    for index in range(count):
        # A fresh, deterministic prompt for each attempt; reusing one text 28
        # times would make the QA history look artificial.
        expected = generate_word_text(
            words_per_attempt,
            language="en",
            punctuation=False,
            numbers=False,
            difficulty="normal",
            rng=random.Random(seed + index * 7919),
        )
        text_hash = hashlib.sha256(expected.encode("utf-8")).hexdigest()
        correct, incorrect, raw_wpm, adjusted_wpm, accuracy = _stats_for(rng)
        position = min(len(expected), correct + incorrect)
        total_words = len(expected[:position].split())
        missed_chars = max(0, len(expected) - position)
        days_ago = 1 + (index * 17 // count)
        started = (now - timedelta(days=days_ago)).replace(
            hour=8 + (index * 5) % 12,
            minute=(index * 13) % 60,
            second=(index * 17) % 60,
            microsecond=0,
        )
        completed = started + timedelta(seconds=QA_DURATION_SECONDS)
        elapsed_ms = QA_DURATION_SECONDS * 1000

        session = TestSession(
            user_id=user.id,
            mode="time",
            duration_seconds=QA_DURATION_SECONDS,
            word_count=None,
            language="en",
            punctuation=False,
            numbers=False,
            stop_on_error=False,
            expected_text=expected,
            text_hash=text_hash,
            started_at=started,
            status="completed",
            completed_at=completed,
        )
        db.add(session)
        db.flush()

        fingerprint = hashlib.sha256(
            f"{batch_id}|{index}|{correct}|{incorrect}|{started.isoformat()}".encode()
        ).hexdigest()
        result = TestResult(
            user_id=user.id,
            session_id=session.id,
            mode="time",
            duration_seconds=QA_DURATION_SECONDS,
            word_count=None,
            language="en",
            punctuation=False,
            numbers=False,
            text_id=None,
            raw_wpm=round(raw_wpm, 1),
            adjusted_wpm=round(adjusted_wpm, 1),
            accuracy=round(accuracy, 2),
            consistency=round(rng.uniform(82.0, 95.0), 1),
            correct_chars=correct,
            incorrect_chars=incorrect,
            extra_chars=0,
            missed_chars=missed_chars,
            backspaces=0,
            errors=incorrect,
            total_keystrokes=correct + incorrect,
            total_words=total_words,
            elapsed_ms=elapsed_ms,
            started_at=started,
            completed_at=completed,
            result_status="valid",
            is_perfect=False,
            is_personal_best=False,
            client_started_at=int(started.timestamp() * 1000),
            client_elapsed_ms=elapsed_ms,
            fingerprint=fingerprint,
            is_synthetic=True,
            synthetic_batch_id=batch_id,
        )
        db.add(result)
        db.flush()
        db.add(
            LeaderboardEntry(
                user_id=user.id,
                result_id=result.id,
                bot_id=None,
                username=user.username,
                mode="time",
                duration_seconds=QA_DURATION_SECONDS,
                word_count=None,
                language="en",
                punctuation=False,
                numbers=False,
                adjusted_wpm=round(adjusted_wpm, 1),
                accuracy=round(accuracy, 2),
                result_date=completed,
                season_id=None,
                reviewed=True,
                flagged=False,
            )
        )

    db.commit()
    return _summary(db, user, batch_id, count, already_existed=False)


def cleanup_qa_attempts(db: Session, batch_id: str) -> dict:
    """Delete only records marked with this exact QA batch id."""
    _assert_allowed()
    batch_id = batch_id.strip()
    if not batch_id:
        raise ValueError("batch_id is required")
    results = (
        db.query(TestResult)
        .filter(TestResult.synthetic_batch_id == batch_id, TestResult.is_synthetic.is_(True))
        .all()
    )
    if not results:
        return {"batch_id": batch_id, "deleted_results": 0, "deleted_sessions": 0, "deleted_leaderboard_entries": 0}
    result_ids = [row.id for row in results]
    session_ids = [row.session_id for row in results]

    deleted_lb = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id.in_(result_ids))
        .delete(synchronize_session=False)
    )
    db.query(PersonalBest).filter(PersonalBest.result_id.in_(result_ids)).delete(synchronize_session=False)
    deleted_results = (
        db.query(TestResult)
        .filter(TestResult.id.in_(result_ids), TestResult.is_synthetic.is_(True))
        .delete(synchronize_session=False)
    )
    deleted_sessions = (
        db.query(TestSession)
        .filter(TestSession.id.in_(session_ids))
        .delete(synchronize_session=False)
    )
    db.commit()
    return {
        "batch_id": batch_id,
        "deleted_results": deleted_results,
        "deleted_sessions": deleted_sessions,
        "deleted_leaderboard_entries": deleted_lb,
    }