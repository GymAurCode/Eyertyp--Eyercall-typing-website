from __future__ import annotations

import hashlib
import math
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.database import get_db
from app.models import (
    Achievement,
    AdminAuditLog,
    LeaderboardEntry,
    PersonalBest,
    Season,
    SuspiciousResult,
    TestResult,
    TestSession,
    TypingStatistic,
    User,
    UserAchievement,
)
from app.services import stats as stats_service
from app.services.ranking import (
    best_entry_subquery,
    eligible_leaderboard_filters,
    fetch_best_rows,
    participant_count,
    rank_for_entry,
)
from app.services.replay import KeystrokeEvent, derive_metrics
from app.services.titles import active_equipped_titles
from app.services.textgen import generate_quote, generate_word_text, words_needed_for_duration

router = APIRouter(prefix="/api/admin", tags=["admin"])


class EligibilityUpdate(BaseModel):
    confirm: bool
    eligible: bool
    reason: str = Field(min_length=8, max_length=500)


class CompetitionAttemptCreate(BaseModel):
    confirm: bool
    mode: Literal["time", "words", "quote", "custom"]
    duration_seconds: int | None = Field(None, ge=15, le=300)
    word_count: int | None = Field(None, ge=10, le=100)
    target_wpm: float = Field(gt=0, le=250)
    target_accuracy: float = Field(ge=50, le=100)
    reason: str = Field(min_length=8, max_length=500)


class CompetitionApprovalUpdate(BaseModel):
    confirm: bool
    approved: bool
    reason: str = Field(min_length=8, max_length=500)


class ResultRemoval(BaseModel):
    confirm: bool
    reason: str = Field(min_length=8, max_length=500)


class ResultCorrection(BaseModel):
    confirm: bool
    reason: str = Field(min_length=8, max_length=500)
    raw_wpm: float | None = Field(None, ge=0, le=325)
    adjusted_wpm: float | None = Field(None, ge=0, le=250)
    accuracy: float | None = Field(None, ge=0, le=100)
    consistency: float | None = Field(None, ge=0, le=100)


class RecalculateRequest(BaseModel):
    confirm: bool
    reason: str = Field(min_length=8, max_length=500)


def _validated_reason(reason: str) -> str:
    value = reason.strip()
    if len(value) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Reason must contain at least 8 non-whitespace characters",
        )
    return value


def _is_competition_result(result: TestResult) -> bool:
    return result.is_synthetic or result.synthetic_batch_id is not None


def _result_values(result: TestResult) -> dict:
    return {
        "id": result.id,
        "user_id": result.user_id,
        "session_id": result.session_id,
        "mode": result.mode,
        "duration_seconds": result.duration_seconds,
        "word_count": result.word_count,
        "language": result.language,
        "punctuation": result.punctuation,
        "numbers": result.numbers,
        "raw_wpm": result.raw_wpm,
        "adjusted_wpm": result.adjusted_wpm,
        "accuracy": result.accuracy,
        "consistency": result.consistency,
        "correct_chars": result.correct_chars,
        "incorrect_chars": result.incorrect_chars,
        "extra_chars": result.extra_chars,
        "missed_chars": result.missed_chars,
        "backspaces": result.backspaces,
        "errors": result.errors,
        "total_keystrokes": result.total_keystrokes,
        "total_words": result.total_words,
        "elapsed_ms": result.elapsed_ms,
        "started_at": result.started_at.isoformat(),
        "completed_at": result.completed_at.isoformat(),
        "created_at": result.created_at.isoformat(),
        "result_status": result.result_status,
        "is_personal_best": result.is_personal_best,
        "is_synthetic": result.is_synthetic,
        "synthetic_batch_id": result.synthetic_batch_id,
        "is_competition": _is_competition_result(result),
        "competition_approved_at": (
            result.competition_approved_at.isoformat()
            if result.competition_approved_at
            else None
        ),
        "competition_approved_by": result.competition_approved_by,
    }


def _closest_error_count(correct_count: int, target_accuracy: float) -> int:
    return min(
        range(correct_count + 1),
        key=lambda errors: abs(
            correct_count / (correct_count + errors) * 100 - target_accuracy
        ),
    )


