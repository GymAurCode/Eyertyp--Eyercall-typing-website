"""Achievement catalog + server-side unlock logic."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models import (
    Achievement,
    LeaderboardEntry,
    TestResult,
    TypingStatistic,
    UserAchievement,
    UserTitle,
)

ACHIEVEMENTS: list[dict] = [
    {"key": "first_test", "name": "First Steps", "description": "Complete your first typing test", "category": "general", "icon": "flag", "target_value": 1},
    {"key": "ten_tests", "name": "Getting Started", "description": "Complete 10 typing tests", "category": "general", "icon": "layers", "target_value": 10},
    {"key": "hundred_tests", "name": "Centurion", "description": "Complete 100 typing tests", "category": "general", "icon": "award", "target_value": 100},
    {"key": "wpm_50", "name": "Cruising Speed", "description": "Reach 50 WPM", "category": "speed", "icon": "gauge", "target_value": 50},
    {"key": "wpm_75", "name": "Fast Hands", "description": "Reach 75 WPM", "category": "speed", "icon": "zap", "target_value": 75},
    {"key": "wpm_100", "name": "Century", "description": "Reach 100 WPM", "category": "speed", "icon": "rocket", "target_value": 100},
    {"key": "wpm_120", "name": "Speed Demon", "description": "Reach 120 WPM", "category": "speed", "icon": "flame", "target_value": 120},
    {"key": "perfect_accuracy", "name": "Flawless", "description": "Complete a test with 100% accuracy", "category": "accuracy", "icon": "target", "target_value": 100},
    {"key": "top_100", "name": "Rising Star", "description": "Reach the top 100 on a global leaderboard", "category": "leaderboard", "icon": "trophy", "target_value": 100},
    {"key": "top_10", "name": "Elite", "description": "Reach the top 10 on a global leaderboard", "category": "leaderboard", "icon": "crown", "target_value": 10},
    {"key": "personal_best", "name": "New Heights", "description": "Set a new personal best", "category": "personal", "icon": "trending-up", "target_value": 1},
    {"key": "marathon", "name": "Marathoner", "description": "Type 10,000 characters total", "category": "general", "icon": "activity", "target_value": 10000},
    {"key": "title_global_rank1", "name": "Reigning Champion", "description": "Own the Global No. 1 title", "category": "titles", "icon": "crown", "target_value": 1},
    {"key": "title_global_rank2", "name": "Podium Threat", "description": "Own the Global No. 2 title", "category": "titles", "icon": "trophy", "target_value": 1},
    {"key": "title_global_rank3", "name": "Top Three", "description": "Own the Global No. 3 title", "category": "titles", "icon": "medal", "target_value": 1},
    {"key": "title_mythical", "name": "Mythical", "description": "Earn the Mythical title from a duration leaderboard", "category": "titles", "icon": "sparkles", "target_value": 1},
    {"key": "title_season_global_rank1", "name": "Season Sovereign", "description": "Earn an S# Global No. 1 title", "category": "seasonal", "icon": "star", "target_value": 1},
]


def ensure_achievement_catalog(db: Session) -> None:
    for item in ACHIEVEMENTS:
        exists = db.query(Achievement).filter(Achievement.key == item["key"]).first()
        if exists is None:
            db.add(Achievement(id=item["key"], **item))
    db.commit()


def get_catalog(db: Session) -> list[Achievement]:
    return db.query(Achievement).order_by(Achievement.created_at).all()


def get_unlocked_achievement_keys(
    db: Session,
    user_id: str,
    catalog: list[Achievement],
) -> set[str]:
    key_by_id = {achievement.id.rstrip(): achievement.key for achievement in catalog}
    unlocked_ids = (
        row[0]
        for row in db.query(UserAchievement.achievement_id)
        .filter(UserAchievement.user_id == user_id)
        .all()
    )
    return {
        key_by_id[achievement_id.rstrip()]
        for achievement_id in unlocked_ids
        if achievement_id.rstrip() in key_by_id
    }


def evaluate_achievements(
    db: Session,
    user_id: str,
    result: TestResult,
    is_new_personal_best: bool,
    leaderboard_rank: int | None,
) -> list[Achievement]:
    """Evaluate and unlock achievements for a freshly saved valid result."""
    catalog_rows = get_catalog(db)
    catalog = {achievement.key: achievement for achievement in catalog_rows}
    unlocked_keys = get_unlocked_achievement_keys(db, user_id, catalog_rows)

    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user_id).first()
    tests = stat.total_tests if stat else 1
    best_wpm = max(stat.best_wpm, result.adjusted_wpm) if stat else result.adjusted_wpm
    total_chars = (stat.total_chars if stat else 0) + result.correct_chars

    conditions: dict[str, bool] = {
        "first_test": tests >= 1,
        "ten_tests": tests >= 10,
        "hundred_tests": tests >= 100,
        "wpm_50": best_wpm >= 50,
        "wpm_75": best_wpm >= 75,
        "wpm_100": best_wpm >= 100,
        "wpm_120": best_wpm >= 120,
        "perfect_accuracy": result.accuracy >= 99.99 and result.incorrect_chars == 0,
        "top_100": leaderboard_rank is not None and leaderboard_rank <= 100,
        "top_10": leaderboard_rank is not None and leaderboard_rank <= 10,
        "personal_best": is_new_personal_best,
        "marathon": total_chars >= 10000,
    }

    newly: list[Achievement] = []
    for key, met in conditions.items():
        if met and key not in unlocked_keys:
            achievement = catalog.get(key)
            if achievement is None:
                continue
            db.add(
                UserAchievement(
                    user_id=user_id,
                    achievement_id=achievement.id,
                    unlocked_at=result.completed_at,
                )
            )
            newly.append(achievement)
    if newly:
        db.flush()
    return newly

def evaluate_title_achievements(db: Session, user_id: str, now: datetime) -> list[Achievement]:
    """Unlock title achievements from server-owned title records."""
    catalog_rows = get_catalog(db)
    catalog = {achievement.key: achievement for achievement in catalog_rows}
    unlocked_keys = get_unlocked_achievement_keys(db, user_id, catalog_rows)
    active = {
        row[0]
        for row in (
            db.query(UserTitle.title_id)
            .filter(
                UserTitle.user_id == user_id,
                or_(UserTitle.expires_at.is_(None), UserTitle.expires_at > now),
            )
            .all()
        )
    }
    season_owned = any(title.startswith("season_global_rank1_") for title in active)
    conditions = {
        "title_global_rank1": "global_rank1" in active,
        "title_global_rank2": "global_rank2" in active,
        "title_global_rank3": "global_rank3" in active,
        "title_mythical": "mythical" in active,
        "title_season_global_rank1": season_owned,
    }
    newly: list[Achievement] = []
    for key, met in conditions.items():
        if met and key not in unlocked_keys:
            achievement = catalog.get(key)
            if achievement is None:
                continue
            db.add(
                UserAchievement(
                    user_id=user_id,
                    achievement_id=achievement.id,
                    unlocked_at=now,
                )
            )
            newly.append(achievement)
    if newly:
        db.flush()
    return newly


def achievement_progress(db: Session, user_id: str, achievement: Achievement) -> float | None:
    """Current numeric progress where a measurable target exists."""
    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user_id).first()
    target = achievement.target_value
    if stat is None:
        return None
    if achievement.key in ("first_test", "ten_tests", "hundred_tests"):
        return float(min(stat.total_tests, target) if target else stat.total_tests)
    if achievement.key.startswith("wpm_"):
        return round(min(stat.best_wpm, target), 1) if target else round(stat.best_wpm, 1)
    if achievement.key == "perfect_accuracy":
        return round(min(stat.best_accuracy, 100.0), 1)
    if achievement.key == "marathon":
        return float(min(stat.total_chars, target) if target else stat.total_chars)
    return None
