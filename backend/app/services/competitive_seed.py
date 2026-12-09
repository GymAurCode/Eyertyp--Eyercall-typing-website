"""Staging/test-only synthetic competitive account and typing results."""

from __future__ import annotations

import hashlib
import os
import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from pydantic import ValidationError
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    BotProfile,
    DailyActivity,
    EquippedTitle,
    LeaderboardEntry,
    PersonalBest,
    Season,
    TestResult,
    TestSession,
    TitleAwardEvent,
    TypingStatistic,
    User,
    UserTitle,
)
from app.schemas.auth import RegisterRequest
from app.security import hash_password, verify_password
from app.services import stats as stats_service
from app.services.replay import KeystrokeEvent, derive_metrics
from app.services.season import season_for_date
from app.services.textgen import generate_word_text, words_needed_for_duration
from app.services.titles import catalog_title, title_catalog

USERNAME = "1umermughal"
TITLE_ID = "global_s1_rank1"
TITLE_EVENT_REASON = "synthetic_seed"
SEED_BATCH_ID = "competitive-seed-1umermughal-v1"
SEED_RNG = 20261205

_TIME_SPECS = {
    30: (
        (78, 95), (94, 92), (63, 94), (88, 96), (69, 93),
        (81, 97), (74, 95), (91, 95), (57, 96), (85, 94),
    ),
    60: (
        (73, 97), (58, 96), (86, 94), (64, 95), (89, 97),
        (51, 94), (80, 96), (69, 93), (83, 95), (77, 94),
    ),
}
_WORD_SPECS = (
    (88, 95), (61, 94), (112, 100), (74, 92), (105, 97),
    (68, 96), (101, 96), (81, 97), (109, 99), (95, 98),
)


@dataclass(frozen=True)
class PlannedAttempt:
    mode: str
    duration_seconds: int | None
    word_count: int | None
    expected_text: str
    elapsed_ms: int
    metrics: dict
    fingerprint: str


def _assert_allowed(allow_production: bool = False) -> None:
    environment = (os.environ.get("ENVIRONMENT") or get_settings().ENVIRONMENT).strip().lower()
    if environment in {"staging", "test"}:
        return
    if environment == "production" and allow_production:
        return
    if environment not in {"staging", "test", "production"} or not allow_production:
        raise RuntimeError(
            f"Synthetic competitive seed refused in environment={environment!r}; "
            "production requires the explicit operator confirmation flag."
        )