def _competition_events(expected: str, correct_count: int, error_count: int, elapsed_ms: int):
    typed_count = correct_count + error_count
    wrong_positions = {
        ((index + 1) * typed_count) // (error_count + 1)
        for index in range(error_count)
    }
    return [
        KeystrokeEvent(
            next((candidate for candidate in "xqz" if candidate != expected[index]), expected[index])
            if index in wrong_positions
            else expected[index],
            "c",
            index * elapsed_ms // max(typed_count - 1, 1),
        )
        for index in range(typed_count)
    ]


def _build_competition_metrics(
    mode: str,
    duration_seconds: int | None,
    word_count: int | None,
    target_wpm: float,
    target_accuracy: float,
) -> tuple[str, int, dict]:
    rng = random.Random()
    timed = mode == "time" or (mode == "custom" and duration_seconds is not None)
    if not timed:
        expected = (
            generate_quote(rng=rng)
            if mode == "quote"
            else generate_word_text(word_count or 10, rng=rng)
        )
        total_chars = len(expected)
        error_count = min(
            total_chars - 1,
            max(0, round(total_chars * (100 - target_accuracy) / 100)),
        )
        correct_count = total_chars - error_count
        elapsed_ms = max(1, round(correct_count * 12_000 / target_wpm))
    else:
        duration = duration_seconds or 30
        correct_count = max(1, round(target_wpm * 5 * duration / 60))
        error_count = _closest_error_count(correct_count, target_accuracy)
        typed_count = correct_count + error_count
        word_total = max(words_needed_for_duration(duration), math.ceil(typed_count / 4) + 10)
        expected = generate_word_text(word_total, rng=rng)
        while len(expected) < typed_count:
            word_total *= 2
            if word_total > 10_000:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Requested score exceeds the supported attempt size",
                )
            expected = generate_word_text(word_total, rng=rng)
        elapsed_ms = duration * 1000

    events = _competition_events(expected, correct_count, error_count, elapsed_ms)
    metrics = derive_metrics(
        events,
        expected,
        elapsed_ms,
        duration_seconds if timed else None,
        word_count if mode in {"words", "custom"} else None,
    )
    return expected, elapsed_ms, metrics


def _add_audit(
    db: Session,
    admin: User,
    *,
    action: str,
    target_type: str,
    target_id: str,
    reason: str,
    old_values: dict | None,
    new_values: dict | None,
) -> None:
    db.add(
        AdminAuditLog(
            admin_user_id=admin.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            reason=reason,
            old_values=old_values,
            new_values=new_values,
        )
    )


def _user_leaderboard_positions(db: Session, user_id: str) -> list[dict]:
    configurations = (
        db.query(
            LeaderboardEntry.mode,
            LeaderboardEntry.duration_seconds,
            LeaderboardEntry.word_count,
        )
        .filter(LeaderboardEntry.user_id == user_id)
        .distinct()
        .all()
    )
    seasons = [
        row[0]
        for row in db.query(LeaderboardEntry.season_id)
        .filter(LeaderboardEntry.user_id == user_id, LeaderboardEntry.season_id.is_not(None))
        .distinct()
        .all()
    ]
    positions: list[dict] = []
    for mode, duration, words in configurations:
        config_filters = [
            LeaderboardEntry.mode == mode,
            LeaderboardEntry.duration_seconds == duration,
            LeaderboardEntry.word_count == words,
        ]
        filters = eligible_leaderboard_filters(config_filters)
        for season_id in [None, *seasons]:
            rank_filters = list(filters)
            if season_id is not None:
                season = db.get(Season, season_id)
                if season is None:
                    continue
                rank_filters.append(LeaderboardEntry.season_id == season_id)
                rank_filters.extend(
                    [
                        LeaderboardEntry.result_date >= season.start_at,
                        LeaderboardEntry.result_date < season.end_at,
                    ]
                )
            best = (
                db.query(LeaderboardEntry)
                .filter(
                    LeaderboardEntry.user_id == user_id,
                    *rank_filters,
                )
                .order_by(
                    LeaderboardEntry.adjusted_wpm.desc(),
                    LeaderboardEntry.result_date.asc(),
                    LeaderboardEntry.id.asc(),
                )
                .first()
            )
            if best is None:
                continue
            best_sq = best_entry_subquery(db, rank_filters)
            best_result = db.get(TestResult, best.result_id) if best.result_id else None
            positions.append(
                {
                    "mode": mode,
                    "duration_seconds": duration,
                    "word_count": words,
                    "is_competition": (
                        _is_competition_result(best_result) if best_result else False
                    ),
                    "season_id": season_id,
                    "rank": rank_for_entry(db, best_sq, best),
                    "total_players": participant_count(db, rank_filters),
                    "best_wpm": round(best.adjusted_wpm, 1),
                }
            )
    return positions


