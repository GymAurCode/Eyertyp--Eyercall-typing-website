"""Trusted title catalogue, daily ranking snapshots, and title awards.

Ranking is computed from persisted, valid leaderboard results on the server.
Client-submitted rank claims are never accepted. Day boundaries are UTC
calendar days: a snapshot for 2026-01-02 covers 00:00:00Z through
23:59:59.999999Z, and the streak evaluator only counts snapshot rows that
exist for consecutive UTC dates. No snapshot means no verified day.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models import (
    DailyLeaderboardSnapshot,
    EquippedTitle,
    LeaderboardEntry,
    Season,
    TestResult,
    SeasonCoordinator,
    TitleAwardEvent,
    User,
    UserTitle,
)
from app.services.season import (
    ensure_current_season,
    get_current_season,
    next_season_end_at,
)

SNAPSHOT_DURATIONS = (15, 30, 60, 120, 300)
SNAPSHOT_SIZE = 10
SEASON_STREAK_DAYS = 7
TITLE_LIFETIME = timedelta(days=7)


def _now(value: datetime | None = None) -> datetime:
    if value is None:
        return datetime.now(timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def is_active(expires_at: datetime | None, now: datetime) -> bool:
    return expires_at is None or expires_at > now


def catalog_title(title_id: str, season: Season | None = None) -> dict:
    """The single source of truth for title ids, naming, and visual treatment."""
    if title_id == "global_rank1":
        return {
            "title_id": title_id,
            "name": "Global No. 1",
            "description": "Hold first place on the all-time global leaderboard.",
            "category": "leaderboard",
            "rarity": "legendary",
            "tier": "global_rank1",
            "color": "#2f6bff",
            "secondary_color": "#9cc4ff",
            "glow": "rgba(37,99,235,0.62)",
            "animation": "blue-shine",
            "expires_in_days": 7,
            "season_id": None,
            "season_number": None,
        }
    if title_id in ("global_rank2", "global_rank3"):
        place = 2 if title_id.endswith("2") else 3
        return {
            "title_id": title_id,
            "name": f"Global No. {place}",
            "description": f"Reach rank {place} on the all-time global leaderboard.",
            "category": "leaderboard",
            "rarity": "epic",
            "tier": title_id,
            "color": "#c084fc",
            "secondary_color": "#8b5cf6",
            "glow": "rgba(168,85,247,0.5)",
            "animation": "purple-shine",
            "expires_in_days": None,
            "season_id": None,
            "season_number": None,
        }
    if title_id == "mythical":
        return {
            "title_id": title_id,
            "name": "Mythical",
            "description": "Finish first on any individual duration leaderboard.",
            "category": "special",
            "rarity": "mythical",
            "tier": "mythical",
            "color": "#f0abfc",
            "secondary_color": "#c026d3",
            "glow": "rgba(217,70,239,0.55)",
            "animation": "mythical-unlock",
            "expires_in_days": None,
            "season_id": None,
            "season_number": None,
        }
    if title_id.startswith("season_global_rank1_"):
        number = title_id.rsplit("_", 1)[-1]
        season_number = int(number) if number.isdigit() else (season.season_number if season else None)
        return {
            "title_id": title_id,
            "name": f"S{season_number} Global No. 1" if season_number else "Seasonal Global No. 1",
            "description": "Hold first place on the all-time global leaderboard for 7 verified days in one season. Stays active through the end of the following season.",
            "category": "seasonal",
            "rarity": "seasonal",
            "tier": "season_global_rank1",
            "color": "#ff3b4e",
            "secondary_color": "#ff8a9a",
            "glow": "rgba(255,59,78,0.55)",
            "animation": "seasonal-shine",
            "expires_in_days": None,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    if title_id.startswith("global_s") and title_id.endswith("_rank1"):
        number = title_id.removeprefix("global_s").removesuffix("_rank1")
        season_number = int(number) if number.isdigit() else (season.season_number if season else None)
        return {
            "title_id": title_id,
            "name": f"S{season_number} Global Champion" if season_number else "Global Champion",
            "description": "Finished first on a completed season leaderboard: the highest seasonal title.",
            "category": "seasonal",
            "rarity": "seasonal",
            "tier": "season_champion",
            "color": "#ffd166",
            "secondary_color": "#fff3b0",
            "glow": "rgba(255,196,0,0.58)",
            "animation": "gold-shine",
            "expires_in_days": None,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    if title_id.startswith("global_s") and title_id.endswith("_rank2"):
        number = title_id.removeprefix("global_s").removesuffix("_rank2")
        season_number = int(number) if number.isdigit() else None
        return {
            "title_id": title_id,
            "name": f"S{season_number} Season No. 2" if season_number else "Season No. 2",
            "description": "Finished second on a completed season leaderboard.",
            "category": "seasonal",
            "rarity": "epic",
            "tier": "season_podium",
            "color": "#c084fc",
            "secondary_color": "#8b5cf6",
            "glow": "rgba(168,85,247,0.45)",
            "animation": "purple-shine",
            "expires_in_days": None,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    if title_id.startswith("global_s") and title_id.endswith("_rank3"):
        number = title_id.removeprefix("global_s").removesuffix("_rank3")
        season_number = int(number) if number.isdigit() else None
        return {
            "title_id": title_id,
            "name": f"S{season_number} Season No. 3" if season_number else "Season No. 3",
            "description": "Finished third on a completed season leaderboard.",
            "category": "seasonal",
            "rarity": "epic",
            "tier": "season_podium",
            "color": "#c084fc",
            "secondary_color": "#8b5cf6",
            "glow": "rgba(168,85,247,0.45)",
            "animation": "purple-shine",
            "expires_in_days": None,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    if title_id.startswith("global_s") and title_id.endswith("_top10"):
        number = title_id.removeprefix("global_s").removesuffix("_top10")
        season_number = int(number) if number.isdigit() else None
        return {
            "title_id": title_id,
            "name": f"S{season_number} Top 10" if season_number else "Season Top 10",
            "description": "Reached the top 10 of a completed season leaderboard.",
            "category": "seasonal",
            "rarity": "rare",
            "tier": "season_top10",
            "color": "#5eead4",
            "secondary_color": "#2dd4bf",
            "glow": "rgba(45,212,191,0.35)",
            "animation": "teal-glow",
            "expires_in_days": None,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    return {
        "title_id": title_id,
        "name": title_id.replace("_", " ").title(),
        "description": "Earned title.",
        "category": "special",
        "rarity": "common",
        "tier": "common",
        "color": "#dcdce2",
        "secondary_color": "#a5a5ac",
        "glow": "rgba(220,220,226,0.2)",
        "animation": "none",
        "expires_in_days": None,
        "season_id": season.id if season else None,
        "season_number": season.season_number if season else None,
    }


def _lock_coordinator(db: Session) -> None:
    coordinator = (
        db.query(SeasonCoordinator)
        .filter(SeasonCoordinator.id == 1)
        .with_for_update()
        .first()
    )
    if coordinator is None:
        db.add(SeasonCoordinator(id=1))
        db.flush()


def _boards() -> list[dict]:
    boards = [
        {
            "board_key": "overall",
            "mode": "overall",
            "duration_seconds": None,
            "word_count": None,
        }
    ]
    for duration in SNAPSHOT_DURATIONS:
        boards.append(
            {
                "board_key": f"time_{duration}",
                "mode": "time",
                "duration_seconds": duration,
                "word_count": None,
            }
        )
    return boards


def _board_rows(db: Session, board: dict, limit: int = SNAPSHOT_SIZE):
    # The all-time board is virtual: entries store a concrete mode/duration, so
    # "overall" ranks the best entry per user across every board.
    # Human-only: bots never earn achievements, prestige, snapshots, or titles.
    synthetic_result = (
        db.query(TestResult.id)
        .filter(
            TestResult.id == LeaderboardEntry.result_id,
            or_(
                TestResult.result_status != "valid",
                TestResult.is_synthetic.is_(True),
                TestResult.synthetic_batch_id.is_not(None),
            ),
        )
        .exists()
    )
    human_only = [
        LeaderboardEntry.user_id.isnot(None),
        LeaderboardEntry.bot_id.is_(None),
        LeaderboardEntry.flagged.is_(False),
        ~synthetic_result,
    ]
    if board["mode"] == "overall":
        filters = human_only
    else:
        filters = [
            LeaderboardEntry.mode == board["mode"],
            LeaderboardEntry.duration_seconds == board["duration_seconds"],
            LeaderboardEntry.word_count == board["word_count"],
            *human_only,
        ]
    best_sq = (
        db.query(
            LeaderboardEntry.id.label("entry_id"),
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
        .filter(*filters)
        .subquery()
    )
    return (
        db.query(LeaderboardEntry, User.avatar_url)
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .join(User, LeaderboardEntry.user_id == User.id)
        .filter(best_sq.c.user_entry_rank == 1)
        .order_by(
            LeaderboardEntry.adjusted_wpm.desc(),
            LeaderboardEntry.result_date.asc(),
            LeaderboardEntry.user_id.asc(),
        )
        .limit(limit)
        .all()
    )


def ensure_daily_snapshots(db: Session, now: datetime | None = None) -> int:
    """Create the current UTC day's snapshot rows once per board."""
    now = _now(now)
    snapshot_date = now.date().isoformat()
    current = get_current_season(db, now) or ensure_current_season(db, now)
    _lock_coordinator(db)

    created = 0
    for board in _boards():
        exists = (
            db.query(DailyLeaderboardSnapshot.id)
            .filter(
                DailyLeaderboardSnapshot.snapshot_date == snapshot_date,
                DailyLeaderboardSnapshot.board_key == board["board_key"],
            )
            .first()
        )
        if exists is not None:
            continue
        rows = _board_rows(db, board)
        for rank, (entry, avatar_url) in enumerate(rows, start=1):
            db.add(
                DailyLeaderboardSnapshot(
                    snapshot_date=snapshot_date,
                    board_key=board["board_key"],
                    mode=board["mode"],
                    duration_seconds=board["duration_seconds"],
                    word_count=board["word_count"],
                    language=None,
                    season_id=current.id if current else None,
                    rank=rank,
                    user_id=entry.user_id,
                    username=entry.username,
                    avatar_url=avatar_url,
                    wpm=round(entry.adjusted_wpm, 1),
                    accuracy=round(entry.accuracy, 1),
                    result_date=entry.result_date,
                )
            )
            created += 1
    db.flush()
    return created