def _accuracy_error_count(correct_count: int, target_accuracy: int) -> int:
    candidates = range(max(1, correct_count // 5) + 1)
    return min(
        candidates,
        key=lambda errors: (
            abs(correct_count / (correct_count + errors) * 100 - target_accuracy),
            errors,
        ),
    )


def _prompt(mode: str, duration: int | None, index: int, unique: set[str]) -> str:
    word_count = 10 if mode == "words" else words_needed_for_duration(duration or 30)
    for attempt in range(10_000):
        text = generate_word_text(
            word_count,
            language="en",
            punctuation=False,
            numbers=False,
            rng=random.Random(SEED_RNG + index * 10_007 + attempt),
        )
        needs_multiple_of_seven = mode == "words" and index % 10 == 9
        if text in unique or (needs_multiple_of_seven and len(text) % 7):
            continue
        unique.add(text)
        return text
    raise RuntimeError(f"Unable to generate a unique prompt for attempt {index + 1}.")


def _elapsed_for_wpm(correct_count: int, target_wpm: int) -> int:
    center = max(1, round(correct_count * 12_000 / target_wpm))
    candidates = []
    for elapsed_ms in range(max(1, center - 200), center + 201):
        actual = round(correct_count * 12_000 / elapsed_ms, 2)
        if round(actual, 1) == target_wpm:
            candidates.append((abs(actual - target_wpm), abs(elapsed_ms - center), elapsed_ms))
    if not candidates:
        raise RuntimeError(f"Unable to represent the requested {target_wpm} WPM score.")
    return min(candidates)[2]


def _events(text: str, count: int, errors: int, elapsed_ms: int) -> list[KeystrokeEvent]:
    if count < 2 or count > len(text) or errors >= count:
        raise ValueError("Invalid generated keystroke counts.")
    wrong_positions = {
        ((index + 1) * count) // (errors + 1)
        for index in range(errors)
    }
    events: list[KeystrokeEvent] = []
    for index, expected in enumerate(text[:count]):
        key = expected
        if index in wrong_positions:
            key = next(candidate for candidate in "xqz" if candidate != expected)
        timestamp = index * elapsed_ms // (count - 1)
        events.append(KeystrokeEvent(key, "c", timestamp))
    return events


def build_seed_plan() -> list[PlannedAttempt]:
    """Build deterministic attempts and derive scores using the production replay engine."""
    plan: list[PlannedAttempt] = []
    unique_prompts: set[str] = set()
    prompt_index = 0

    for duration, specs in _TIME_SPECS.items():
        for target_wpm, target_accuracy in specs:
            text = _prompt("time", duration, prompt_index, unique_prompts)
            correct_count = target_wpm * 5 * duration // 60
            errors = _accuracy_error_count(correct_count, target_accuracy)
            elapsed_ms = duration * 1000
            metrics = derive_metrics(
                _events(text, correct_count + errors, errors, elapsed_ms),
                text,
                elapsed_ms,
                duration,
                None,
                False,
            )
            plan.append(
                PlannedAttempt(
                    mode="time",
                    duration_seconds=duration,
                    word_count=None,
                    expected_text=text,
                    elapsed_ms=elapsed_ms,
                    metrics=metrics,
                    fingerprint=_fingerprint(prompt_index, metrics),
                )
            )
            prompt_index += 1

    for target_wpm, target_accuracy in _WORD_SPECS:
        text = _prompt("words", None, prompt_index, unique_prompts)
        errors = _accuracy_error_count(len(text), target_accuracy)
        correct_count = len(text) - errors
        elapsed_ms = _elapsed_for_wpm(correct_count, target_wpm)
        metrics = derive_metrics(
            _events(text, len(text), errors, elapsed_ms),
            text,
            elapsed_ms,
            None,
            10,
            False,
        )
        plan.append(
            PlannedAttempt(
                mode="words",
                duration_seconds=None,
                word_count=10,
                expected_text=text,
                elapsed_ms=elapsed_ms,
                metrics=metrics,
                fingerprint=_fingerprint(prompt_index, metrics),
            )
        )
        prompt_index += 1

    if len(plan) != 30:
        raise RuntimeError(f"Seed plan has {len(plan)} attempts, expected exactly 30.")
    for mode, duration, word_count, target_wpm, target_accuracy in (
        ("words", None, 10, 112, 100),
        ("time", 30, None, 94, 92),
        ("time", 60, None, 89, 97),
    ):
        matching = [
            row for row in plan
            if row.mode == mode
            and row.duration_seconds == duration
            and row.word_count == word_count
        ]
        if len(matching) != 10:
            raise RuntimeError(f"Seed plan has an invalid distribution for {mode}/{duration}/{word_count}.")
        best = max(matching, key=lambda row: row.metrics["adjusted_wpm"])
        if round(best.metrics["adjusted_wpm"], 1) != target_wpm:
            raise RuntimeError(f"Seed plan highest WPM is not {target_wpm} for {mode}.")
        if round(best.metrics["accuracy"], 0) != target_accuracy:
            raise RuntimeError(f"Seed plan accuracy target is not met for {mode}.")
    return plan


def _fingerprint(index: int, metrics: dict) -> str:
    raw = f"{SEED_BATCH_ID}|{index}|{metrics['adjusted_wpm']}|{metrics['accuracy']}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def plan_report(plan: list[PlannedAttempt] | None = None) -> list[dict]:
    plan = plan if plan is not None else build_seed_plan()
    return [
        {
            "test_number": index,
            "mode": (
                f"{row.word_count} Words"
                if row.mode == "words"
                else "30 Seconds"
                if row.duration_seconds == 30
                else "1 Minute"
            ),
            "wpm": row.metrics["adjusted_wpm"],
            "accuracy": row.metrics["accuracy"],
            "correct_chars": row.metrics["correct_chars"],
            "incorrect_chars": row.metrics["incorrect_chars"],
            "elapsed_ms": row.elapsed_ms,
        }
        for index, row in enumerate(plan, start=1)
    ]


def _validate_repeat(
    db: Session,
    user: User,
    email: str,
    password: str,
    plan: list[PlannedAttempt],
) -> dict:
    if user.email.strip().lower() != email:
        raise RuntimeError("Seeded account email differs from the configured seed email; refusing to alter it.")
    if not verify_password(password, user.password_hash):
        raise RuntimeError("Configured password does not match the existing seeded account.")
    rows = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user.id,
            TestResult.synthetic_batch_id == SEED_BATCH_ID,
        )
        .all()
    )
    if len(rows) != 30:
        raise RuntimeError(f"Existing seed batch has {len(rows)} results, expected 30; refusing repair.")
    by_fingerprint = {row.fingerprint: row for row in rows}
    if len(by_fingerprint) != 30:
        raise RuntimeError("Existing seed results have duplicate or missing fingerprints.")
    for planned in plan:
        stored = by_fingerprint.get(planned.fingerprint)
        if stored is None or (
            stored.mode != planned.mode
            or stored.duration_seconds != planned.duration_seconds
            or stored.word_count != planned.word_count
            or stored.result_status != "valid"
            or stored.adjusted_wpm != planned.metrics["adjusted_wpm"]
            or stored.accuracy != planned.metrics["accuracy"]
            or stored.correct_chars != planned.metrics["correct_chars"]
            or stored.incorrect_chars != planned.metrics["incorrect_chars"]
            or stored.elapsed_ms != planned.elapsed_ms
        ):
            raise RuntimeError("Existing seed results differ from the deterministic plan; refusing changes.")
    if (
        db.query(TestResult)
        .filter(TestResult.synthetic_batch_id == SEED_BATCH_ID)
        .count()
        != 30
    ):
        raise RuntimeError("Seed batch contains unexpected unmarked or duplicate results.")
    _verify_title_and_leaderboard(db, user, rows)
    return _result_report(
        db,
        user,
        rows,
        records_created=False,
        user_created=False,
        title_created=False,
    )