@router.get("/system")
def system_stats(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    total_users = db.query(func.count(User.id)).scalar() or 0
    active_users = (
        db.query(func.count(User.id))
        .filter(User.is_active.is_(True), User.last_seen_at >= now - timedelta(days=30))
        .scalar()
        or 0
    )
    total_results = db.query(func.count(TestResult.id)).scalar() or 0
    leaderboard_entries = db.query(func.count(LeaderboardEntry.id)).scalar() or 0
    suspicious = (
        db.query(func.count(SuspiciousResult.id))
        .filter(SuspiciousResult.reviewed.is_(False))
        .scalar()
        or 0
    )
    modes = [
        {"mode": mode, "duration_seconds": duration, "word_count": words}
        for mode, duration, words in db.query(
            LeaderboardEntry.mode,
            LeaderboardEntry.duration_seconds,
            LeaderboardEntry.word_count,
        )
        .distinct()
        .order_by(LeaderboardEntry.mode, LeaderboardEntry.duration_seconds, LeaderboardEntry.word_count)
        .all()
    ]
    seasons = (
        db.query(Season)
        .order_by(Season.season_number.desc())
        .all()
    )
    recent = (
        db.query(TestResult, User.username)
        .join(User, User.id == TestResult.user_id)
        .order_by(TestResult.created_at.desc())
        .limit(10)
        .all()
    )
    return {
        "total_users": total_users,
        "active_users_30d": active_users,
        "total_typing_tests": total_results,
        "total_leaderboard_entries": leaderboard_entries,
        "pending_suspicious": suspicious,
        "available_modes": modes,
        "seasons": [
            {
                "id": season.id,
                "season_number": season.season_number,
                "status": season.status,
                "start_at": season.start_at.isoformat(),
                "end_at": season.end_at.isoformat(),
            }
            for season in seasons
        ],
        "recent_activity": [
            {
                "result_id": result.id,
                "user_id": result.user_id,
                "username": username,
                "mode": result.mode,
                "duration_seconds": result.duration_seconds,
                "word_count": result.word_count,
                "wpm": result.adjusted_wpm,
                "result_status": result.result_status,
                "is_competition": _is_competition_result(result),
                "created_at": result.created_at.isoformat(),
            }
            for result, username in recent
        ],
    }


@router.get("/users")
def list_users(
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(User.username.ilike(term), User.email.ilike(term)))
    total = query.count()
    rows = (
        query.order_by(User.created_at.desc(), User.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "role": user.role,
                "is_active": user.is_active,
                "created_at": user.created_at.isoformat(),
                "last_seen_at": user.last_seen_at.isoformat() if user.last_seen_at else None,
            }
            for user in rows
        ],
    }


