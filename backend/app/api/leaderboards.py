from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.database import get_db
from app.models import LeaderboardEntry, TestResult, User, Season
from app.schemas.leaderboard import (
    LeaderboardItem,
    LeaderboardOut,
    PrestigeInfo,
    TitleBadgeInfo,
    UserBest,
)
from app.services.bots import maybe_refresh_bot_scores
from app.services.prestige import TIER_CONFIG, PrestigeTier
from app.services.ranking import (
    best_entry_subquery,
    eligible_leaderboard_filters,
    fetch_best_rows,
    participant_count,
    rank_for_entry,
)
from app.services.titles import active_equipped_titles, evaluate_titles

router = APIRouter(prefix="/api/leaderboards", tags=["leaderboards"])
logger = logging.getLogger("typeforge")

VALID_MODES = {"time", "words", "quote", "custom"}
TIME_OPTIONS = [15, 30, 60, 120, 300]
WORD_OPTIONS = [10, 25, 50, 100]


def _period_cutoff(period: str) -> datetime | None:
    now = datetime.now(timezone.utc)
    if period == "daily":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "weekly":
        return now - timedelta(days=7)
    if period == "monthly":
        return now - timedelta(days=30)
    return None


def _validate_config(mode: str, duration: int | None, word_count: int | None) -> None:
    if mode not in VALID_MODES | {"overall"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid mode")
    if mode in ("time", "custom") and duration is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="duration_seconds required")
    if mode in ("words", "custom") and word_count is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="word_count required")


@router.get("/configs")
def list_configs():
    configs = [
        {"mode": "time", "duration_seconds": d} for d in TIME_OPTIONS
    ] + [
        {"mode": "words", "word_count": w} for w in WORD_OPTIONS
    ]
    return {"configs": configs, "periods": ["daily", "weekly", "monthly", "all_time"]}