def _group_key(mode: str, duration: int | None, word_count: int | None) -> tuple:
    return (mode, duration, word_count)


def _refresh_existing(
    db: Session,
    user: User,
    email: str,
    password: str,
    plan: list[PlannedAttempt],
    rows: list[TestResult],
) -> dict:
    """Replace scores in an intact existing batch without changing its identity."""
    if user.email.strip().lower() != email:
        raise RuntimeError("Seeded account email differs from the configured seed email; refusing updates.")
    if not verify_password(password, user.password_hash):
        raise RuntimeError("Configured password does not authenticate the existing seeded account.")
    if len(rows) != 30 or any(row.synthetic_batch_id != SEED_BATCH_ID or row.user_id != user.id for row in rows):
        raise RuntimeError("Existing seed batch is incomplete or altered; refusing score refresh.")

    grouped_rows: dict[tuple, list[TestResult]] = {}
    for row in rows:
        grouped_rows.setdefault(_group_key(row.mode, row.duration_seconds, row.word_count), []).append(row)
    grouped_plan: dict[tuple, list[PlannedAttempt]] = {}
    for planned in plan:
        grouped_plan.setdefault(
            _group_key(planned.mode, planned.duration_seconds, planned.word_count), []
        ).append(planned)

    if set(grouped_rows) != set(grouped_plan):
        raise RuntimeError("Existing seed batch configurations do not match the refresh plan.")
    for key, planned_rows in grouped_plan.items():
        stored_rows = grouped_rows[key]
        if len(stored_rows) != len(planned_rows):
            raise RuntimeError(f"Existing seed batch has an invalid count for {key}.")

    entries = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id.in_([row.id for row in rows]))
        .all()
    )
    entries_by_result = {entry.result_id: entry for entry in entries}
    if len(entries_by_result) != 30 or len(entries) != 30:
        raise RuntimeError("Existing seed batch does not have exactly one leaderboard entry per result.")

    updated = 0
    for key, planned_rows in grouped_plan.items():
        stored_rows = sorted(grouped_rows[key], key=lambda row: (row.created_at, row.id))
        planned_rows = sorted(planned_rows, key=lambda row: row.metrics["adjusted_wpm"])
        for stored, planned in zip(stored_rows, planned_rows):
            session = db.get(TestSession, stored.session_id)
            if session is None or session.user_id != user.id:
                raise RuntimeError("Existing seed result is missing its owned test session.")
            metrics = planned.metrics
            completed_at = stored.started_at + timedelta(milliseconds=planned.elapsed_ms)
            session.expected_text = planned.expected_text
            session.text_hash = hashlib.sha256(planned.expected_text.encode("utf-8")).hexdigest()
            session.completed_at = completed_at
            stored.raw_wpm = metrics["raw_wpm"]
            stored.adjusted_wpm = metrics["adjusted_wpm"]
            stored.accuracy = metrics["accuracy"]
            stored.consistency = metrics["consistency"]
            stored.correct_chars = metrics["correct_chars"]
            stored.incorrect_chars = metrics["incorrect_chars"]
            stored.extra_chars = metrics["extra_chars"]
            stored.missed_chars = metrics["missed_chars"]
            stored.backspaces = metrics["backspaces"]
            stored.errors = metrics["errors"]
            stored.total_keystrokes = metrics["total_keystrokes"]
            stored.total_words = metrics["total_words"]
            stored.elapsed_ms = planned.elapsed_ms
            stored.completed_at = completed_at
            stored.result_status = "valid"
            stored.is_perfect = metrics["accuracy"] >= 99.99 and metrics["incorrect_chars"] == 0
            stored.is_personal_best = False
            stored.fingerprint = planned.fingerprint
            entry = entries_by_result[stored.id]
            entry.adjusted_wpm = stored.adjusted_wpm
            entry.accuracy = stored.accuracy
            entry.result_date = completed_at
            entry.season_id = (
                entry_season.id
                if (entry_season := season_for_date(db, completed_at))
                else None
            )
            entry.reviewed = True
            entry.flagged = False
            updated += 1

    if updated != 30:
        raise RuntimeError(f"Only {updated} seed results were refreshed.")
    _rebuild_personal_aggregates(db, user)
    db.flush()
    _verify_title_and_leaderboard(db, user, rows)
    return _result_report(
        db,
        user,
        rows,
        records_created=False,
        user_created=False,
        title_created=False,
        records_updated=updated,
        status="refreshed",
    )