@router.get("/users/{user_id}")
def user_detail(
    user_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    test_rows = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user_id,
            TestResult.result_status == "valid",
        )
        .order_by(TestResult.completed_at.asc(), TestResult.id.asc())
        .all()
    )
    standard_test_rows = [
        result
        for result in test_rows
        if not _is_competition_result(result) or result.competition_approved_at is not None
    ]
    stat = db.get(TypingStatistic, user_id)
    grouped_bests: dict[tuple, TestResult] = {}
    for result in standard_test_rows:
        key = (
            result.mode,
            result.duration_seconds,
            result.word_count,
            result.language,
            result.punctuation,
            result.numbers,
        )
        current = grouped_bests.get(key)
        if current is None or result.adjusted_wpm > current.adjusted_wpm:
            grouped_bests[key] = result
    achievements = (
        db.query(Achievement.key, Achievement.name, Achievement.icon, UserAchievement.unlocked_at)
        .join(UserAchievement, UserAchievement.achievement_id == Achievement.id)
        .filter(UserAchievement.user_id == user_id)
        .order_by(UserAchievement.unlocked_at.desc())
        .all()
    )
    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
            "created_at": user.created_at.isoformat(),
            "last_seen_at": user.last_seen_at.isoformat() if user.last_seen_at else None,
            "avatar_url": user.avatar_url,
        },
        "stats": (
            {
                "total_tests": len(standard_test_rows),
                "total_time_ms": sum(result.elapsed_ms for result in standard_test_rows),
                "total_chars": sum(result.correct_chars for result in standard_test_rows),
                "total_words": sum(result.total_words for result in standard_test_rows),
                "total_errors": sum(result.errors for result in standard_test_rows),
                "avg_wpm": round(sum(result.adjusted_wpm for result in standard_test_rows) / len(standard_test_rows), 1),
                "best_wpm": max(result.adjusted_wpm for result in standard_test_rows),
                "avg_accuracy": round(sum(result.accuracy for result in standard_test_rows) / len(standard_test_rows), 1),
                "best_accuracy": max(result.accuracy for result in standard_test_rows),
                "last_test_at": max(result.completed_at for result in standard_test_rows).isoformat(),
            }
            if standard_test_rows
            else None
        ),
        "verified_stats_cache": (
            {
                "total_tests": stat.total_tests,
                "best_wpm": stat.best_wpm,
                "best_accuracy": stat.best_accuracy,
            }
            if stat
            else {"total_tests": 0, "best_wpm": 0, "best_accuracy": 0}
        ),
        "personal_bests": [
            {
                "mode": best.mode,
                "duration_seconds": best.duration_seconds,
                "word_count": best.word_count,
                "language": best.language,
                "punctuation": best.punctuation,
                "numbers": best.numbers,
                "wpm": best.adjusted_wpm,
                "accuracy": best.accuracy,
                "result_id": best.id,
                "updated_at": best.completed_at.isoformat(),
                "is_competition": _is_competition_result(best),
            }
            for best in sorted(
                grouped_bests.values(),
                key=lambda row: (
                    row.mode,
                    row.duration_seconds or 0,
                    row.word_count or 0,
                    row.language,
                ),
            )
        ],
        "achievements": [
            {
                "key": key,
                "name": name,
                "icon": icon,
                "unlocked_at": unlocked_at.isoformat(),
            }
            for key, name, icon, unlocked_at in achievements
        ],
        "equipped_title": active_equipped_titles(db, [user_id]).get(user_id),
        "leaderboard_positions": _user_leaderboard_positions(db, user_id),
    }


