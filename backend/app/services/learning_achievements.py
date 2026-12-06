"""Learning achievement evaluation. Uses the shared Achievement catalog but is
evaluated from learning data (lessons, key mastery, streaks, certificate)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import (
    Achievement,
    KeyMastery,
    LessonAttempt,
    User,
    UserAchievement,
    UserLearningProgress,
)
from app.services.achievements import get_unlocked_achievement_keys
from app.services.learning_course import get_config_value

LEARNING_ACHIEVEMENTS: list[dict] = [
    {"key": "first_lesson", "name": "First Lesson", "description": "Complete your first typing lesson", "category": "learning", "icon": "book-open", "target_value": 1},
    {"key": "home_row_master", "name": "Home Row Master", "description": "Master every home row key", "category": "learning", "icon": "home", "target_value": 8},
    {"key": "top_row_master", "name": "Top Row Master", "description": "Master every top row key", "category": "learning", "icon": "arrow-up", "target_value": 10},
    {"key": "bottom_row_master", "name": "Bottom Row Master", "description": "Master every bottom row key", "category": "learning", "icon": "arrow-down", "target_value": 10},
    {"key": "full_keyboard", "name": "Full Keyboard", "description": "Master every letter on the keyboard", "category": "learning", "icon": "layout", "target_value": 26},
    {"key": "punctuation_pro", "name": "Punctuation Pro", "description": "Master the punctuation keys", "category": "learning", "icon": "quote", "target_value": 10},
    {"key": "number_ninja", "name": "Number Ninja", "description": "Master the number row", "category": "learning", "icon": "hash", "target_value": 10},
    {"key": "learning_wpm_50", "name": "50 WPM Learner", "description": "Type 50 WPM in a lesson", "category": "learning", "icon": "gauge", "target_value": 50},
    {"key": "learning_wpm_75", "name": "75 WPM Learner", "description": "Type 75 WPM in a lesson", "category": "learning", "icon": "zap", "target_value": 75},
    {"key": "learning_wpm_100", "name": "100 WPM Learner", "description": "Type 100 WPM in a lesson", "category": "learning", "icon": "rocket", "target_value": 100},
    {"key": "learning_acc_95", "name": "95% Accuracy", "description": "Finish a lesson with 95% accuracy", "category": "learning", "icon": "target", "target_value": 95},
    {"key": "lessons_100", "name": "100 Lessons", "description": "Complete 100 lessons", "category": "learning", "icon": "layers", "target_value": 100},
    {"key": "streak_7", "name": "7 Day Streak", "description": "Practice for 7 days in a row", "category": "learning", "icon": "flame", "target_value": 7},
    {"key": "streak_30", "name": "30 Day Streak", "description": "Practice for 30 days in a row", "category": "learning", "icon": "flame", "target_value": 30},
    {"key": "typing_graduate", "name": "Typing Graduate", "description": "Earn the Typing Master Certificate", "category": "learning", "icon": "award", "target_value": 1},
]


def ensure_learning_achievement_catalog(db: Session) -> None:
    for item in LEARNING_ACHIEVEMENTS:
        exists = db.query(Achievement).filter(Achievement.key == item["key"]).first()
        if exists is None:
            db.add(Achievement(id=item["key"], **item))
    db.commit()


def evaluate_learning_achievements(db: Session, user_id: str) -> list[dict]:
    """Unlock any learning achievements the user now qualifies for."""
    catalog = db.query(Achievement).filter(Achievement.category == "learning").all()
    unlocked_keys = get_unlocked_achievement_keys(db, user_id, catalog)

    mastered = {r[0] for r in db.query(KeyMastery.key).filter(KeyMastery.user_id == user_id, KeyMastery.mastered.is_(True)).all()}

    attempts = db.query(LessonAttempt).filter(LessonAttempt.user_id == user_id).all()
    passed = [a for a in attempts if a.passed]
    passed_count = len(passed)
    best_wpm = max((a.wpm for a in passed), default=0.0)
    best_acc = max((a.accuracy for a in passed), default=0.0)

    progress = db.query(UserLearningProgress).filter(UserLearningProgress.user_id == user_id).first()

    from app.services.learning import compute_streak

    streak = compute_streak(db, user_id)

    home_row = {"a", "s", "d", "f", "j", "k", "l", ";"}
    top_row = set("qwertyuiop")
    bottom_row = {"z", "x", "c", "v", "b", "n", "m", ",", ".", "/"}
    letters = set("abcdefghijklmnopqrstuvwxyz")
    punctuation = {",", ".", "?", "!", "'", '"', ":", ";", "-", "(", ")"}
    numbers = set("0123456789")

    conditions: dict[str, bool] = {
        "first_lesson": passed_count >= 1,
        "home_row_master": home_row <= mastered,
        "top_row_master": top_row <= mastered,
        "bottom_row_master": bottom_row <= mastered,
        "full_keyboard": letters <= mastered,
        "punctuation_pro": punctuation <= mastered,
        "number_ninja": numbers <= mastered,
        "learning_wpm_50": best_wpm >= 50,
        "learning_wpm_75": best_wpm >= 75,
        "learning_wpm_100": best_wpm >= 100,
        "learning_acc_95": best_acc >= 95,
        "lessons_100": passed_count >= 100,
        "streak_7": streak >= 7,
        "streak_30": streak >= 30,
        "typing_graduate": bool(progress and progress.certificate_awarded),
    }

    catalog = {achievement.key: achievement for achievement in catalog}
    newly: list[dict] = []
    for key, met in conditions.items():
        if met and key not in unlocked_keys:
            ach = catalog.get(key)
            if ach is None:
                continue
            db.add(UserAchievement(user_id=user_id, achievement_id=ach.id))
            newly.append({"key": ach.key, "name": ach.name, "icon": ach.icon})
    if newly:
        db.flush()
    return newly
