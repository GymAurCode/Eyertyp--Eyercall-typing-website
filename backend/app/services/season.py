from calendar import monthrange
from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (
    LeaderboardEntry,
    Season,
    SeasonCoordinator,
    SeasonFinalStanding,
)
from app.services.ranking import eligible_leaderboard_filters
from app.services.title_awards import award_completed_season_titles


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _next_month(value: datetime) -> datetime:
    year = value.year + (1 if value.month == 12 else 0)
    month = 1 if value.month == 12 else value.month + 1
    day = min(value.day, monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)


def _lock_coordinator(db: Session) -> None:
    coordinator = (
        db.query(SeasonCoordinator)
        .filter(SeasonCoordinator.id == 1)
        .with_for_update()
        .first()
    )
    if coordinator is None:
        coordinator = SeasonCoordinator(id=1)
        db.add(coordinator)
        db.flush()


def next_season_end_at(db: Session, season: Season) -> datetime:
    """End of the season after `season`; used for seasonal streak rewards.

    The next season may not have been created yet (the coordinator creates it
    only when the current one ends), so fall back to the next monthly boundary.
    """
    following = (
        db.query(Season)
        .filter(Season.season_number == season.season_number + 1)
        .first()
    )
    if following is not None:
        return _utc(following.end_at)
    return _next_month(_utc(season.end_at))


def season_for_date(db: Session, when: datetime) -> Season | None:
    """Season whose window contains ``when``, or ``None`` when it falls outside every season."""
    moment = _utc(when)
    return (
        db.query(Season)
        .filter(Season.start_at <= moment, Season.end_at > moment)
        .order_by(Season.start_at.desc())
        .first()
    )


def get_current_season(db: Session, now: datetime | None = None) -> Season | None:
    now = _utc(now or datetime.now(timezone.utc))
    return (
        db.query(Season)
        .filter(
            Season.status == "active",
            Season.start_at <= now,
            Season.end_at > now,
        )
        .order_by(Season.start_at.desc())
        .first()
    )


def _finalize_season(db: Session, season: Season) -> bool:
    # Claim completion atomically; the status and awards commit together.
    finalized = (
        db.query(Season)
        .filter(Season.id == season.id, Season.status == "active")
        .update({Season.status: "completed"}, synchronize_session=False)
    )
    if finalized != 1:
        return False

    season.status = "completed"

    # Only valid, unflagged leaderboard submissions are eligible for rewards.
    ranked_entries = (
        db.query(
            LeaderboardEntry.user_id.label("user_id"),
            LeaderboardEntry.adjusted_wpm.label("best_wpm"),
            LeaderboardEntry.result_date.label("result_date"),
            func.row_number()
            .over(
                partition_by=LeaderboardEntry.user_id,
                order_by=(
                    LeaderboardEntry.adjusted_wpm.desc(),
                    LeaderboardEntry.result_date.asc(),
                    LeaderboardEntry.id.asc(),
                ),
            )
            .label("user_entry_rank"),
        )
        .filter(*eligible_leaderboard_filters([
            LeaderboardEntry.season_id == season.id,
            LeaderboardEntry.user_id.isnot(None),
            LeaderboardEntry.bot_id.is_(None),
            LeaderboardEntry.result_date >= season.start_at,
            LeaderboardEntry.result_date < season.end_at,
        ]))
        .subquery()
    )
    top_entries = (
        db.query(
            ranked_entries.c.user_id,
            ranked_entries.c.best_wpm,
            ranked_entries.c.result_date,
        )
        .filter(ranked_entries.c.user_entry_rank == 1)
        .order_by(
            ranked_entries.c.best_wpm.desc(),
            ranked_entries.c.result_date.asc(),
            ranked_entries.c.user_id.asc(),
        )
        .limit(10)
        .all()
    )

    # Freeze the verified finishing order so later flags or deletions cannot
    # rewrite what the season actually awarded. The table is append-only.
    existing_standings = (
        db.query(SeasonFinalStanding.id)
        .filter(SeasonFinalStanding.season_id == season.id)
        .first()
    )
    final_rank_by_user: dict[str, int] = {}
    for rank, (user_id, best_wpm, result_date) in enumerate(top_entries, start=1):
        final_rank_by_user[user_id] = rank
        if existing_standings is None:
            db.add(
                SeasonFinalStanding(
                    season_id=season.id,
                    rank=rank,
                    user_id=user_id,
                    wpm=float(best_wpm or 0),
                    result_date=result_date,
                )
            )

    award_completed_season_titles(
        db,
        season,
        datetime.now(timezone.utc),
        final_rank_by_user,
    )
    db.flush()
    return True


def ensure_current_season(db: Session, now: datetime | None = None) -> Season:
    """Finalize missed seasons and create the monthly season containing `now`.

    The coordinator row serializes this operation on databases that support
    row-level locks. Rewards and completion are flushed together so retries
    cannot distribute a second reward.
    """
    now = _utc(now or datetime.now(timezone.utc))
    _lock_coordinator(db)

    expired = (
        db.query(Season)
        .filter(Season.status == "active", Season.end_at <= now)
        .order_by(Season.start_at.asc())
        .with_for_update()
        .all()
    )
    for season in expired:
        _finalize_season(db, season)

    current = get_current_season(db, now)
    if current is not None:
        return current

    upcoming = (
        db.query(Season)
        .filter(Season.status == "active", Season.start_at > now)
        .order_by(Season.start_at.asc())
        .first()
    )
    latest = db.query(Season).order_by(Season.end_at.desc()).first()
    max_number = db.query(func.max(Season.season_number)).scalar() or 0

    if latest is None:
        start_at = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        end_at = _next_month(start_at)
    elif upcoming is not None:
        start_at = latest.end_at
        end_at = _next_month(start_at)
    else:
        start_at = _utc(latest.end_at)
        end_at = _next_month(start_at)

    while end_at <= now:
        missed = Season(
            season_number=max_number + 1,
            start_at=start_at,
            end_at=end_at,
            status="active",
        )
        db.add(missed)
        db.flush()
        _finalize_season(db, missed)
        max_number += 1
        start_at = end_at
        end_at = _next_month(start_at)

    # A configured future season takes precedence over creating an overlapping one.
    if upcoming is not None and upcoming.start_at > now:
        return upcoming

    season = Season(
        season_number=max_number + 1,
        start_at=start_at,
        end_at=end_at,
        status="active",
    )
    db.add(season)
    db.flush()
    return season


def finalize_expired_season(db: Session, season: Season, now: datetime | None = None) -> bool:
    now = _utc(now or datetime.now(timezone.utc))
    if season.end_at > now:
        return False
    _lock_coordinator(db)
    locked = (
        db.query(Season)
        .filter(Season.id == season.id)
        .with_for_update()
        .populate_existing()
        .first()
    )
    if locked is None:
        return False
    return _finalize_season(db, locked)