@router.post("/users/{user_id}/recalculate")
def recalculate_user_aggregates(
    user_id: str,
    body: RecalculateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    def snapshot() -> dict:
        stat = db.get(TypingStatistic, user_id)
        bests = (
            db.query(PersonalBest)
            .filter(PersonalBest.user_id == user_id)
            .order_by(PersonalBest.mode, PersonalBest.duration_seconds, PersonalBest.word_count)
            .all()
        )
        return {
            "stats": (
                {
                    "total_tests": stat.total_tests,
                    "total_time_ms": stat.total_time_ms,
                    "total_chars": stat.total_chars,
                    "total_words": stat.total_words,
                    "total_errors": stat.total_errors,
                    "best_wpm": stat.best_wpm,
                    "best_accuracy": stat.best_accuracy,
                }
                if stat
                else {
                    "total_tests": 0,
                    "total_time_ms": 0,
                    "total_chars": 0,
                    "total_words": 0,
                    "total_errors": 0,
                    "best_wpm": 0,
                    "best_accuracy": 0,
                }
            ),
            "personal_bests": [
                {
                    "mode": best.mode,
                    "duration_seconds": best.duration_seconds,
                    "word_count": best.word_count,
                    "result_id": best.result_id,
                    "wpm": best.wpm,
                    "accuracy": best.accuracy,
                }
                for best in bests
            ],
        }

    old_values = snapshot()
    stats_service.rebuild_user_aggregates(db, user_id)
    new_values = snapshot()
    _add_audit(
        db,
        admin,
        action="user.statistics_recalculated",
        target_type="user",
        target_id=user_id,
        reason=reason,
        old_values=old_values,
        new_values=new_values,
    )
    db.commit()
    return new_values


@router.get("/users/{user_id}/results")
def user_results(
    user_id: str,
    category: Literal["all", "standard", "competition"] = "all",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    query = db.query(TestResult).filter(TestResult.user_id == user_id)
    competition = or_(
        TestResult.is_synthetic.is_(True),
        TestResult.synthetic_batch_id.is_not(None),
    )
    if category == "competition":
        query = query.filter(competition)
    elif category == "standard":
        query = query.filter(TestResult.result_status == "valid", ~competition)
    total = query.count()
    rows = (
        query.order_by(TestResult.created_at.desc(), TestResult.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    result_ids = [result.id for result in rows]
    entries = (
        db.query(LeaderboardEntry.result_id, LeaderboardEntry.flagged)
        .filter(LeaderboardEntry.result_id.in_(result_ids))
        .all()
        if result_ids
        else []
    )
    result_by_id = {result.id: result for result in rows}
    eligibility = {
        result_id: (
            not flagged
            and result_by_id[result_id].result_status == "valid"
            and (
                not _is_competition_result(result_by_id[result_id])
                or result_by_id[result_id].competition_approved_at is not None
            )
        )
        for result_id, flagged in entries
    }
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                **_result_values(result),
                "leaderboard_eligible": eligibility.get(result.id),
            }
            for result in rows
        ],
    }


@router.get("/results/{result_id}")
def result_detail(
    result_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = db.get(TestResult, result_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")
    session = db.get(TestSession, result.session_id)
    entry = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id == result.id)
        .first()
    )
    return {
        "result": _result_values(result),
        "session": (
            {
                "id": session.id,
                "status": session.status,
                "started_at": session.started_at.isoformat(),
                "completed_at": session.completed_at.isoformat() if session.completed_at else None,
            }
            if session
            else None
        ),
        "leaderboard": (
            {
                "entry_id": entry.id,
                "eligible": (
                    not entry.flagged
                    and result.result_status == "valid"
                    and (
                        not _is_competition_result(result)
                        or result.competition_approved_at is not None
                    )
                ),
                "mode": entry.mode,
                "duration_seconds": entry.duration_seconds,
                "word_count": entry.word_count,
                "wpm": entry.adjusted_wpm,
                "accuracy": entry.accuracy,
                "season_id": entry.season_id,
            }
            if entry
            else None
        ),
    }


@router.get("/leaderboard")
def admin_leaderboard(
    mode: str = "overall",
    duration_seconds: int | None = Query(None, ge=1, le=600),
    word_count: int | None = Query(None, ge=1, le=500),
    period: Literal["daily", "weekly", "monthly", "all_time"] = "all_time",
    season_id: str | None = None,
    username: str | None = Query(None, max_length=32),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if mode not in {"overall", "time", "words", "quote", "custom"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid mode")
    if mode in {"time", "custom"} and duration_seconds is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="duration_seconds required")
    if mode in {"words", "custom"} and word_count is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="word_count required")

    rank_filters: list = eligible_leaderboard_filters([])
    if mode != "overall":
        rank_filters.extend(
            [
                LeaderboardEntry.mode == mode,
                LeaderboardEntry.duration_seconds == duration_seconds,
                LeaderboardEntry.word_count == word_count,
            ]
        )
    now = datetime.now(timezone.utc)
    period_cutoffs = {
        "daily": now.replace(hour=0, minute=0, second=0, microsecond=0),
        "weekly": now - timedelta(days=7),
        "monthly": now - timedelta(days=30),
    }
    if period in period_cutoffs:
        rank_filters.append(LeaderboardEntry.result_date >= period_cutoffs[period])
    if season_id:
        season = db.get(Season, season_id)
        if season is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Season not found")
        rank_filters.extend(
            [
                LeaderboardEntry.season_id == season.id,
                LeaderboardEntry.result_date >= season.start_at,
                LeaderboardEntry.result_date < season.end_at,
            ]
        )
    ranked_total = participant_count(db, rank_filters)
    display_filters = list(rank_filters)
    if username and username.strip():
        display_filters.append(LeaderboardEntry.username.ilike(f"%{username.strip()}%"))
    total = participant_count(db, display_filters)
    rows = fetch_best_rows(
        db,
        display_filters,
        page_size,
        offset=(page - 1) * page_size,
    )
    rank_query = best_entry_subquery(db, rank_filters)
    result_ids = [entry.result_id for entry, *_ in rows if entry.result_id]
    results = (
        {
            result.id: result
            for result in db.query(TestResult).filter(TestResult.id.in_(result_ids)).all()
        }
        if result_ids
        else {}
    )
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_ranked": ranked_total,
        "period": period,
        "season_id": season_id,
        "items": [
            {
                "rank": rank_for_entry(db, rank_query, entry),
                "entry_id": entry.id,
                "result_id": entry.result_id,
                "user_id": entry.user_id,
                "username": entry.username,
                "mode": entry.mode,
                "duration_seconds": entry.duration_seconds,
                "word_count": entry.word_count,
                "wpm": entry.adjusted_wpm,
                "accuracy": entry.accuracy,
                "result_date": entry.result_date.isoformat(),
                "season_id": entry.season_id,
                "is_competition": _is_competition_result(results[entry.result_id])
                if entry.result_id in results
                else False,
            }
            for index, (entry, *_metadata) in enumerate(rows)
        ],
    }