@router.get("/", response_model=LeaderboardOut)
def leaderboard(
    mode: str = Query(...),
    duration_seconds: int | None = Query(None),
    word_count: int | None = Query(None),
    period: str = Query("all_time"),
    season_id: str | None = Query(None),
    limit: int = Query(100, ge=1, le=100),
    language: str | None = Query(None),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    _validate_config(mode, duration_seconds, word_count)
    if period not in ("daily", "weekly", "monthly", "all_time"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid period")
    if language is not None and language not in ("en", "ur"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid language")

    now = datetime.now(timezone.utc)
    # At most once per configured window; reads never reroll bot scores.
    #
    # Bot generation and title snapshots are maintenance work, not a
    # precondition for reading the board. A failure in either used to abort
    # the whole request after leaving the session in a failed transaction.
    # Roll back that work, log the real exception, and serve the persisted
    # rows that are already in the database. The next board read retries it.
    try:
        maybe_refresh_bot_scores(db, now)
    except Exception:
        db.rollback()
        logger.exception("AI opponent score refresh failed; serving persisted leaderboard")

    try:
        evaluate_titles(db, now)
    except Exception:
        db.rollback()
        logger.exception("Title snapshot refresh failed; serving persisted leaderboard")
    else:
        db.commit()

    cutoff = _period_cutoff(period)
    if season_id:
        cutoff = None
        if db.get(Season, season_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Season not found")

    if mode == "overall":
        return _overall_leaderboard(db, cutoff, limit, user, language, season_id)

    return _config_leaderboard(db, mode, duration_seconds, word_count, period, cutoff, limit, user, language, season_id)


def _config_leaderboard(
    db: Session,
    mode: str,
    duration_seconds: int | None,
    word_count: int | None,
    period: str,
    cutoff: datetime | None,
    limit: int,
    user: User | None,
    language: str | None = None,
    season_id: str | None = None,
) -> LeaderboardOut:
    now = datetime.now(timezone.utc)
    base_filters = eligible_leaderboard_filters([
        LeaderboardEntry.mode == mode,
        LeaderboardEntry.duration_seconds == duration_seconds,
        LeaderboardEntry.word_count == word_count,
    ])
    if language is not None:
        base_filters.append(LeaderboardEntry.language == language)
    if cutoff is not None:
        base_filters.append(LeaderboardEntry.result_date >= cutoff)
    if season_id is not None:
        season = db.get(Season, season_id)
        base_filters.append(LeaderboardEntry.season_id == season_id)
        base_filters.append(LeaderboardEntry.flagged.is_(False))
        base_filters.extend(
            [
                LeaderboardEntry.result_date >= season.start_at,
                LeaderboardEntry.result_date < season.end_at,
            ]
        )

    deduped = fetch_best_rows(db, base_filters, limit)
    total_players = participant_count(db, base_filters)

    visible_user_ids = [entry.user_id for entry, *_ in deduped if entry.user_id]
    tc_rows = (
        db.query(LeaderboardEntry.user_id, func.count().label("cnt"))
        .filter(*base_filters, LeaderboardEntry.user_id.in_(visible_user_ids))
        .group_by(LeaderboardEntry.user_id)
        .all()
    ) if visible_user_ids else []
    user_test_counts = {uid: cnt for uid, cnt in tc_rows}
    title_map = active_equipped_titles(db, visible_user_ids, now)
    result_ids = [entry.result_id for entry, *_ in deduped if entry.result_id]
    competition_result_ids = {
        row[0]
        for row in db.query(TestResult.id)
        .filter(
            TestResult.id.in_(result_ids),
            TestResult.competition_approved_at.is_not(None),
        )
        .all()
    } if result_ids else set()

    items: list[LeaderboardItem] = []
    for rank, (entry, user_avatar, current_tier, bot_avatar, bot_title, bot_tests) in enumerate(deduped, start=1):
        is_bot = entry.bot_id is not None
        title_data = title_map.get(entry.user_id) if not is_bot else None
        title_info = None
        if title_data:
            title_info = TitleBadgeInfo(
                title_id=title_data["title_id"],
                name=title_data["name"],
                tier=title_data["tier"],
                color=title_data["color"],
                secondary_color=title_data["secondary_color"],
                glow=title_data["glow"],
                animation=title_data["animation"],
                season_id=title_data.get("season_id"),
                season_number=title_data.get("season_number"),
                expires_at=title_data.get("expires_at"),
                is_synthetic=title_data.get("is_synthetic", False),
            )
        prestige_info = None
        if current_tier and not is_bot:
            tier_enum = PrestigeTier(current_tier)
            tier_config = TIER_CONFIG[tier_enum]
            prestige_info = PrestigeInfo(
                tier=current_tier,
                name=tier_config["name"],
                color=tier_config["color"],
            )
        items.append(
            LeaderboardItem(
                rank=rank,
                username=entry.username,
                avatar_url=bot_avatar if is_bot else user_avatar,
                wpm=round(entry.adjusted_wpm, 1),
                accuracy=round(entry.accuracy, 1),
                tests=bot_tests if is_bot else user_test_counts.get(entry.user_id, 1),
                result_date=entry.result_date.isoformat() if entry.result_date else None,
                prestige=prestige_info,
                title=title_info,
                is_bot=is_bot,
                bot_title=bot_title if is_bot else None,
                is_synthetic=entry.result_id in competition_result_ids,
                is_competition=entry.result_id in competition_result_ids,
            )
        )

    user_rank = None
    user_best = None
    if user is not None:
        user_best_entry = (
            db.query(LeaderboardEntry)
            .filter(LeaderboardEntry.user_id == user.id, *base_filters)
            .order_by(
                LeaderboardEntry.adjusted_wpm.desc(),
                LeaderboardEntry.result_date.asc(),
                LeaderboardEntry.id.asc(),
            )
            .first()
        )
        if user_best_entry is not None:
            user_best = UserBest(
                wpm=round(user_best_entry.adjusted_wpm, 1),
                accuracy=round(user_best_entry.accuracy, 1),
                rank=None,
                mode=mode,
                duration_seconds=duration_seconds,
                word_count=word_count,
                is_synthetic=(
                    db.query(TestResult.id)
                    .filter(
                        TestResult.id == user_best_entry.result_id,
                        TestResult.competition_approved_at.is_not(None),
                    )
                    .first()
                    is not None
                ),
            )
            user_rank = rank_for_entry(db, best_entry_subquery(db, base_filters), user_best_entry)
            user_best.rank = user_rank

    return LeaderboardOut(
        mode=mode,
        duration_seconds=duration_seconds,
        word_count=word_count,
        period=period,
        items=items,
        total_players=total_players,
        user_rank=user_rank,
        user_best=user_best,
    )


def _overall_leaderboard(
    db: Session,
    cutoff: datetime | None,
    limit: int,
    user: User | None,
    language: str | None = None,
    season_id: str | None = None,
) -> LeaderboardOut:
    now = datetime.now(timezone.utc)
    base_filters: list = eligible_leaderboard_filters([])
    if language is not None:
        base_filters.append(LeaderboardEntry.language == language)
    if cutoff is not None:
        base_filters.append(LeaderboardEntry.result_date >= cutoff)
    if season_id is not None:
        season = db.get(Season, season_id)
        base_filters.append(LeaderboardEntry.season_id == season_id)
        base_filters.append(LeaderboardEntry.flagged.is_(False))
        base_filters.extend(
            [
                LeaderboardEntry.result_date >= season.start_at,
                LeaderboardEntry.result_date < season.end_at,
            ]
        )

    deduped = fetch_best_rows(db, base_filters, limit)
    total_players = participant_count(db, base_filters)

    visible_user_ids = [entry.user_id for entry, *_ in deduped if entry.user_id]
    tc_rows = (
        db.query(LeaderboardEntry.user_id, func.count().label("cnt"))
        .filter(*base_filters, LeaderboardEntry.user_id.in_(visible_user_ids))
        .group_by(LeaderboardEntry.user_id)
        .all()
    ) if visible_user_ids else []
    user_test_counts = {uid: cnt for uid, cnt in tc_rows}
    title_map = active_equipped_titles(db, visible_user_ids, now)
    result_ids = [entry.result_id for entry, *_ in deduped if entry.result_id]
    competition_result_ids = {
        row[0]
        for row in db.query(TestResult.id)
        .filter(
            TestResult.id.in_(result_ids),
            TestResult.competition_approved_at.is_not(None),
        )
        .all()
    } if result_ids else set()

    items: list[LeaderboardItem] = []
    for rank, (entry, user_avatar, current_tier, bot_avatar, bot_title, bot_tests) in enumerate(deduped, start=1):
        is_bot = entry.bot_id is not None
        title_data = title_map.get(entry.user_id) if not is_bot else None
        title_info = None
        if title_data:
            title_info = TitleBadgeInfo(
                title_id=title_data["title_id"],
                name=title_data["name"],
                tier=title_data["tier"],
                color=title_data["color"],
                secondary_color=title_data["secondary_color"],
                glow=title_data["glow"],
                animation=title_data["animation"],
                season_id=title_data.get("season_id"),
                season_number=title_data.get("season_number"),
                expires_at=title_data.get("expires_at"),
                is_synthetic=title_data.get("is_synthetic", False),
            )
        prestige_info = None
        if current_tier and not is_bot:
            tier_enum = PrestigeTier(current_tier)
            tier_config = TIER_CONFIG[tier_enum]
            prestige_info = PrestigeInfo(
                tier=current_tier,
                name=tier_config["name"],
                color=tier_config["color"],
            )
        items.append(
            LeaderboardItem(
                rank=rank,
                username=entry.username,
                avatar_url=bot_avatar if is_bot else user_avatar,
                wpm=round(entry.adjusted_wpm, 1),
                accuracy=round(entry.accuracy, 1),
                tests=bot_tests if is_bot else user_test_counts.get(entry.user_id, 1),
                result_date=entry.result_date.isoformat() if entry.result_date else None,
                prestige=prestige_info,
                title=title_info,
                is_bot=is_bot,
                bot_title=bot_title if is_bot else None,
                is_synthetic=entry.result_id in competition_result_ids,
                is_competition=entry.result_id in competition_result_ids,
            )
        )

    user_rank = None
    user_best = None
    if user is not None:
        user_best_entry = (
            db.query(LeaderboardEntry)
            .filter(LeaderboardEntry.user_id == user.id, *base_filters)
            .order_by(
                LeaderboardEntry.adjusted_wpm.desc(),
                LeaderboardEntry.result_date.asc(),
                LeaderboardEntry.id.asc(),
            )
            .first()
        )
        if user_best_entry is not None:
            user_best = UserBest(
                wpm=round(user_best_entry.adjusted_wpm, 1),
                accuracy=round(user_best_entry.accuracy, 1),
                rank=None,
                mode=user_best_entry.mode,
                duration_seconds=user_best_entry.duration_seconds,
                word_count=user_best_entry.word_count,
                is_synthetic=(
                    db.query(TestResult.id)
                    .filter(
                        TestResult.id == user_best_entry.result_id,
                        TestResult.competition_approved_at.is_not(None),
                    )
                    .first()
                    is not None
                ),
            )
            user_rank = rank_for_entry(db, best_entry_subquery(db, base_filters), user_best_entry)
            user_best.rank = user_rank

    return LeaderboardOut(
        mode="overall",
        period="all_time",
        items=items,
        total_players=total_players,
        user_rank=user_rank,
        user_best=user_best,
    )