def _owned_title(db: Session, user_id: str, title_id: str, season_id: str | None):
    query = db.query(UserTitle).filter(
        UserTitle.user_id == user_id,
        UserTitle.title_id == title_id,
    )
    if season_id is None:
        query = query.filter(UserTitle.season_id.is_(None))
    else:
        query = query.filter(UserTitle.season_id == season_id)
    return query.first()


def _award_title(
    db: Session,
    user: User,
    title_id: str,
    now: datetime,
    season: Season | None,
    reason: str,
    snapshot_date: str,
    expires_days: int | None,
    expires_at: datetime | None = None,
) -> tuple[bool, bool]:
    """Return (newly_owned, renewed) without ever creating duplicate ownership."""
    season_id = season.id if season else None
    owned = _owned_title(db, user.id, title_id, season_id)
    if expires_at is not None:
        expiry = expires_at
    elif expires_days:
        expiry = now + timedelta(days=expires_days)
    else:
        expiry = None
    if owned is not None:
        owned.last_verified_at = now
        if expiry is not None:
            owned.renewed_at = now
            if owned.expires_at is None or owned.expires_at < expiry:
                owned.expires_at = expiry
            return False, True
        return False, False

    db.add(
        UserTitle(
            user_id=user.id,
            title_id=title_id,
            season_id=season_id,
            earned_at=now,
            expires_at=expiry,
            last_verified_at=now,
        )
    )
    db.add(
        TitleAwardEvent(
            user_id=user.id,
            title_id=title_id,
            season_id=season_id,
            season_number=season.season_number if season else None,
            snapshot_date=snapshot_date,
            reason=reason,
            expires_at=expiry,
            awarded_at=now,
        )
    )
    db.flush()
    return True, False


