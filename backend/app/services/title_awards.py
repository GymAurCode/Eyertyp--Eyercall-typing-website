"""Server-side awarding rules shared by title evaluation and season finalization.

The rules live here rather than in the API so a request, the background
maintenance loop, and season finalization all apply the identical logic. Every
function is idempotent: calling it twice cannot create a second ownership row
or a second audit event.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (
    DailyLeaderboardSnapshot,
    Season,
    TitleAwardEvent,
    UserTitle,
)
from app.services.ranking_history import longest_consecutive_run, parse_day

SEASON_HOLD_DAYS = 7
SEASON_TOP10_DAYS = 15
SEASON_GLOBAL1_LIFETIME_DAYS = 30


def _utc(value: datetime | None = None) -> datetime:
    if value is None:
        return datetime.now(timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def ensure_title(
    db: Session,
    user_id: str,
    title_id: str,
    now: datetime,
    *,
    season: Season | None,
    reason: str,
    expires_at: datetime | None = None,
    snapshot_date: str | None = None,
) -> bool:
    """Give a user a title if they do not own it yet.

    Returns True only for a first-time award. An expired row may be reactivated
    with a later expiry, but its original earned_at is never rewritten and no
    duplicate audit event is inserted.
    """
    season_id = season.id if season else None
    query = db.query(UserTitle).filter(
        UserTitle.user_id == user_id, UserTitle.title_id == title_id
    )
    if season_id is None:
        query = query.filter(UserTitle.season_id.is_(None))
    else:
        query = query.filter(UserTitle.season_id == season_id)
    owned = query.first()

    if owned is not None:
        if expires_at is not None and (
            owned.expires_at is None or owned.expires_at < expires_at
        ):
            owned.expires_at = expires_at
            owned.renewed_at = now
            owned.last_verified_at = now
        return False

    db.add(
        UserTitle(
            user_id=user_id,
            title_id=title_id,
            season_id=season_id,
            earned_at=now,
            expires_at=expires_at,
            last_verified_at=now,
        )
    )
    db.add(
        TitleAwardEvent(
            user_id=user_id,
            title_id=title_id,
            season_id=season_id,
            season_number=season.season_number if season else None,
            snapshot_date=snapshot_date,
            reason=reason,
            expires_at=expires_at,
            awarded_at=now,
        )
    )
    db.flush()
    return True


def season_user_stats(db: Session, user_id: str, season_id: str) -> dict:
    """Verified days, top-10 days, and per-rank runs for one user and season."""
    rows = (
        db.query(
            DailyLeaderboardSnapshot.snapshot_date,
            DailyLeaderboardSnapshot.rank,
        )
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.season_id == season_id,
            DailyLeaderboardSnapshot.user_id == user_id,
        )
        .all()
    )
    rank_days: dict[int, set] = {}
    for raw_day, rank in rows:
        rank_days.setdefault(rank, set()).add(parse_day(raw_day))
    runs = {rank: longest_consecutive_run(days) for rank, days in rank_days.items()}
    return {
        "days": len(rows),
        "top10_days": len(rows),
        "runs": runs,
        "rank_days": rank_days,
    }


def season_rank1_users(db: Session, season_id: str) -> list[str]:
    rows = (
        db.query(DailyLeaderboardSnapshot.user_id)
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.season_id == season_id,
            DailyLeaderboardSnapshot.rank == 1,
        )
        .distinct()
        .all()
    )
    return [row[0] for row in rows]


def award_season_global1(db: Session, season: Season, now: datetime) -> int:
    """Award S1 Global No. 1 to every player with 7 verified days at #1."""
    now = _utc(now)
    awarded = 0
    title_id = f"season_global_rank1_{season.season_number}"
    for user_id in season_rank1_users(db, season.id):
        stats = season_user_stats(db, user_id, season.id)
        if stats["runs"].get(1, 0) < SEASON_HOLD_DAYS:
            continue
        owned = (
            db.query(UserTitle)
            .filter(
                UserTitle.user_id == user_id,
                UserTitle.title_id == title_id,
                UserTitle.season_id == season.id,
            )
            .first()
        )
        if owned is not None and owned.expires_at is not None and owned.expires_at > now:
            continue
        expires_at = now + timedelta(days=SEASON_GLOBAL1_LIFETIME_DAYS)
        if ensure_title(
            db,
            user_id,
            title_id,
            now,
            season=season,
            reason="season_streak",
            expires_at=expires_at,
            snapshot_date=None,
        ):
            awarded += 1
    return awarded


def award_completed_season_titles(
    db: Session,
    season: Season,
    now: datetime,
    final_rank_by_user: dict[str, int],
) -> dict:
    """Award the completed-season titles after every requirement is verified.

    The top-10 title needs only the final standing. The champion and podium
    titles additionally need 7 consecutive verified days at that exact rank and
    15 verified days inside the global top 10 during the season.
    """
    now = _utc(now)
    season_number = season.season_number
    summary = {"top10": 0, "champion": 0, "podium": 0, "global1": 0}

    for user_id, rank in final_rank_by_user.items():
        if ensure_title(
            db,
            user_id,
            f"global_s{season_number}_top10",
            now,
            season=season,
            reason="season_top10",
        ):
            summary["top10"] += 1

        if rank not in (1, 2, 3):
            continue
        stats = season_user_stats(db, user_id, season.id)
        held = stats["runs"].get(rank, 0) >= SEASON_HOLD_DAYS
        consistent = stats["top10_days"] >= SEASON_TOP10_DAYS
        if not (held and consistent):
            # The new rules are stricter than the old final-day award. A season
            # without verified day-level data intentionally yields no award
            # rather than an assumed one.
            continue

        if ensure_title(
            db,
            user_id,
            f"global_s{season_number}_rank{rank}",
            now,
            season=season,
            reason="season_champion" if rank == 1 else "season_podium",
        ):
            if rank == 1:
                summary["champion"] += 1
            else:
                summary["podium"] += 1

    summary["global1"] = award_season_global1(db, season, now)
    return summary