def _rebuild_personal_aggregates(db: Session, user: User) -> None:
    """Recalculate public stats and PBs from verified, non-demo results."""
    db.query(PersonalBest).filter(PersonalBest.user_id == user.id).delete(synchronize_session=False)
    db.query(DailyActivity).filter(DailyActivity.user_id == user.id).delete(synchronize_session=False)
    db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).delete(synchronize_session=False)
    db.flush()
    rows = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user.id,
            TestResult.result_status == "valid",
            TestResult.is_synthetic.is_(False),
            TestResult.synthetic_batch_id.is_(None),
        )
        .order_by(TestResult.completed_at.asc(), TestResult.created_at.asc(), TestResult.id.asc())
        .all()
    )
    for row in rows:
        is_pb, _ = stats_service.update_personal_best(db, user.id, row)
        row.is_personal_best = is_pb
        stats_service.update_stats(db, user.id, row)


def _verify_title_and_leaderboard(db: Session, user: User, results: list[TestResult]) -> None:
    season = db.query(Season).filter(Season.season_number == 1).one_or_none()
    if season is None:
        raise RuntimeError("Season 1 is missing; the S1 Global Champion title cannot be verified.")
    if season.status not in {"active", "completed"}:
        raise RuntimeError("Season 1 has an unsupported status; refusing to assign its seeded title.")
    if catalog_title(TITLE_ID, season)["name"] != "S1 Global Champion":
        raise RuntimeError("Existing title catalogue does not resolve the S1 Global Champion identity.")
    owned = (
        db.query(UserTitle)
        .filter(
            UserTitle.user_id == user.id,
            UserTitle.title_id == TITLE_ID,
            UserTitle.season_id == season.id,
        )
        .all()
    )
    if len(owned) != 1:
        raise RuntimeError("Expected exactly one S1 Global Champion ownership row.")
    events = (
        db.query(TitleAwardEvent)
        .filter(
            TitleAwardEvent.user_id == user.id,
            TitleAwardEvent.title_id == TITLE_ID,
            TitleAwardEvent.season_id == season.id,
            TitleAwardEvent.reason == TITLE_EVENT_REASON,
        )
        .all()
    )
    if len(events) != 1:
        raise RuntimeError("Expected exactly one synthetic title audit event.")
    result_ids = [row.id for row in results]
    entries = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id.in_(result_ids))
        .count()
    )
    if entries != 30:
        raise RuntimeError(f"Expected 30 leaderboard entries, found {entries}.")
    catalogue = title_catalog(db, user)
    visible = next(
        (
            title for title in catalogue
            if title["title_id"] == TITLE_ID and title.get("season_id") == season.id
        ),
        None,
    )
    if visible is None or not visible["owned"]:
        raise RuntimeError("The S1 Global Champion title is not visible as owned in the title catalogue.")