def _consecutive_overall_days(db: Session, season: Season, user_id: str, today: date) -> int:
    rows = (
        db.query(DailyLeaderboardSnapshot.snapshot_date)
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.season_id == season.id,
            DailyLeaderboardSnapshot.user_id == user_id,
            DailyLeaderboardSnapshot.rank == 1,
        )
        .order_by(DailyLeaderboardSnapshot.snapshot_date.desc())
        .all()
    )
    dates = {datetime.strptime(row[0], "%Y-%m-%d").date() for row in rows}
    streak = 0
    cursor = today
    while cursor in dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _backfill_seasonal_expiries(db: Session) -> None:
    """Apply the next-season lifetime to streak titles awarded before it existed."""
    rows = (
        db.query(UserTitle)
        .filter(
            UserTitle.title_id.like("season_global_rank1_%"),
            UserTitle.expires_at.is_(None),
        )
        .all()
    )
    for row in rows:
        season = db.get(Season, row.season_id) if row.season_id else None
        if season is None:
            suffix = row.title_id.rsplit("_", 1)[-1]
            if suffix.isdigit():
                season = (
                    db.query(Season)
                    .filter(Season.season_number == int(suffix))
                    .first()
                )
        if season is not None:
            row.expires_at = next_season_end_at(db, season)
    if rows:
        db.flush()


