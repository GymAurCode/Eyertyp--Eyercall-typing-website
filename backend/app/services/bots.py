"""Controlled AI leaderboard opponents.

Bots live in ``bot_profiles`` and write only ``leaderboard_entries`` rows with
``bot_id`` set. They never get a user account, password, test result, personal
best, achievement, prestige record, or seasonal title. Score changes are
deterministic for a refresh window and persisted, so refreshing the page does
not reroll the board.
"""

from __future__ import annotations

import base64
import hashlib
import html
import logging
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import BotProfile, LeaderboardEntry, User
from app.services.season import get_current_season

settings = get_settings()
logger = logging.getLogger("typeforge")

BOT_MIN_WPM = 22.0
# The old 80 WPM ceiling made every elite bot collide on exactly 80 and the
# dedupe pass then produced a suspicious run of 80.0, 79.9, 79.8 ... Values are
# now free to land anywhere in this band, so each refresh reads as real speed
# variation instead of one clipped plateau.
BOT_MAX_WPM = 118.0
BOT_VARIATION_WPM = 9.0

# (username, bot title, skill, base 60s WPM, base accuracy, colour pair)
BOT_SPECS = [
    ("AveryLane", "Circuit Rookie", "beginner", 30.0, 94.6, ("#5b7f95", "#243447")),
    ("MayaBrooks", "Circuit Rookie", "beginner", 32.0, 95.3, ("#6f8f6a", "#2d3b2a")),
    ("NoahReed", "Circuit Rookie", "beginner", 34.0, 95.9, ("#a47b67", "#3d2b28")),
    ("IslaCarter", "Circuit Rookie", "beginner", 36.0, 95.7, ("#b2925d", "#3c3021")),
    ("EliMorgan", "Key Apprentice", "developing", 38.0, 96.4, ("#4f78b8", "#1f2c49")),
    ("NoraHayes", "Key Apprentice", "developing", 40.0, 96.8, ("#7c6aa8", "#2e2747")),
    ("LucaBennett", "Key Apprentice", "developing", 42.0, 97.0, ("#b58c5a", "#3f3020")),
    ("ZoeFoster", "Key Apprentice", "developing", 44.0, 96.6, ("#5e8f82", "#233b36")),
    ("OwenParker", "Pace Keeper", "intermediate", 46.0, 97.4, ("#c08a4e", "#402b18")),
    ("AriaCollins", "Pace Keeper", "intermediate", 48.0, 97.8, ("#6a93a8", "#223845")),
    ("TheoMurphy", "Pace Keeper", "intermediate", 50.0, 98.0, ("#4d9c9a", "#1c3a3a")),
    ("LenaRivers", "Pace Keeper", "intermediate", 52.0, 97.6, ("#5c86b5", "#24364c")),
    ("FinnHarper", "Pace Keeper", "intermediate", 54.0, 98.2, ("#9b7f5e", "#352b20")),
    ("MilaSutton", "Pace Keeper", "intermediate", 56.0, 98.0, ("#8b6fa8", "#32283f")),
    ("KaiWells", "Tempo Specialist", "advanced", 58.0, 98.4, ("#607f8e", "#24343b")),
    ("RubyGrayson", "Tempo Specialist", "advanced", 60.0, 98.1, ("#5676a6", "#202d45")),
    ("EzraCole", "Tempo Specialist", "advanced", 62.0, 98.6, ("#4e8a83", "#1e3634")),
    ("IvyBaker", "Tempo Specialist", "advanced", 64.0, 98.3, ("#a9804d", "#382a18")),
    ("LeoTurner", "Tempo Specialist", "advanced", 66.0, 98.7, ("#6e687e", "#292631")),
    ("EdenClark", "Velocity Unit", "expert", 68.0, 98.9, ("#5e829c", "#22313c")),
    ("MiloWright", "Velocity Unit", "expert", 70.0, 98.5, ("#a9614c", "#3a211b")),
    ("ClaraEllis", "Velocity Unit", "expert", 72.0, 99.0, ("#b28a45", "#3c2d16")),
    ("SamiraPrice", "Velocity Unit", "expert", 74.0, 98.8, ("#58748f", "#202b36")),
    ("JonahBlake", "Velocity Unit", "expert", 76.0, 99.1, ("#4e8995", "#1d3439")),
    ("FreyaDawson", "Apex Circuit", "elite", 78.0, 99.2, ("#a7646f", "#3b2026")),
    ("EllisRowe", "Apex Circuit", "elite", 80.0, 99.0, ("#6e7d9a", "#252c3a")),
]