@router.post("/users/{user_id}/competition-results", status_code=status.HTTP_201_CREATED)
def create_competition_result(
    user_id: str,
    body: CompetitionAttemptCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cannot create a competition attempt for an inactive account")
    if body.mode == "time":
        if body.duration_seconds not in (15, 30, 60, 120, 300) or body.word_count is not None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a supported time mode")
    elif body.mode == "words":
        if body.word_count not in (10, 25, 50, 100) or body.duration_seconds is not None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a supported word mode")
    elif body.mode == "quote":
        if body.duration_seconds is not None or body.word_count is not None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Quote mode does not take a duration or word count")
    elif (
        (body.duration_seconds not in (15, 30, 60, 120, 300) and body.word_count not in (10, 25, 50, 100))
        or (body.duration_seconds is not None and body.word_count is not None)
    ):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose one supported custom duration or word count")

    expected, elapsed_ms, metrics = _build_competition_metrics(
        body.mode,
        body.duration_seconds,
        body.word_count,
        body.target_wpm,
        body.target_accuracy,
    )
    now = datetime.now(timezone.utc)
    session_id = str(uuid.uuid4())
    batch_id = f"admin-competition-{session_id}"
    started_at = now - timedelta(milliseconds=elapsed_ms)
    session = TestSession(
        id=session_id,
        user_id=user.id,
        mode=body.mode,
        duration_seconds=body.duration_seconds if body.mode in {"time", "custom"} else None,
        word_count=body.word_count if body.mode in {"words", "custom"} else None,
        language="en",
        punctuation=False,
        numbers=False,
        stop_on_error=False,
        expected_text=expected,
        text_hash=hashlib.sha256(expected.encode("utf-8")).hexdigest(),
        started_at=started_at,
        status="completed",
        completed_at=now,
    )
    db.add(session)
    db.flush()
    result = TestResult(
        user_id=user.id,
        session_id=session.id,
        mode=body.mode,
        duration_seconds=session.duration_seconds,
        word_count=session.word_count,
        language=session.language,
        punctuation=session.punctuation,
        numbers=session.numbers,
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
        elapsed_ms=elapsed_ms,
        started_at=started_at,
        completed_at=now,
        result_status="valid",
        is_perfect=metrics["accuracy"] >= 99.99 and metrics["incorrect_chars"] == 0,
        is_personal_best=False,
        client_started_at=None,
        client_elapsed_ms=None,
        fingerprint=hashlib.sha256(
            f"{admin.id}:{session.id}:{body.target_wpm}:{body.target_accuracy}".encode("utf-8")
        ).hexdigest(),
        is_synthetic=True,
        synthetic_batch_id=batch_id,
    )
    # Owner-created attempts are verified immediately: they count in stats and PBs
    # and appear on the public boards without a separate approval step.
    result.competition_approved_at = now
    result.competition_approved_by = admin.id
    db.add(result)
    db.flush()
    stats_service.add_leaderboard_entry(db, result, user.username)
    entry = db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == result.id).one()
    entry.flagged = False
    entry.reviewed = True
    is_new_pb, _previous_best = stats_service.update_personal_best(db, user.id, result)
    result.is_personal_best = is_new_pb
    stats_service.update_stats(db, user.id, result)
    _add_audit(
        db,
        admin,
        action="competition_result.created",
        target_type="test_result",
        target_id=result.id,
        reason=reason,
        old_values=None,
        new_values={
            **_result_values(result),
            "target_wpm": body.target_wpm,
            "target_accuracy": body.target_accuracy,
            "leaderboard_eligible": True,
        },
    )
    db.commit()
    return {
        "result": _result_values(result),
        "target_wpm": body.target_wpm,
        "target_accuracy": body.target_accuracy,
        "leaderboard_eligible": True,
    }