def evaluate_titles(db: Session, now: datetime | None = None) -> dict:
    """Snapshot today's boards and apply every title rule from server data."""
    now = _now(now)
    snapshot_date = now.date().isoformat()
    ensure_daily_snapshots(db, now)
    current = get_current_season(db, now)
    _backfill_seasonal_expiries(db)
    summary = {"awarded": 0, "renewed": 0, "seasonal": 0, "snapshot_date": snapshot_date}

    overall = (
        db.query(DailyLeaderboardSnapshot, User)
        .join(User, DailyLeaderboardSnapshot.user_id == User.id)
        .filter(
            DailyLeaderboardSnapshot.snapshot_date == snapshot_date,
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.rank <= 3,
        )
        .order_by(DailyLeaderboardSnapshot.rank.asc())
        .all()
    )
    for row, user in overall:
        if row.rank == 1:
            newly, renewed = _award_title(
                db, user, "global_rank1", now, None, "all_time_rank1", snapshot_date, 7
            )
            summary["awarded"] += int(newly)
            summary["renewed"] += int(renewed)
        elif row.rank in (2, 3):
            newly, _ = _award_title(
                db,
                user,
                f"global_rank{row.rank}",
                now,
                None,
                f"all_time_rank{row.rank}",
                snapshot_date,
                None,
            )
            summary["awarded"] += int(newly)

    mythical_rows = (
        db.query(DailyLeaderboardSnapshot, User)
        .join(User, DailyLeaderboardSnapshot.user_id == User.id)
        .filter(
            DailyLeaderboardSnapshot.snapshot_date == snapshot_date,
            DailyLeaderboardSnapshot.board_key.in_([f"time_{d}" for d in SNAPSHOT_DURATIONS]),
            DailyLeaderboardSnapshot.rank == 1,
        )
        .all()
    )
    for _, user in mythical_rows:
        newly, _ = _award_title(
            db, user, "mythical", now, None, "duration_rank1", snapshot_date, None
        )
        summary["awarded"] += int(newly)

    if current is not None:
        for row, user in overall:
            if row.rank != 1:
                continue
            streak = _consecutive_overall_days(db, current, user.id, now.date())
            if streak >= SEASON_STREAK_DAYS:
                title_id = f"season_global_rank1_{current.season_number}"
                newly, _ = _award_title(
                    db,
                    user,
                    title_id,
                    now,
                    current,
                    "season_streak",
                    snapshot_date,
                    None,
                    expires_at=next_season_end_at(db, current),
                )
                summary["awarded"] += int(newly)
                summary["seasonal"] += int(newly)

    # A title that has expired cannot stay displayed. Removing the equipped
    # row is safe: ownership and its earning timestamps remain in user_titles.
    equipped_rows = db.query(EquippedTitle).all()
    for equipped in equipped_rows:
        active = (
            db.query(UserTitle.id)
            .filter(
                UserTitle.user_id == equipped.user_id,
                UserTitle.title_id == equipped.title_id,
                or_(UserTitle.expires_at.is_(None), UserTitle.expires_at > now),
            )
            .first()
        )
        if active is None:
            db.delete(equipped)
    db.flush()
    return summary