LEGACY_BOT_NAMES = {
    "AveryLane": "QuietKey",
    "MayaBrooks": "MossType",
    "NoahReed": "TillyKeys",
    "IslaCarter": "BrassWren",
    "EliMorgan": "CobaltJay",
    "NoraHayes": "SlowOrbit",
    "LucaBennett": "PaperTiger",
    "ZoeFoster": "CedarPing",
    "OwenParker": "AmberDash",
    "AriaCollins": "MiloAce",
    "TheoMurphy": "NeonBadger",
    "LenaRivers": "RiverFable",
    "FinnHarper": "AtlasQuill",
    "MilaSutton": "KiteSyntax",
    "KaiWells": "NorthPebble",
    "RubyGrayson": "VectorVale",
    "EzraCole": "EchoMarlin",
    "IvyBaker": "LumenFork",
    "LeoTurner": "SableDrift",
    "EdenClark": "QuartzHarbor",
    "MiloWright": "RapidCinder",
    "ClaraEllis": "SolarMetric",
    "SamiraPrice": "NullPilot",
    "JonahBlake": "AuroraShift",
    "FreyaDawson": "VelocityFox",
    "EllisRowe": "TerminalSage",
}

# Sustained speed drops over longer tests; short bursts run a little hotter.
DURATION_PROFILES = {
    15: (1.12, -0.20, 3.0),
    30: (1.06, -0.12, 2.5),
    60: (1.00, 0.00, 2.2),
    120: (0.94, 0.08, 2.4),
    300: (0.86, 0.12, 2.8),
}

BOT_LANGUAGES = ("en",)