@router.patch("/results/{result_id}/competition-approval")
def set_competition_approval(
    result_id: str,
    body: CompetitionApprovalUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    result = db.get(TestResult, result_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")
    if not _is_competition_result(result):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only competition-origin results can use this approval flow")
    if result.result_status != "valid":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only valid results can be approved")
    entry = db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == result.id).first()
    if entry is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Result has no leaderboard entry")

    old_values = {
        "approved_at": (
            result.competition_approved_at.isoformat()
            if result.competition_approved_at
            else None
        ),
        "approved_by": result.competition_approved_by,
        "eligible": not entry.flagged,
    }
    if body.approved:
        result.competition_approved_at = datetime.now(timezone.utc)
        result.competition_approved_by = admin.id
        entry.flagged = False
    else:
        result.competition_approved_at = None
        result.competition_approved_by = None
        entry.flagged = True
    entry.reviewed = True
    stats_service.rebuild_user_aggregates(db, result.user_id)
    new_values = {
        "approved_at": (
            result.competition_approved_at.isoformat()
            if result.competition_approved_at
            else None
        ),
        "approved_by": result.competition_approved_by,
        "eligible": body.approved,
    }
    _add_audit(
        db,
        admin,
        action="competition_result.approval_changed",
        target_type="test_result",
        target_id=result.id,
        reason=reason,
        old_values=old_values,
        new_values=new_values,
    )
    db.commit()
    return {"result_id": result.id, **new_values}


@router.patch("/results/{result_id}/eligibility")
def set_result_eligibility(
    result_id: str,
    body: EligibilityUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    result = db.get(TestResult, result_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")
    entry = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id == result_id)
        .first()
    )
    if entry is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Result has no leaderboard entry")
    if body.eligible and result.result_status != "valid":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only valid results can be eligible")
    if (
        body.eligible
        and _is_competition_result(result)
        and result.competition_approved_at is None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Competition-origin results require explicit approval first",
        )
    old_values = {
        "eligible": (
            not entry.flagged
            and result.result_status == "valid"
            and (
                not _is_competition_result(result)
                or result.competition_approved_at is not None
            )
        )
    }
    entry.flagged = not body.eligible
    entry.reviewed = True
    _add_audit(
        db,
        admin,
        action="result.eligibility_changed",
        target_type="test_result",
        target_id=result.id,
        reason=reason,
        old_values=old_values,
        new_values={"eligible": body.eligible},
    )
    db.commit()
    return {"result_id": result.id, "eligible": body.eligible}


@router.patch("/results/{result_id}")
def correct_result(
    result_id: str,
    body: ResultCorrection,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    if not any(
        value is not None
        for value in (body.raw_wpm, body.adjusted_wpm, body.accuracy, body.consistency)
    ):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Provide at least one value to correct")
    result = db.get(TestResult, result_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")
    if result.result_status != "valid":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only valid results can be corrected")

    raw_wpm = body.raw_wpm if body.raw_wpm is not None else result.raw_wpm
    adjusted_wpm = body.adjusted_wpm if body.adjusted_wpm is not None else result.adjusted_wpm
    if adjusted_wpm > raw_wpm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Adjusted WPM cannot exceed raw WPM",
        )

    old_values = _result_values(result)
    if body.raw_wpm is not None:
        result.raw_wpm = body.raw_wpm
    if body.adjusted_wpm is not None:
        result.adjusted_wpm = body.adjusted_wpm
    if body.accuracy is not None:
        result.accuracy = body.accuracy
    if body.consistency is not None:
        result.consistency = body.consistency
    result.is_perfect = result.accuracy >= 99.99 and result.incorrect_chars == 0

    entry = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.result_id == result.id)
        .first()
    )
    if entry is not None:
        entry.adjusted_wpm = result.adjusted_wpm
        entry.accuracy = result.accuracy
    stats_service.rebuild_user_aggregates(db, result.user_id)
    new_values = _result_values(result)
    _add_audit(
        db,
        admin,
        action="result.corrected",
        target_type="test_result",
        target_id=result.id,
        reason=reason,
        old_values=old_values,
        new_values=new_values,
    )
    db.commit()
    return {"result": new_values, "leaderboard_updated": entry is not None}