def active_equipped_titles(db: Session, user_ids: list[str], now: datetime | None = None) -> dict[str, dict]:
    """Return the one active, equipped title per user for leaderboard rows."""
    if not user_ids:
        return {}
    now = _now(now)
    rows = (
        db.query(EquippedTitle.user_id, EquippedTitle.title_id, UserTitle.expires_at, UserTitle.season_id)
        .join(
            UserTitle,
            (UserTitle.user_id == EquippedTitle.user_id)
            & (UserTitle.title_id == EquippedTitle.title_id),
        )
        .filter(
            EquippedTitle.user_id.in_(user_ids),
            or_(UserTitle.expires_at.is_(None), UserTitle.expires_at > now),
        )
        .all()
    )
    synthetic_awards = {
        (row.user_id, row.title_id, row.season_id or "")
        for row in (
            db.query(
                TitleAwardEvent.user_id,
                TitleAwardEvent.title_id,
                TitleAwardEvent.season_id,
            )
            .filter(
                TitleAwardEvent.user_id.in_(user_ids),
                TitleAwardEvent.reason == "synthetic_seed",
            )
            .all()
        )
    }
    result: dict[str, dict] = {}
    season_ids = {row.season_id for row in rows if row.season_id}
    seasons = {
        season.id: season
        for season in db.query(Season).filter(Season.id.in_(season_ids)).all()
    } if season_ids else {}
    for user_id, title_id, expires_at, season_id in rows:
        if user_id in result:
            continue
        data = catalog_title(title_id, seasons.get(season_id))
        data["expires_at"] = expires_at.isoformat() if expires_at else None
        data["season_id"] = season_id
        data["is_synthetic"] = (user_id, title_id, season_id or "") in synthetic_awards
        result[user_id] = data
    return result


def title_catalog(db: Session, user: User | None = None, now: datetime | None = None) -> list[dict]:
    """Every available design with this user's ownership/equipment state."""
    now = _now(now)
    seasons = db.query(Season).order_by(Season.season_number.desc()).limit(24).all()
    entries: list[dict] = []
    for title_id in ("global_rank1", "global_rank2", "global_rank3", "mythical"):
        entries.append(catalog_title(title_id))
    for season in seasons:
        entries.append(catalog_title(f"season_global_rank1_{season.season_number}", season))
        for suffix in ("rank1", "rank2", "rank3", "top10"):
            entries.append(catalog_title(f"global_s{season.season_number}_{suffix}", season))

    owned_rows = []
    equipped_id = None
    if user is not None:
        owned_rows = db.query(UserTitle).filter(UserTitle.user_id == user.id).all()
        equipped = db.get(EquippedTitle, user.id)
        equipped_id = equipped.title_id if equipped else None
    synthetic_awards = {
        (row.title_id, row.season_id or "")
        for row in (
            db.query(TitleAwardEvent.title_id, TitleAwardEvent.season_id)
            .filter(
                TitleAwardEvent.user_id == user.id,
                TitleAwardEvent.reason == "synthetic_seed",
            )
            .all()
        )
    } if user is not None else set()
    owned = {(row.title_id, row.season_id or ""): row for row in owned_rows}

    result: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for entry in entries:
        key = (entry["title_id"], entry.get("season_id") or "")
        if key in seen:
            continue
        seen.add(key)
        row = owned.get(key)
        data = dict(entry)
        data["is_synthetic"] = key in synthetic_awards
        data["owned"] = row is not None
        data["expired"] = bool(row and row.expires_at is not None and row.expires_at <= now)
        data["expires_at"] = row.expires_at.isoformat() if row and row.expires_at else None
        data["earned_at"] = row.earned_at.isoformat() if row else None
        data["last_verified_at"] = row.last_verified_at.isoformat() if row and row.last_verified_at else None
        data["renewed_at"] = row.renewed_at.isoformat() if row and row.renewed_at else None
        data["equipped"] = bool(equipped_id and equipped_id == entry["title_id"] and not data["expired"])
        result.append(data)

    # Historical awards whose definition is no longer in the current catalogue
    # still belong in the player's history.
    for row in owned_rows:
        key = (row.title_id, row.season_id or "")
        if key in seen:
            continue
        seen.add(key)
        season = db.get(Season, row.season_id) if row.season_id else None
        data = catalog_title(row.title_id, season)
        data.update(
            {
                "is_synthetic": key in synthetic_awards,
                "owned": True,
                "expired": bool(row.expires_at is not None and row.expires_at <= now),
                "expires_at": row.expires_at.isoformat() if row.expires_at else None,
                "earned_at": row.earned_at.isoformat(),
                "last_verified_at": row.last_verified_at.isoformat() if row.last_verified_at else None,
                "renewed_at": row.renewed_at.isoformat() if row.renewed_at else None,
                "equipped": bool(equipped_id and equipped_id == row.title_id),
            }
        )
        result.append(data)
    return result


def owned_active_title_ids(db: Session, user_id: str, now: datetime | None = None) -> set[str]:
    now = _now(now)
    rows = (
        db.query(UserTitle.title_id)
        .filter(
            UserTitle.user_id == user_id,
            or_(UserTitle.expires_at.is_(None), UserTitle.expires_at > now),
        )
        .all()
    )
    return {row[0] for row in rows}
