from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, distinct, func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.database import get_db
from app.models import LeaderboardEntry, PrestigeTitle, User, Season
from app.schemas.leaderboard import (
    LeaderboardItem,
    LeaderboardOut,
    PrestigeInfo,
    TitleBadgeInfo,
    UserBest,
)
from app.services.prestige import TIER_CONFIG, PrestigeTier
from app.services.titles import active_equipped_titles, evaluate_titles

router = APIRouter(prefix="/api/leaderboards", tags=["leaderboards"])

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


def _rank_for_best_entry(db: Session, best_sq, entry: LeaderboardEntry) -> int:
    ahead = (
        db.query(func.count())
        .select_from(LeaderboardEntry)
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .filter(best_sq.c.user_entry_rank == 1)
        .filter(
            or_(
                LeaderboardEntry.adjusted_wpm > entry.adjusted_wpm,
                and_(
                    LeaderboardEntry.adjusted_wpm == entry.adjusted_wpm,
                    LeaderboardEntry.result_date < entry.result_date,
                ),
                and_(
                    LeaderboardEntry.adjusted_wpm == entry.adjusted_wpm,
                    LeaderboardEntry.result_date == entry.result_date,
                    LeaderboardEntry.user_id < entry.user_id,
                ),
            )
        )
        .scalar()
        or 0
    )
    return ahead + 1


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
    evaluate_titles(db, now)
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
    base_filters = [
        LeaderboardEntry.mode == mode,
        LeaderboardEntry.duration_seconds == duration_seconds,
        LeaderboardEntry.word_count == word_count,
    ]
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

    # Subquery: best adjusted_wpm per user.
    best_sq = (
        db.query(
            LeaderboardEntry.id.label("entry_id"),
            func.row_number().over(
                partition_by=LeaderboardEntry.user_id,
                order_by=(
                    LeaderboardEntry.adjusted_wpm.desc(),
                    LeaderboardEntry.result_date.asc(),
                    LeaderboardEntry.id.asc(),
                ),
            ).label("user_entry_rank"),
        )
        .filter(*base_filters)
        .subquery()
    )
    best_rows = (
        db.query(LeaderboardEntry, User.avatar_url, PrestigeTitle.current_tier)
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .join(User, LeaderboardEntry.user_id == User.id, isouter=True)
        .join(PrestigeTitle, LeaderboardEntry.user_id == PrestigeTitle.user_id, isouter=True)
        .filter(best_sq.c.user_entry_rank == 1)
        .order_by(
            LeaderboardEntry.adjusted_wpm.desc(),
            LeaderboardEntry.result_date.asc(),
            LeaderboardEntry.user_id.asc(),
        )
        .limit(limit)
        .all()
    )

    deduped = best_rows

    total_players = (
        db.query(func.count(distinct(LeaderboardEntry.user_id)))
        .filter(*base_filters)
        .scalar() or 0
    )

    visible_user_ids = [entry.user_id for entry, _, _ in deduped]
    tc_rows = (
        db.query(LeaderboardEntry.user_id, func.count().label("cnt"))
        .filter(*base_filters, LeaderboardEntry.user_id.in_(visible_user_ids))
        .group_by(LeaderboardEntry.user_id)
        .all()
    ) if visible_user_ids else []
    user_test_counts = {uid: cnt for uid, cnt in tc_rows}
    title_map = active_equipped_titles(db, visible_user_ids, now)

    items: list[LeaderboardItem] = []
    for rank, (entry, avatar_url, current_tier) in enumerate(deduped, start=1):
        title_data = title_map.get(entry.user_id)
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
            )
        prestige_info = None
        if current_tier:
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
                avatar_url=avatar_url,
                wpm=round(entry.adjusted_wpm, 1),
                accuracy=round(entry.accuracy, 1),
                tests=user_test_counts.get(entry.user_id, 1),
                result_date=entry.result_date.isoformat() if entry.result_date else None,
                prestige=prestige_info,
                title=title_info,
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
            )
            user_rank = _rank_for_best_entry(db, best_sq, user_best_entry)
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
    base_filters: list = []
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

    best_sq = (
        db.query(
            LeaderboardEntry.id.label("entry_id"),
            func.row_number().over(
                partition_by=LeaderboardEntry.user_id,
                order_by=(
                    LeaderboardEntry.adjusted_wpm.desc(),
                    LeaderboardEntry.result_date.asc(),
                    LeaderboardEntry.id.asc(),
                ),
            ).label("user_entry_rank"),
        )
        .filter(*base_filters)
        .subquery()
    )
    best_rows = (
        db.query(LeaderboardEntry, User.avatar_url, PrestigeTitle.current_tier)
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .join(User, LeaderboardEntry.user_id == User.id, isouter=True)
        .join(PrestigeTitle, LeaderboardEntry.user_id == PrestigeTitle.user_id, isouter=True)
        .filter(best_sq.c.user_entry_rank == 1)
        .order_by(
            LeaderboardEntry.adjusted_wpm.desc(),
            LeaderboardEntry.result_date.asc(),
            LeaderboardEntry.user_id.asc(),
        )
        .limit(limit)
        .all()
    )

    deduped = best_rows

    total_players = (
        db.query(func.count(distinct(LeaderboardEntry.user_id)))
        .filter(*base_filters)
        .scalar() or 0
    )

    visible_user_ids = [entry.user_id for entry, _, _ in deduped]
    tc_rows = (
        db.query(LeaderboardEntry.user_id, func.count().label("cnt"))
        .filter(*base_filters, LeaderboardEntry.user_id.in_(visible_user_ids))
        .group_by(LeaderboardEntry.user_id)
        .all()
    ) if visible_user_ids else []
    user_test_counts = {uid: cnt for uid, cnt in tc_rows}
    title_map = active_equipped_titles(db, visible_user_ids, now)

    items: list[LeaderboardItem] = []
    for rank, (entry, avatar_url, current_tier) in enumerate(deduped, start=1):
        title_data = title_map.get(entry.user_id)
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
            )
        prestige_info = None
        if current_tier:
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
                avatar_url=avatar_url,
                wpm=round(entry.adjusted_wpm, 1),
                accuracy=round(entry.accuracy, 1),
                tests=user_test_counts.get(entry.user_id, 1),
                result_date=entry.result_date.isoformat() if entry.result_date else None,
                prestige=prestige_info,
                title=title_info,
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
            )
            user_rank = _rank_for_best_entry(db, best_sq, user_best_entry)
            user_best.rank = user_rank

    return LeaderboardOut(
        mode="overall",
        period="all_time",
        items=items,
        total_players=total_players,
        user_rank=user_rank,
        user_best=user_best,
    )