def _result_report(
    db: Session,
    user: User,
    results: list[TestResult],
    *,
    records_created: bool,
    user_created: bool,
    title_created: bool,
    records_updated: int = 0,
    status: str | None = None,
) -> dict:
    counts = {
        "10 Words": 0,
        "30 Seconds": 0,
        "1 Minute": 0,
    }
    maxima: dict[str, dict] = {}
    for result in results:
        label = f"{result.word_count} Words" if result.mode == "words" else (
            "30 Seconds" if result.duration_seconds == 30 else "1 Minute"
        )
        counts[label] += 1
        if label not in maxima or result.adjusted_wpm > maxima[label]["wpm"]:
            maxima[label] = {"wpm": result.adjusted_wpm, "accuracy": result.accuracy}
    equipped = db.get(EquippedTitle, user.id)
    write_count = len(results) if records_created else 0
    if status is None:
        status = "seeded" if records_created else "already exists"
    skipped = [] if records_created or status == "refreshed" else [
        "Complete seed batch already exists; no rows changed."
    ]
    return {
        "status": status,
        "username": user.username,
        "user_id": user.id,
        "batch_id": SEED_BATCH_ID,
        "user_status": "created" if user_created else "already exists",
        "users_created": int(user_created),
        "sessions_created": write_count,
        "results_created": write_count,
        "leaderboard_entries_created": write_count,
        "sessions_updated": records_updated,
        "results_updated": records_updated,
        "leaderboard_entries_updated": records_updated,
        "counts": counts,
        "highest": maxima,
        "title_id": TITLE_ID,
        "title_ownership_status": "created" if title_created else "already exists",
        "title_audit_status": "created" if title_created else "already exists",
        "title_owned": True,
        "title_equipped": equipped is not None and equipped.title_id == TITLE_ID,
        "anything_skipped": bool(skipped),
        "skipped": skipped,
    }


