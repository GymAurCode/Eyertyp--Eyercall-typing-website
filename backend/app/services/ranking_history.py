"""Read helpers for verified daily leaderboard snapshots.

Snapshots are written once per *completed* UTC day (see
`app.services.titles.ensure_daily_snapshots`). A day with no snapshot is not
verified, so these helpers never bridge a gap: a streak only continues while
every date in the window has a recorded row.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Iterable

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import DailyLeaderboardSnapshot


def parse_day(value: str) -> date:
    return datetime.strptime(value, "%Y-%m-%d").date()


def completed_day(now: datetime) -> date:
    """The most recent UTC day that has fully elapsed."""
    return now.date() - timedelta(days=1)


def snapshot_days(
    db: Session, season_id: str | None = None, board_key: str = "overall"
) -> set[date]:
    """Every UTC date that has at least one verified row for the board."""
    query = db.query(DailyLeaderboardSnapshot.snapshot_date).filter(
        DailyLeaderboardSnapshot.board_key == board_key
    )
    if season_id is not None:
        query = query.filter(DailyLeaderboardSnapshot.season_id == season_id)
    return {parse_day(row[0]) for row in query.distinct().all()}


def season_snapshot_days(db: Session, season_ids: list[str]) -> dict[str, int]:
    """Number of distinct verified days per season (coverage, not a user stat)."""
    if not season_ids:
        return {}
    rows = (
        db.query(
            DailyLeaderboardSnapshot.season_id,
            func.count(func.distinct(DailyLeaderboardSnapshot.snapshot_date)),
        )
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.season_id.in_(season_ids),
        )
        .group_by(DailyLeaderboardSnapshot.season_id)
        .all()
    )
    return {season_id: count for season_id, count in rows}


def user_rank_days(
    db: Session,
    user_id: str,
    season_id: str | None = None,
    board_key: str = "overall",
) -> dict[date, int]:
    """The user's verified rank for each day they appear on the board."""
    query = db.query(
        DailyLeaderboardSnapshot.snapshot_date,
        DailyLeaderboardSnapshot.rank,
    ).filter(
        DailyLeaderboardSnapshot.board_key == board_key,
        DailyLeaderboardSnapshot.user_id == user_id,
    )
    if season_id is not None:
        query = query.filter(DailyLeaderboardSnapshot.season_id == season_id)
    return {parse_day(day): rank for day, rank in query.all()}


def consecutive_run_ending(days: Iterable[date], end: date) -> int:
    """Length of the unbroken run of dates that finishes exactly on `end`."""
    present = set(days)
    length = 0
    cursor = end
    while cursor in present:
        length += 1
        cursor -= timedelta(days=1)
    return length


def longest_consecutive_run(days: Iterable[date]) -> int:
    """Longest unbroken run anywhere in the set."""
    ordered = sorted(set(days))
    if not ordered:
        return 0
    best = 1
    current = 1
    for previous, current_day in zip(ordered, ordered[1:]):
        if current_day == previous + timedelta(days=1):
            current += 1
            best = max(best, current)
        else:
            current = 1
    return best


def holds_full_window(days: Iterable[date], end: date, length: int) -> bool:
    """True when every one of the `length` days ending on `end` is present."""
    present = set(days)
    return all(end - timedelta(days=offset) in present for offset in range(length))


def day_end_utc(day: date) -> datetime:
    return datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