@router.delete("/results/{result_id}")
def remove_result(
    result_id: str,
    body: ResultRemoval,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Explicit confirmation required")
    reason = _validated_reason(body.reason)
    result = db.get(TestResult, result_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")

    old_values = _result_values(result)
    user_id = result.user_id
    db.query(LeaderboardEntry).filter(LeaderboardEntry.result_id == result.id).delete(
        synchronize_session=False
    )
    db.query(PersonalBest).filter(PersonalBest.result_id == result.id).delete(
        synchronize_session=False
    )
    db.query(SuspiciousResult).filter(SuspiciousResult.result_id == result.id).delete(
        synchronize_session=False
    )
    session = db.get(TestSession, result.session_id)
    if session is not None:
        session.status = "admin_removed"
    db.delete(result)
    stats_service.rebuild_user_aggregates(db, user_id)
    _add_audit(
        db,
        admin,
        action="result.deleted",
        target_type="test_result",
        target_id=result_id,
        reason=reason,
        old_values=old_values,
        new_values=None,
    )
    db.commit()
    return {"result_id": result_id, "removed": True}


@router.get("/suspicious")
def suspicious_results(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total = db.query(func.count(SuspiciousResult.id)).scalar() or 0
    rows = (
        db.query(SuspiciousResult)
        .order_by(SuspiciousResult.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "total_ranked_participants": ranked_total,
        "page": page,
        "items": [
            {
                "id": item.id,
                "result_id": item.result_id,
                "user_id": item.user_id,
                "reasons": item.reasons,
                "created_at": item.created_at.isoformat(),
                "reviewed": item.reviewed,
            }
            for item in rows
        ],
    }


@router.post("/suspicious/{suspicious_id}/review")
def review_suspicious(
    suspicious_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    row = db.get(SuspiciousResult, suspicious_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    was_reviewed = row.reviewed
    row.reviewed = True
    row.reviewed_by = admin.id
    _add_audit(
        db,
        admin,
        action="suspicious_result.reviewed",
        target_type="suspicious_result",
        target_id=row.id,
        reason="Marked as reviewed",
        old_values={"reviewed": was_reviewed},
        new_values={"reviewed": True},
    )
    db.commit()
    return {"message": "Reviewed"}


@router.post("/users/{user_id}/suspend")
def suspend_user(
    user_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot suspend yourself")
    was_active = user.is_active
    user.is_active = False
    _add_audit(
        db,
        admin,
        action="user.suspended",
        target_type="user",
        target_id=user.id,
        reason="Suspended by administrator",
        old_values={"is_active": was_active},
        new_values={"is_active": False},
    )
    db.commit()
    return {"message": "User suspended"}