def seed_competitive_user(
    db: Session,
    *,
    email: str,
    password: str,
    now: datetime | None = None,
    allow_production: bool = False,
    refresh_existing: bool = False,
) -> dict:
    """Create or safely reuse the account and add its marked batch atomically."""
    _assert_allowed(allow_production)
    normalized_email = email.strip().lower()
    try:
        payload = RegisterRequest.model_validate(
            {"username": USERNAME, "email": normalized_email, "password": password}
        )
    except ValidationError as exc:
        raise ValueError("Seed account values do not satisfy the existing registration schema.") from exc
    normalized_email = str(payload.email).strip().lower()
    plan = build_seed_plan()

    try:
        candidates = (
            db.query(User)
            .filter(func.lower(User.username) == USERNAME.lower())
            .with_for_update()
            .all()
        )
        batch_rows = (
            db.query(TestResult)
            .filter(TestResult.synthetic_batch_id == SEED_BATCH_ID)
            .all()
        )
        foreign = [row for row in batch_rows if row.user_id is None]
        if foreign:
            raise RuntimeError("Seed batch marker is attached to an invalid account.")

        if len(candidates) > 1:
            raise RuntimeError(f"Username {USERNAME!r} is ambiguous; refusing to write.")
        user_created = False
        if candidates:
            user = candidates[0]
            if user.username != USERNAME or not user.is_active:
                raise RuntimeError(
                    f"Existing account {USERNAME!r} is not the active intended account; refusing changes."
                )
            email_owners = (
                db.query(User)
                .filter(func.lower(User.email) == normalized_email)
                .all()
            )
            if len(email_owners) != 1 or email_owners[0].id != user.id:
                raise RuntimeError(
                    f"Account {USERNAME!r} conflicts with the configured seed email; "
                    "no account or records were changed."
                )
            if batch_rows:
                if (
                    len(batch_rows) != 30
                    or any(
                        row.synthetic_batch_id != SEED_BATCH_ID or row.user_id != user.id
                        for row in batch_rows
                    )
                ):
                    raise RuntimeError(
                        "An incomplete or altered seed batch already exists; refusing repair."
                    )
                if refresh_existing:
                    report = _refresh_existing(
                        db, user, normalized_email, payload.password, plan, batch_rows
                    )
                    db.commit()
                    return report
                report = _validate_repeat(
                    db, user, normalized_email, payload.password, plan
                )
                db.rollback()
                return report
            if not verify_password(payload.password, user.password_hash):
                raise RuntimeError(
                    "Configured password does not authenticate the existing account; "
                    "no account or records were changed."
                )
        else:
            if batch_rows:
                raise RuntimeError("Seed batch exists without its account; refusing to recreate or repair it.")

            email_owner = db.query(User).filter(func.lower(User.email) == normalized_email).first()
            if email_owner is not None:
                raise RuntimeError("Configured seed email is already owned by another account.")
            bot_name = (
                db.query(BotProfile.id)
                .filter(func.lower(BotProfile.username) == USERNAME.lower())
                .first()
            )
            if bot_name is not None:
                raise RuntimeError("The requested username is reserved by a bot profile.")

        season = db.query(Season).filter(Season.season_number == 1).one_or_none()
        if season is None:
            raise RuntimeError("Season 1 is missing; refusing to invent a season or title ID.")
        if season.status not in {"active", "completed"}:
            raise RuntimeError("Season 1 has an unsupported status; refusing to assign its seeded title.")
        if catalog_title(TITLE_ID, season)["name"] != "S1 Global Champion":
            raise RuntimeError("Title catalogue does not resolve the requested S1 title.")

        if not candidates:
            user = User(
                username=payload.username,
                email=normalized_email,
                password_hash=hash_password(payload.password),
                role="user",
                is_active=True,
                is_email_verified=True,
            )
            db.add(user)
            db.flush()
            user_created = True

        if (
            db.query(UserTitle)
            .filter(
                UserTitle.user_id == user.id,
                UserTitle.title_id == TITLE_ID,
                UserTitle.season_id == season.id,
            )
            .first()
            is not None
        ):
            raise RuntimeError(
                "The intended account already owns this title outside the seed batch; "
                "refusing to alter genuine title ownership."
            )

        now = now or datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
        else:
            now = now.astimezone(timezone.utc)

        results: list[TestResult] = []
        for index, planned in enumerate(plan):
            started_at = now - timedelta(minutes=index + 1, milliseconds=planned.elapsed_ms)
            completed_at = started_at + timedelta(milliseconds=planned.elapsed_ms)
            session = TestSession(
                user_id=user.id,
                mode=planned.mode,
                duration_seconds=planned.duration_seconds,
                word_count=planned.word_count,
                language="en",
                punctuation=False,
                numbers=False,
                stop_on_error=False,
                expected_text=planned.expected_text,
                text_hash=hashlib.sha256(planned.expected_text.encode("utf-8")).hexdigest(),
                started_at=started_at,
                status="completed",
                completed_at=completed_at,
            )
            db.add(session)
            db.flush()
            metrics = planned.metrics
            result = TestResult(
                user_id=user.id,
                session_id=session.id,
                mode=planned.mode,
                duration_seconds=planned.duration_seconds,
                word_count=planned.word_count,
                language="en",
                punctuation=False,
                numbers=False,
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
                elapsed_ms=planned.elapsed_ms,
                started_at=started_at,
                completed_at=completed_at,
                result_status="valid",
                is_perfect=metrics["accuracy"] >= 99.99 and metrics["incorrect_chars"] == 0,
                is_personal_best=False,
                client_started_at=None,
                client_elapsed_ms=planned.elapsed_ms,
                fingerprint=planned.fingerprint,
                is_synthetic=True,
                synthetic_batch_id=SEED_BATCH_ID,
            )
            db.add(result)
            db.flush()
            results.append(result)
            db.add(
                LeaderboardEntry(
                    user_id=user.id,
                    result_id=result.id,
                    bot_id=None,
                    username=user.username,
                    mode=result.mode,
                    duration_seconds=result.duration_seconds,
                    word_count=result.word_count,
                    language=result.language,
                    punctuation=result.punctuation,
                    numbers=result.numbers,
                    adjusted_wpm=result.adjusted_wpm,
                    accuracy=result.accuracy,
                    result_date=result.completed_at,
                    season_id=(
                        entry_season.id
                        if (entry_season := season_for_date(db, result.completed_at))
                        else None
                    ),
                    reviewed=True,
                    flagged=False,
                )
            )

        db.add(
            UserTitle(
                user_id=user.id,
                title_id=TITLE_ID,
                season_id=season.id,
                earned_at=now,
                expires_at=None,
            )
        )
        db.add(
            TitleAwardEvent(
                user_id=user.id,
                title_id=TITLE_ID,
                season_id=season.id,
                season_number=season.season_number,
                reason=TITLE_EVENT_REASON,
                awarded_at=now,
            )
        )
        _rebuild_personal_aggregates(db, user)
        db.flush()
        if len(results) != 30:
            raise RuntimeError(f"Only {len(results)} seed records were created.")
        _verify_title_and_leaderboard(db, user, results)
        db.commit()
        return _result_report(
            db,
            user,
            results,
            records_created=True,
            user_created=user_created,
            title_created=True,
        )
    except Exception:
        db.rollback()
        raise