def _now(value: datetime | None = None) -> datetime:
    value = value or datetime.now(timezone.utc)
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _avatar(username: str, colours: tuple[str, str]) -> str:
    primary, secondary = colours
    initial = html.escape(username[:1].upper())
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{primary}"/><stop offset="1" stop-color="{secondary}"/>'
        '</linearGradient></defs>'
        '<rect width="96" height="96" rx="24" fill="url(#g)"/>'
        '<circle cx="48" cy="34" r="17" fill="#f4efe6" opacity=".92"/>'
        '<rect x="30" y="47" width="36" height="25" rx="9" fill="#f4efe6" opacity=".95"/>'
        '<circle cx="41" cy="59" r="3" fill="#26313a"/><circle cx="55" cy="59" r="3" fill="#26313a"/>'
        '<path d="M42 67h12" stroke="#26313a" stroke-width="2.5" stroke-linecap="round"/>'
        '<path d="M48 17v-7" stroke="#f4efe6" stroke-width="3" stroke-linecap="round"/>'
        f'<text x="48" y="90" text-anchor="middle" font-family="Arial" font-size="9" fill="#f4efe6" opacity=".8">{initial}</text>'
        "</svg>"
    )
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def _rng(bot: BotProfile, duration: int, now: datetime) -> random.Random:
    bucket = int(now.timestamp() // (settings.BOT_REFRESH_HOURS * 3600))
    seed = f"{bot.id}|{duration}|{bucket}"
    return random.Random(int(hashlib.sha256(seed.encode()).hexdigest()[:16], 16))


def _nearest_unused_wpm(proposed: float, used: set[float]) -> float:
    value = round(min(BOT_MAX_WPM, max(BOT_MIN_WPM, proposed)), 1)
    if value not in used:
        return value

    max_steps = int(round((BOT_MAX_WPM - BOT_MIN_WPM) * 10))
    for step in range(1, max_steps + 1):
        for candidate in (value + step / 10, value - step / 10):
            candidate = round(candidate, 1)
            if BOT_MIN_WPM <= candidate <= BOT_MAX_WPM and candidate not in used:
                return candidate
    return value


def _unique_wpm(db: Session, bot_id: str, duration: int, proposed: float) -> float:
    rows = (
        db.query(LeaderboardEntry.adjusted_wpm)
        .filter(
            LeaderboardEntry.mode == "time",
            LeaderboardEntry.duration_seconds == duration,
            LeaderboardEntry.word_count.is_(None),
            LeaderboardEntry.language == "en",
            LeaderboardEntry.punctuation.is_(False),
            LeaderboardEntry.numbers.is_(False),
            LeaderboardEntry.bot_id != bot_id,
        )
        .all()
    )
    used = {round(row[0], 1) for row in rows}
    return _nearest_unused_wpm(proposed, used)


def _dedupe_bot_scores(db: Session) -> None:
    """Keep bot WPM values unique within each board, including human rows."""
    rows = (
        db.query(LeaderboardEntry)
        .filter(LeaderboardEntry.mode == "time", LeaderboardEntry.word_count.is_(None))
        .order_by(
            LeaderboardEntry.duration_seconds.asc(),
            LeaderboardEntry.bot_id.is_(None).desc(),
            LeaderboardEntry.adjusted_wpm.asc(),
            LeaderboardEntry.id.asc(),
        )
        .all()
    )
    seen: dict[tuple[int | None, float], str] = {}
    for entry in rows:
        if entry.bot_id is None:
            key = (entry.duration_seconds, round(entry.adjusted_wpm, 1))
            seen.setdefault(key, entry.id)
            continue
        used = {
            wpm
            for duration, wpm in seen
            if duration == entry.duration_seconds
        }
        entry.adjusted_wpm = _nearest_unused_wpm(entry.adjusted_wpm, used)
        seen.setdefault((entry.duration_seconds, entry.adjusted_wpm), entry.id)


def ensure_bot_opponents(db: Session) -> list[BotProfile]:
    """Create or refresh the fixed AI roster without touching users."""
    profiles: list[BotProfile] = []
    for index, (username, title, skill, base_wpm, base_acc, colours) in enumerate(BOT_SPECS):
        bot = db.query(BotProfile).filter(BotProfile.username == username).first()
        if bot is None:
            legacy_name = LEGACY_BOT_NAMES.get(username)
            if legacy_name:
                bot = db.query(BotProfile).filter(BotProfile.username == legacy_name).first()
        # Never let an AI display name impersonate an existing human account.
        # Registration reserves bot names, so this only guards pre-existing data.
        human_conflict = (
            db.query(User.id)
            .filter(func.lower(User.username) == username.lower())
            .first()
        )
        if human_conflict is not None:
            if bot is not None:
                db.query(LeaderboardEntry).filter(LeaderboardEntry.bot_id == bot.id).delete(
                    synchronize_session=False
                )
                bot.is_active = False
            logger.warning("Skipping AI opponent %s: username belongs to a human account", username)
            continue
        if bot is None:
            bot = BotProfile(
                username=username,
                avatar_url=_avatar(username, colours),
                bot_title=title,
                skill_level=skill,
                base_wpm=base_wpm,
                base_accuracy=base_acc,
                tests_completed=45 + index * 13,
                is_active=True,
            )
            db.add(bot)
            db.flush()
        else:
            bot.username = username
            bot.avatar_url = _avatar(username, colours)
            bot.bot_title = title
            bot.skill_level = skill
            bot.base_wpm = base_wpm
            bot.base_accuracy = base_acc
            bot.is_active = True
        profiles.append(bot)
    db.commit()
    return profiles


def _score(
    bot: BotProfile,
    duration: int,
    now: datetime,
    previous_wpm: float | None,
    previous_accuracy: float | None,
) -> tuple[float, float]:
    factor, accuracy_offset, spread = DURATION_PROFILES[duration]
    rng = _rng(bot, duration, now)
    # Per-refresh jitter around the bot's own base, plus a small identity
    # offset so two bots with neighbouring bases never move in lockstep.
    identity_offset = rng.uniform(-2.5, 2.5)
    target_base = rng.uniform(
        max(BOT_MIN_WPM, bot.base_wpm - BOT_VARIATION_WPM + identity_offset),
        min(BOT_MAX_WPM, bot.base_wpm + BOT_VARIATION_WPM + identity_offset),
    )
    target_wpm = target_base * factor
    if previous_wpm is None:
        wpm = target_wpm + rng.gauss(0, spread)
    else:
        # Small mean-reverting drift, never a fresh random identity every refresh.
        wpm = previous_wpm * 0.62 + target_wpm * 0.38 + rng.gauss(0, spread * 0.55)
    low = max(BOT_MIN_WPM, target_wpm * 0.78)
    high = min(BOT_MAX_WPM, target_wpm * 1.17)
    wpm = max(low, min(high, wpm))

    target_accuracy = min(99.5, bot.base_accuracy + accuracy_offset)
    if previous_accuracy is None:
        accuracy = target_accuracy + rng.gauss(0, 0.30)
    else:
        accuracy = previous_accuracy * 0.68 + target_accuracy * 0.32 + rng.gauss(0, 0.16)
    accuracy = max(92.0, min(99.5, accuracy))
    return round(wpm, 1), round(accuracy, 2)


def refresh_bot_scores(db: Session, now: datetime | None = None, force: bool = False) -> int:
    """Persist a new deterministic score snapshot at most once per window."""
    now = _now(now)
    season = get_current_season(db, now)
    profiles = (
        db.query(BotProfile)
        .filter(BotProfile.is_active.is_(True))
        .order_by(BotProfile.username.asc())
        .with_for_update()
        .all()
    )
    if not profiles:
        return 0

    latest = max((bot.last_generated_at for bot in profiles if bot.last_generated_at), default=None)
    cutoff = now - timedelta(hours=settings.BOT_REFRESH_HOURS)
    if not force and latest is not None and latest >= cutoff:
        if season is not None:
            stale_season_entries = (
                db.query(LeaderboardEntry)
                .filter(
                    LeaderboardEntry.bot_id.in_([bot.id for bot in profiles]),
                    LeaderboardEntry.mode == "time",
                    or_(
                        LeaderboardEntry.season_id.is_(None),
                        LeaderboardEntry.season_id != season.id,
                        LeaderboardEntry.result_date < season.start_at,
                        LeaderboardEntry.result_date >= season.end_at,
                    ),
                )
                .all()
            )
            for entry in stale_season_entries:
                entry.season_id = season.id
                if entry.result_date < season.start_at or entry.result_date >= season.end_at:
                    entry.result_date = now
            if stale_season_entries:
                db.commit()
        return 0

    updated = 0
    for index, bot in enumerate(profiles):
        existing = {
            entry.duration_seconds: entry
            for entry in db.query(LeaderboardEntry)
            .filter(LeaderboardEntry.bot_id == bot.id, LeaderboardEntry.mode == "time")
            .all()
        }
        for duration in sorted(DURATION_PROFILES):
            entry = existing.get(duration)
            wpm, accuracy = _score(
                bot,
                duration,
                now,
                entry.adjusted_wpm if entry else None,
                entry.accuracy if entry else None,
            )
            wpm = _unique_wpm(db, bot.id, duration, wpm)
            result_date = now - timedelta(minutes=(index * 3 + duration // 15) % 55)
            if entry is None:
                entry = LeaderboardEntry(
                    user_id=None,
                    result_id=None,
                    bot_id=bot.id,
                    username=bot.username,
                    mode="time",
                    duration_seconds=duration,
                    word_count=None,
                    language="en",
                    punctuation=False,
                    numbers=False,
                    adjusted_wpm=wpm,
                    accuracy=accuracy,
                    result_date=result_date,
                    season_id=season.id if season else None,
                    reviewed=True,
                    flagged=False,
                )
                db.add(entry)
            else:
                entry.username = bot.username
                entry.adjusted_wpm = wpm
                entry.accuracy = accuracy
                entry.result_date = result_date
                entry.season_id = season.id if season else None
                entry.reviewed = True
                entry.flagged = False
            updated += 1
        bot.last_generated_at = now
        bot.last_active_at = now
        bot.tests_completed += index % 3
    db.flush()
    _dedupe_bot_scores(db)
    db.flush()
    db.commit()
    return updated


def maybe_refresh_bot_scores(db: Session, now: datetime | None = None) -> int:
    if not settings.ENABLE_BOT_OPPONENTS:
        return 0
    return refresh_bot_scores(db, now=now, force=False)


def bot_count(db: Session) -> int:
    return db.query(func.count(BotProfile.id)).filter(BotProfile.is_active.is_(True)).scalar() or 0