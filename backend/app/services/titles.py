"""Trusted title catalogue, verified daily snapshots, awards, and progress.

Ranking is computed from persisted, valid leaderboard results on the server.
Client-submitted rank claims are never accepted. Day boundaries are UTC
calendar days. A snapshot is written for a *completed* day (the previous UTC
day) from the data that existed before that day ended, so a day only counts
once it has fully elapsed. No snapshot means no verified day: gaps are never
bridged or reconstructed.

Global No. 1/2/3 require seven consecutive verified days at the rank and are
re-verified every seven days. S1 Global No. 1 requires seven consecutive
verified days at #1 in one season and stays active for 30 days from the award.
Completed-season champion and podium titles require 7 consecutive days at the
rank, 15 verified top-10 days, and the exact finishing rank.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models import (
    DailyLeaderboardSnapshot,
    EquippedTitle,
    LeaderboardEntry,
    Season,
    SeasonFinalStanding,
    TestResult,
    SeasonCoordinator,
    TitleAwardEvent,
    User,
    UserTitle,
)
from app.services import ranking_history
from app.services.ranking_history import (
    consecutive_run_ending,
    longest_consecutive_run,
    parse_day,
)
from app.services.season import (
    ensure_current_season,
    get_current_season,
    season_for_date,
)
from app.services.title_awards import (
    SEASON_HOLD_DAYS,
    SEASON_TOP10_DAYS,
    award_season_global1,
    ensure_title,
)

SNAPSHOT_DURATIONS = (15, 30, 60, 120, 300)
SNAPSHOT_SIZE = 10
GLOBAL_HOLD_DAYS = 7
WEEKLY_VERIFICATION_DAYS = 7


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
            "description": "Hold Global Rank #1 for 7 consecutive verified days. Re-verified every 7 days while you keep the position.",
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
            "description": f"Hold Global Rank #{place} for 7 consecutive verified days. Re-verified every 7 days while you keep the position.",
            "category": "leaderboard",
            "rarity": "epic",
            "tier": title_id,
            "color": "#c084fc",
            "secondary_color": "#8b5cf6",
            "glow": "rgba(168,85,247,0.5)",
            "animation": "purple-shine",
            "expires_in_days": 7,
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
            "description": "Hold Global Rank #1 for 7 consecutive verified days in one season. Active for 30 days from the award date.",
            "category": "seasonal",
            "rarity": "seasonal",
            "tier": "season_global_rank1",
            "color": "#ff3b4e",
            "secondary_color": "#ff8a9a",
            "glow": "rgba(255,59,78,0.55)",
            "animation": "seasonal-shine",
            "expires_in_days": 30,
            "season_id": season.id if season else None,
            "season_number": season_number,
        }
    if title_id.startswith("global_s") and title_id.endswith("_rank1"):
        number = title_id.removeprefix("global_s").removesuffix("_rank1")
        season_number = int(number) if number.isdigit() else (season.season_number if season else None)
        return {
            "title_id": title_id,
            "name": f"S{season_number} Global Champion" if season_number else "Global Champion",
            "description": "Hold Global Rank #1 for 7 consecutive days and stay in the Top 10 for 15 days of a season, then finish the season at #1.",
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
            "description": "Hold Global Rank #2 for 7 consecutive days and stay in the Top 10 for 15 days of a season, then finish the season at #2.",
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
            "description": "Hold Global Rank #3 for 7 consecutive days and stay in the Top 10 for 15 days of a season, then finish the season at #3.",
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
            "description": "Reach the top 10 of a completed season leaderboard.",
            "category": "seasonal",
            "rarity": "rare",
            "tier": "season_top10",
            "color": "#5eead4",
            "secondary_color": "#2dd4bf",
            "glow": "transparent",
            "animation": "none",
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


def _board_rows(db: Session, board: dict, limit: int = SNAPSHOT_SIZE, before: datetime | None = None):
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
    if before is not None:
        human_only.append(LeaderboardEntry.result_date < before)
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


def ensure_daily_snapshots(
    db: Session, now: datetime | None = None, day: date | None = None
) -> int:
    """Write the verified snapshot for the most recent completed UTC day.

    The ranking is reconstructed as of the day's end from persisted results
    that existed before midnight UTC. Only the previous day is written; a gap
    in service leaves a gap in history instead of fabricating a day.
    """
    now = _now(now)
    target = day or (now.date() - timedelta(days=1))
    if target >= now.date():
        return 0
    day_end = datetime.combine(target + timedelta(days=1), time.min, tzinfo=timezone.utc)
    season = season_for_date(db, day_end - timedelta(seconds=1))
    _lock_coordinator(db)

    created = 0
    for board in _boards():
        exists = (
            db.query(DailyLeaderboardSnapshot.id)
            .filter(
                DailyLeaderboardSnapshot.snapshot_date == target.isoformat(),
                DailyLeaderboardSnapshot.board_key == board["board_key"],
            )
            .first()
        )
        if exists is not None:
            continue
        rows = _board_rows(db, board, before=day_end)
        for rank, (entry, avatar_url) in enumerate(rows, start=1):
            db.add(
                DailyLeaderboardSnapshot(
                    snapshot_date=target.isoformat(),
                    board_key=board["board_key"],
                    mode=board["mode"],
                    duration_seconds=board["duration_seconds"],
                    word_count=board["word_count"],
                    language=None,
                    season_id=season.id if season else None,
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


def _held_rank_on(db: Session, user_id: str, day: date, rank: int) -> bool:
    return (
        db.query(DailyLeaderboardSnapshot.id)
        .filter(
            DailyLeaderboardSnapshot.snapshot_date == day.isoformat(),
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.user_id == user_id,
            DailyLeaderboardSnapshot.rank == rank,
        )
        .first()
        is not None
    )


def _evaluate_global_titles(db: Session, now: datetime, summary: dict) -> None:
    """Weekly checks for Global No. 1/2/3.

    A first award needs seven complete consecutive days at the exact rank.
    An active title is checked every seven days: it is renewed when the player
    held the rank on the last completed day before the checkpoint, otherwise it
    expires at that checkpoint. Titles earned under the old rules keep their
    existing expiry (or stay permanent when they had none).
    """
    today = now.date()
    completed_days = ranking_history.snapshot_days(db, board_key="overall")
    window = [today - timedelta(days=offset) for offset in range(1, GLOBAL_HOLD_DAYS + 1)]
    window_iso = [day.isoformat() for day in window]

    for rank in (1, 2, 3):
        title_id = f"global_rank{rank}"

        owners = (
            db.query(UserTitle)
            .filter(UserTitle.title_id == title_id, UserTitle.season_id.is_(None))
            .all()
        )
        for owned in owners:
            if owned.expires_at is None:
                # Grandfathered permanent award from the previous rules.
                continue
            if owned.last_verified_at is None:
                owned.last_verified_at = now
                continue
            due = owned.last_verified_at + timedelta(days=WEEKLY_VERIFICATION_DAYS)
            if now < due:
                continue
            checkpoint_day = due.date() - timedelta(days=1)
            held = _held_rank_on(db, owned.user_id, checkpoint_day, rank)
            owned.last_verified_at = now
            if held:
                owned.renewed_at = now
                owned.expires_at = now + timedelta(days=WEEKLY_VERIFICATION_DAYS)
                summary["renewed"] += 1
            else:
                owned.expires_at = now
                summary["expired"] += 1

        if not all(day in completed_days for day in window):
            continue

        rows = (
            db.query(
                DailyLeaderboardSnapshot.user_id,
                DailyLeaderboardSnapshot.snapshot_date,
            )
            .filter(
                DailyLeaderboardSnapshot.board_key == "overall",
                DailyLeaderboardSnapshot.rank == rank,
                DailyLeaderboardSnapshot.snapshot_date.in_(window_iso),
            )
            .all()
        )
        held_days: dict[str, set[date]] = defaultdict(set)
        for user_id, raw_day in rows:
            held_days[user_id].add(parse_day(raw_day))

        for user_id, days in held_days.items():
            if not ranking_history.holds_full_window(days, today - timedelta(days=1), GLOBAL_HOLD_DAYS):
                continue
            owned = _owned_title(db, user_id, title_id, None)
            if owned is not None:
                if owned.expires_at is None:
                    continue
                if owned.expires_at > now:
                    continue
            user = db.get(User, user_id)
            if user is None:
                continue
            newly, renewed = _award_title(
                db,
                user,
                title_id,
                now,
                None,
                f"all_time_rank{rank}",
                (today - timedelta(days=1)).isoformat(),
                WEEKLY_VERIFICATION_DAYS,
            )
            summary["awarded"] += int(newly)
            summary["renewed"] += int(renewed)


def _evaluate_mythical(db: Session, now: datetime, summary: dict) -> None:
    """Mythical is unchanged: first place on any individual duration board."""
    for duration in SNAPSHOT_DURATIONS:
        board = {
            "board_key": f"time_{duration}",
            "mode": "time",
            "duration_seconds": duration,
            "word_count": None,
        }
        rows = _board_rows(db, board, limit=1)
        if not rows:
            continue
        entry, _avatar = rows[0]
        user = db.get(User, entry.user_id)
        if user is None:
            continue
        newly, _ = _award_title(
            db,
            user,
            "mythical",
            now,
            None,
            "duration_rank1",
            now.date().isoformat(),
            None,
        )
        summary["awarded"] += int(newly)


def evaluate_titles(db: Session, now: datetime | None = None) -> dict:
    """Snapshot the last completed day and apply every server-side title rule."""
    now = _now(now)
    snapshot_date = now.date().isoformat()
    ensure_current_season(db, now)
    ensure_daily_snapshots(db, now)
    summary = {
        "awarded": 0,
        "renewed": 0,
        "expired": 0,
        "seasonal": 0,
        "snapshot_date": snapshot_date,
    }

    _evaluate_global_titles(db, now, summary)
    _evaluate_mythical(db, now, summary)

    current = get_current_season(db, now)
    if current is not None:
        awarded = award_season_global1(db, current, now)
        summary["awarded"] += awarded
        summary["seasonal"] += awarded

    # A title that has expired cannot stay displayed. Removing the equipped
    # row is safe: ownership and its earning timestamps remain in user_titles.
    # One set-based statement keeps this cheap on a busy leaderboard read.
    active_ownership = (
        db.query(UserTitle.id)
        .filter(
            UserTitle.user_id == EquippedTitle.user_id,
            UserTitle.title_id == EquippedTitle.title_id,
            or_(UserTitle.expires_at.is_(None), UserTitle.expires_at > now),
        )
        .exists()
    )
    db.query(EquippedTitle).filter(~active_ownership).delete(synchronize_session=False)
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


def _requirement(
    key: str,
    label: str,
    status: str,
    detail: str,
    progress: int | None = None,
    target: int | None = None,
) -> dict:
    return {
        "key": key,
        "label": label,
        "status": status,
        "completed": status == "completed",
        "progress": progress,
        "target": target,
        "detail": detail,
    }


def _entry_progress(
    title_id: str,
    entry: dict,
    owned: UserTitle | None,
    history: dict,
    now: datetime,
) -> dict:
    yesterday: date = history["completed"]
    active = owned is not None and is_active(owned.expires_at, now)
    requirements: list[dict] = []
    next_check_at: str | None = None
    next_check_label: str | None = None
    season_status: str | None = None

    if title_id in ("global_rank1", "global_rank2", "global_rank3"):
        rank = int(title_id[-1])
        days = {day for day, held in history["rank_days"].items() if held == rank}
        streak = consecutive_run_ending(days, yesterday)
        if active:
            status = "completed"
            detail = f"Title active. Verified through {yesterday.isoformat()}."
            progress = GLOBAL_HOLD_DAYS
        else:
            progress = min(streak, GLOBAL_HOLD_DAYS)
            status = "in_progress"
            detail = f"{streak} of {GLOBAL_HOLD_DAYS} consecutive verified days at Global #{rank}."
            if streak >= GLOBAL_HOLD_DAYS:
                detail = "All 7 verified days are complete; the server will award the title on its next pass."
            elif owned is not None:
                detail = f"Title expired. {streak} of {GLOBAL_HOLD_DAYS} consecutive verified days at Global #{rank}."
        requirements.append(
            _requirement(
                f"hold_rank_{rank}",
                f"Hold Global Rank #{rank} for 7 consecutive days",
                status,
                detail,
                progress,
                GLOBAL_HOLD_DAYS,
            )
        )
        if active and owned is not None and owned.expires_at is not None:
            next_check_at = owned.expires_at.isoformat()
            next_check_label = "Next verification"
        elif streak >= GLOBAL_HOLD_DAYS:
            next_check_at = now.isoformat()
            next_check_label = "Award pending"
        else:
            earliest = datetime.combine(
                now.date() + timedelta(days=GLOBAL_HOLD_DAYS - streak),
                time.min,
                tzinfo=timezone.utc,
            )
            next_check_at = earliest.isoformat()
            next_check_label = "Earliest award"

    elif title_id == "mythical":
        status = "completed" if active else "in_progress"
        requirements.append(
            _requirement(
                "duration_first",
                "Finish first on any individual duration leaderboard",
                status,
                "Verified on a 15s, 30s, 60s, 120s, or 300s leaderboard."
                if active
                else "No first-place finish on a duration leaderboard yet.",
                1 if active else 0,
                1,
            )
        )

    elif title_id.startswith("season_global_rank1_"):
        season = entry.get("season_obj")
        season_id = entry.get("season_id")
        stats = history["season_stats"].get(season_id or "", {})
        runs = stats.get("runs", {})
        run = runs.get(1, 0)
        completed_season = bool(season and (season.status == "completed" or season.end_at <= now))
        covered = history["season_coverage"].get(season_id or "", 0) > 0
        if active:
            status = "completed"
            detail = f"7 verified days at Global #1 completed. Expires {owned.expires_at.date().isoformat()}." if owned and owned.expires_at else "7 verified days at Global #1 completed."
            progress = 7
        elif run >= 7:
            status = "completed"
            detail = "7 verified days at Global #1 completed; the award is applied at the season check."
            progress = 7
        elif completed_season and not covered:
            status = "unverified"
            detail = "No verified ranking days were recorded for this season."
            progress = 0
        elif completed_season:
            status = "failed"
            detail = f"The season ended with {run} of 7 consecutive verified days at Global #1."
            progress = run
        else:
            status = "in_progress"
            detail = f"{run} of 7 consecutive verified days at Global #1 this season."
            progress = run
        requirements.append(
            _requirement(
                "season_hold_1",
                "Hold Global Rank #1 for 7 consecutive verified days in the season",
                status,
                detail,
                min(progress, 7),
                7,
            )
        )
        if active and owned is not None and owned.expires_at is not None:
            next_check_at = owned.expires_at.isoformat()
            next_check_label = "Expires"
        if completed_season:
            season_status = "completed"

    else:
        season = entry.get("season_obj")
        season_id = entry.get("season_id")
        stats = history["season_stats"].get(season_id or "", {})
        runs = stats.get("runs", {})
        top10_days = stats.get("top10_days", 0)
        covered = history["season_coverage"].get(season_id or "", 0) > 0
        completed_season = bool(season and (season.status == "completed" or season.end_at <= now))
        final_rank = history["final_ranks"].get(season_id or "")
        standings_exist = history["standings_seasons"].get(season_id or False)
        season_status = "completed" if completed_season else "active"

        if title_id.endswith("_top10"):
            if final_rank is not None:
                status = "completed" if final_rank <= 10 else "failed"
                detail = f"Finished the season at Global #{final_rank}."
            elif completed_season and standings_exist:
                status = "failed"
                detail = "Finished outside the global top 10."
            elif completed_season:
                status = "unverified"
                detail = "No stored final standings are available for this season."
            else:
                status = "pending"
                detail = f"Final rank is recorded when the season ends on {season.end_at.date().isoformat()}."
            requirements.append(
                _requirement("season_top10", "Finish the season in the Global Top 10", status, detail)
            )
            if status == "pending" and season is not None:
                next_check_at = season.end_at.isoformat()
                next_check_label = "Season ends"
        else:
            target_rank = int(title_id[-1])
            run = runs.get(target_rank, 0)
            hold_status = (
                "completed"
                if run >= SEASON_HOLD_DAYS
                else "failed"
                if completed_season
                else "unverified"
                if not covered
                else "in_progress"
            )
            hold_detail = (
                f"7 consecutive verified days at Global #{target_rank}."
                if run >= SEASON_HOLD_DAYS
                else f"{run} of 7 consecutive verified days at Global #{target_rank}."
            )
            if hold_status == "unverified":
                hold_detail = "No verified ranking days were recorded for this season."
            requirements.append(
                _requirement(
                    f"season_hold_{target_rank}",
                    f"Hold Global Rank #{target_rank} for 7 consecutive days",
                    hold_status,
                    hold_detail,
                    min(run, SEASON_HOLD_DAYS),
                    SEASON_HOLD_DAYS,
                )
            )

            top10_status = (
                "completed"
                if top10_days >= SEASON_TOP10_DAYS
                else "failed"
                if completed_season
                else "unverified"
                if not covered
                else "in_progress"
            )
            top10_detail = (
                f"{top10_days} of {SEASON_TOP10_DAYS} verified days inside the Global Top 10."
                if top10_status == "in_progress"
                else f"15 verified days inside the Global Top 10."
                if top10_status == "completed"
                else f"Only {top10_days} verified days inside the Global Top 10."
            )
            if top10_status == "unverified":
                top10_detail = "No verified ranking days were recorded for this season."
            requirements.append(
                _requirement(
                    "season_top10_days",
                    f"Remain in the Global Top 10 for {SEASON_TOP10_DAYS} days",
                    top10_status,
                    top10_detail,
                    min(top10_days, SEASON_TOP10_DAYS),
                    SEASON_TOP10_DAYS,
                )
            )

            if final_rank is not None:
                finish_status = "completed" if final_rank == target_rank else "failed"
                finish_detail = f"Finished the season at Global #{final_rank}."
            elif completed_season and standings_exist:
                finish_status = "failed"
                finish_detail = "Finished outside the recorded final standings."
            elif completed_season:
                finish_status = "unverified"
                finish_detail = "No stored final standings are available for this season."
            else:
                finish_status = "pending"
                finish_detail = f"Final rank is recorded when the season ends on {season.end_at.date().isoformat()}."
            requirements.append(
                _requirement(
                    f"season_finish_{target_rank}",
                    f"Finish the season at Global Rank #{target_rank}",
                    finish_status,
                    finish_detail,
                )
            )
            if finish_status == "pending" and season is not None:
                next_check_at = season.end_at.isoformat()
                next_check_label = "Season ends"

    completed = sum(1 for requirement in requirements if requirement["completed"])
    return {
        "requirements": requirements,
        "progress_completed": completed,
        "progress_total": len(requirements),
        "next_check_at": next_check_at,
        "next_check_label": next_check_label,
        "season_status": season_status,
    }


def _history_for_user(db: Session, user: User, seasons: list[Season], now: datetime) -> dict:
    rows = (
        db.query(
            DailyLeaderboardSnapshot.snapshot_date,
            DailyLeaderboardSnapshot.season_id,
            DailyLeaderboardSnapshot.rank,
        )
        .filter(
            DailyLeaderboardSnapshot.board_key == "overall",
            DailyLeaderboardSnapshot.user_id == user.id,
        )
        .all()
    )
    rank_days: dict[date, int] = {}
    season_stats: dict[str, dict] = {}
    for raw_day, season_id, rank in rows:
        day = parse_day(raw_day)
        rank_days[day] = rank
        if season_id:
            bucket = season_stats.setdefault(
                season_id, {"days": {}, "top10_days": 0, "runs": {}}
            )
            bucket["days"][day] = rank
    for bucket in season_stats.values():
        bucket["top10_days"] = len(bucket["days"])
        runs: dict[int, int] = {}
        for target in (1, 2, 3):
            runs[target] = longest_consecutive_run(
                day for day, rank in bucket["days"].items() if rank == target
            )
        bucket["runs"] = runs

    season_ids = [season.id for season in seasons]
    coverage = ranking_history.season_snapshot_days(db, season_ids)
    standings_seasons = {
        row[0]
        for row in db.query(SeasonFinalStanding.season_id)
        .filter(SeasonFinalStanding.season_id.in_(season_ids))
        .distinct()
        .all()
    } if season_ids else set()
    final_ranks = {
        row.season_id: row.rank
        for row in db.query(SeasonFinalStanding)
        .filter(
            SeasonFinalStanding.season_id.in_(season_ids),
            SeasonFinalStanding.user_id == user.id,
        )
        .all()
    } if season_ids else {}

    return {
        "completed": ranking_history.completed_day(now),
        "rank_days": rank_days,
        "season_stats": season_stats,
        "season_coverage": coverage,
        "standings_seasons": {season_id: True for season_id in standings_seasons},
        "final_ranks": final_ranks,
    }


def title_catalog(db: Session, user: User | None = None, now: datetime | None = None) -> list[dict]:
    """Every available design with this user's ownership, equipment, and progress."""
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
    history = None
    if user is not None:
        owned_rows = db.query(UserTitle).filter(UserTitle.user_id == user.id).all()
        equipped = db.get(EquippedTitle, user.id)
        equipped_id = equipped.title_id if equipped else None
        history = _history_for_user(db, user, seasons, now)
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
    seasons_by_id = {season.id: season for season in seasons}

    result: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for entry in entries:
        key = (entry["title_id"], entry.get("season_id") or "")
        if key in seen:
            continue
        seen.add(key)
        row = owned.get(key)
        data = dict(entry)
        data["season_obj"] = seasons_by_id.get(entry.get("season_id") or "")
        data["is_synthetic"] = key in synthetic_awards
        data["owned"] = row is not None
        data["expired"] = bool(row and row.expires_at is not None and row.expires_at <= now)
        data["expires_at"] = row.expires_at.isoformat() if row and row.expires_at else None
        data["earned_at"] = row.earned_at.isoformat() if row else None
        data["last_verified_at"] = row.last_verified_at.isoformat() if row and row.last_verified_at else None
        data["renewed_at"] = row.renewed_at.isoformat() if row and row.renewed_at else None
        data["equipped"] = bool(equipped_id and equipped_id == entry["title_id"] and not data["expired"])
        if history is not None:
            data.update(_entry_progress(entry["title_id"], data, row, history, now))
        else:
            data.update(
                {
                    "requirements": [],
                    "progress_completed": 0,
                    "progress_total": 0,
                    "next_check_at": None,
                    "next_check_label": None,
                    "season_status": None,
                }
            )
        data.pop("season_obj", None)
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
                "equipped": bool(equipped_id and equipped_id == row.title_id and not (row.expires_at and row.expires_at <= now)),
                "requirements": [],
                "progress_completed": 0,
                "progress_total": 0,
                "next_check_at": None,
                "next_check_label": None,
                "season_status": season.status if season else None,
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


def run_title_maintenance(now: datetime | None = None) -> dict:
    """One scheduled maintenance pass, committed independently of any request."""
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        summary = evaluate_titles(db, now)
        db.commit()
        return summary
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()