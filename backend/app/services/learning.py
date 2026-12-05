"""Learning service: progress, unlocking, mastery, adaptive practice, placement,
streaks, and statistics. All learning business rules live here."""

from __future__ import annotations

import random
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (
    KeyMastery,
    LearningConfig,
    LearningCourse,
    LearningLevel,
    LearningLesson,
    LessonAttempt,
    LessonStep,
    PracticeRecommendation,
    PracticeSession,
    User,
    UserAchievement,
    UserLearningProgress,
)
from app.models.learning import DailyPractice
from app.services import lesson_generator
from app.services.learning_achievements import evaluate_learning_achievements
from app.services.learning_course import COURSE_ID, get_config_value

HOME_ROW_KEYS = ["a", "s", "d", "f", "j", "k", "l", ";"]
TOP_ROW_KEYS = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"]
BOTTOM_ROW_KEYS = ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"]
LETTERS = list("abcdefghijklmnopqrstuvwxyz")
PUNCTUATION_KEYS = [",", ".", "?", "!", "'", '"', ":", ";", "-", "(", ")"]
NUMBER_KEYS = list("0123456789")


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _day(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")


def get_or_create_progress(db: Session, user: User) -> UserLearningProgress:
    progress = db.query(UserLearningProgress).filter(UserLearningProgress.user_id == user.id).first()
    if progress is None:
        progress = UserLearningProgress(user_id=user.id, course_id=COURSE_ID, started_at=datetime.now(timezone.utc))
        db.add(progress)
        db.commit()
        db.refresh(progress)
    return progress


def ordered_levels(db: Session) -> list[LearningLevel]:
    return (
        db.query(LearningLevel)
        .filter(LearningLevel.course_id == COURSE_ID, LearningLevel.published.is_(True))
        .order_by(LearningLevel.position)
        .all()
    )


def ordered_lessons(db: Session) -> list[LearningLesson]:
    levels = ordered_levels(db)
    if not levels:
        return []
    level_ids = [lv.id for lv in levels]
    lessons = (
        db.query(LearningLesson)
        .filter(LearningLesson.level_id.in_(level_ids), LearningLesson.published.is_(True))
        .all()
    )
    order = {lv.id: lv.position for lv in levels}
    lessons.sort(key=lambda l: (order.get(l.level_id, 0), l.position))
    return lessons


def passed_lesson_ids(db: Session, user_id: str) -> set[str]:
    rows = (
        db.query(LessonAttempt.lesson_id)
        .filter(LessonAttempt.user_id == user_id, LessonAttempt.passed.is_(True), LessonAttempt.source == "lesson")
        .all()
    )
    return {r[0] for r in rows}


def placement_skipped_ids(db: Session, progress: UserLearningProgress | None) -> set[str]:
    if progress is None or not progress.placement_level_id:
        return set()
    levels = ordered_levels(db)
    target_pos = next((lv.position for lv in levels if lv.id == progress.placement_level_id), 0)
    if target_pos == 0:
        return set()
    skip_levels = [lv for lv in levels if lv.position <= target_pos]
    skip_ids = [lv.id for lv in skip_levels]
    if not skip_ids:
        return set()
    lessons = db.query(LearningLesson).filter(LearningLesson.level_id.in_(skip_ids)).all()
    return {l.id for l in lessons}


def compute_unlocked(db: Session, user_id: str) -> set[str]:
    """Lessons the learner may open. Sequential: a lesson unlocks when its
    immediate predecessor has been passed (or skipped via placement)."""
    lessons = ordered_lessons(db)
    if not lessons:
        return set()
    progress = db.query(UserLearningProgress).filter(UserLearningProgress.user_id == user_id).first()
    passed = passed_lesson_ids(db, user_id)
    skipped = placement_skipped_ids(db, progress)
    available = passed | skipped
    unlocked: set[str] = set()
    for i, lesson in enumerate(lessons):
        if i == 0 or lesson.id in skipped or lessons[i - 1].id in available:
            unlocked.add(lesson.id)
    return unlocked


def current_lesson(db: Session, user_id: str):
    """The next lesson the learner should complete."""
    lessons = ordered_lessons(db)
    if not lessons:
        return None
    unlocked = compute_unlocked(db, user_id)
    passed = passed_lesson_ids(db, user_id)
    for lesson in lessons:
        if lesson.id in unlocked and lesson.id not in passed:
            return lesson
    # every unlocked lesson is passed (course complete) — point at the last one
    return lessons[-1] if unlocked else lessons[0]


def config_int(db: Session, key: str, default: int) -> int:
    val = get_config_value(db, key)
    return int(val) if val is not None else default


def config_float(db: Session, key: str, default: float) -> float:
    val = get_config_value(db, key)
    return float(val) if val is not None else default


# ---------------------------------------------------------------------------
# key mastery
# ---------------------------------------------------------------------------

def _key_mastery_rows(db: Session, user_id: str) -> dict[str, KeyMastery]:
    rows = db.query(KeyMastery).filter(KeyMastery.user_id == user_id).all()
    return {r.key: r for r in rows}


def record_key_stats(db: Session, user_id: str, key_stats: list[dict]) -> list[str]:
    """Accumulate per-key typing counts and promote keys to mastered."""
    if not key_stats:
        return []
    existing = _key_mastery_rows(db, user_id)
    min_reps = config_int(db, "mastery_min_repetitions", 30)
    min_acc = config_float(db, "mastery_accuracy", 95.0)
    now = datetime.now(timezone.utc)
    newly_mastered: list[str] = []
    for ks in key_stats:
        key = (ks.get("key") or "").lower()
        if not key:
            continue
        correct = int(ks.get("correct", 0) or 0)
        incorrect = int(ks.get("incorrect", 0) or 0)
        row = existing.get(key)
        if row is None:
            row = KeyMastery(
                user_id=user_id,
                key=key,
                correct_count=0,
                incorrect_count=0,
                repetitions=0,
                accuracy=100.0,
                mastered=False,
            )
            db.add(row)
            existing[key] = row
        row.correct_count += max(0, correct)
        row.incorrect_count += max(0, incorrect)
        row.repetitions += max(0, correct + incorrect)
        total = row.correct_count + row.incorrect_count
        if total > 0:
            row.accuracy = round(row.correct_count / total * 100, 2)
        if not row.mastered and row.repetitions >= min_reps and row.accuracy >= min_acc:
            row.mastered = True
            row.mastered_at = now
            newly_mastered.append(key)
    return newly_mastered


def get_weak_keys(db: Session, user_id: str) -> list[dict]:
    min_reps = config_int(db, "weak_key_min_repetitions", 5)
    weak_acc = config_float(db, "weak_key_accuracy", 90.0)
    rows = (
        db.query(KeyMastery)
        .filter(KeyMastery.user_id == user_id, KeyMastery.repetitions >= min_reps)
        .all()
    )
    weak = [r for r in rows if r.accuracy < weak_acc]
    weak.sort(key=lambda r: (r.accuracy, -r.repetitions))
    return [{"key": r.key, "accuracy": round(r.accuracy, 1), "repetitions": r.repetitions} for r in weak]


def get_mastery_summary(db: Session, user_id: str) -> dict:
    rows = _key_mastery_rows(db, user_id)
    return {
        "keys_mastered": sum(1 for r in rows.values() if r.mastered),
        "rows": [
            {"key": r.key, "accuracy": round(r.accuracy, 1), "repetitions": r.repetitions, "mastered": r.mastered}
            for r in sorted(rows.values(), key=lambda r: r.accuracy)
        ],
    }


# ---------------------------------------------------------------------------
# daily practice + streaks
# ---------------------------------------------------------------------------

def _daily_row(db: Session, user_id: str, day: str) -> DailyPractice:
    row = db.query(DailyPractice).filter(DailyPractice.user_id == user_id, DailyPractice.day == day).first()
    if row is None:
        row = DailyPractice(user_id=user_id, day=day, time_ms=0, lessons_completed=0, practice_sessions=0)
        db.add(row)
    return row


def record_daily_activity(db: Session, user_id: str, time_ms: int, lesson_completed: bool = False, practice: bool = False) -> None:
    row = _daily_row(db, user_id, _today())
    row.time_ms += max(0, int(time_ms))
    if lesson_completed:
        row.lessons_completed += 1
    if practice:
        row.practice_sessions += 1
    db.flush()


def compute_streak(db: Session, user_id: str) -> int:
    days = {r[0] for r in db.query(DailyPractice.day).filter(DailyPractice.user_id == user_id).all()}
    if not days:
        return 0
    today = datetime.now(timezone.utc).date()
    streak = 0
    cur = today
    if cur.isoformat() not in days:
        cur -= timedelta(days=1)  # allow a streak if yesterday was active
    while cur.isoformat() in days:
        streak += 1
        cur -= timedelta(days=1)
    return streak


def practice_minutes_today(db: Session, user_id: str) -> int:
    row = db.query(DailyPractice).filter(DailyPractice.user_id == user_id, DailyPractice.day == _today()).first()
    return int((row.time_ms if row else 0) / 60000)


def total_practice_minutes(db: Session, user_id: str) -> int:
    total = db.query(DailyPractice.time_ms).filter(DailyPractice.user_id == user_id).all()
    return int(sum(t for (t,) in total) / 60000)


# ---------------------------------------------------------------------------
# lesson results / progress numbers
# ---------------------------------------------------------------------------

def lesson_metrics(db: Session, user_id: str) -> dict:
    rows = db.query(LessonAttempt).filter(LessonAttempt.user_id == user_id, LessonAttempt.source == "lesson").all()
    if not rows:
        return {"wpm": 0.0, "accuracy": 0.0, "total": 0}
    wpm = sum(r.wpm for r in rows) / len(rows)
    acc = sum(r.accuracy for r in rows) / len(rows)
    return {"wpm": round(wpm, 1), "accuracy": round(acc, 1), "total": len(rows)}


def _lesson_out(lesson: LearningLesson) -> dict:
    return {
        "id": lesson.id,
        "level_id": lesson.level_id,
        "position": lesson.position,
        "title": lesson.title,
        "summary": lesson.summary,
        "kind": lesson.kind,
        "target_keys": lesson.target_keys,
        "allowed_keys": lesson.allowed_keys,
        "required_accuracy": lesson.required_accuracy,
        "required_wpm": lesson.required_wpm,
        "required_consistency": lesson.required_consistency,
        "min_repetitions": lesson.min_repetitions,
    }


def _level_out(level: LearningLevel, lessons: list[LearningLesson] | None = None) -> dict:
    data = {
        "id": level.id,
        "position": level.position,
        "title": level.title,
        "subtitle": level.subtitle,
        "description": level.description,
        "icon": level.icon,
        "color": level.color,
    }
    if lessons is not None:
        data["lessons"] = [_lesson_out(l) for l in lessons]
    return data


def build_lesson_steps(lesson: LearningLesson, focus_keys: list[str] | None = None, steps: list | None = None) -> list[dict]:
    """Generate concrete practice content for every step of a lesson."""
    rng = random.Random(lesson.id + "".join(focus_keys or []))
    return lesson_generator.build_lesson_steps(lesson, rng, steps)


# ---------------------------------------------------------------------------
# attempts
# ---------------------------------------------------------------------------

def submit_attempt(
    db: Session,
    user: User,
    lesson_id: str,
    test_metrics: dict,
    key_stats: list[dict],
    total_correct: int,
    total_incorrect: int,
    source: str = "lesson",
) -> dict:
    lesson = db.query(LearningLesson).filter(LearningLesson.id == lesson_id).first()
    if lesson is None:
        raise ValueError("Lesson not found")

    wpm = round(float(test_metrics.get("wpm", 0) or 0), 2)
    accuracy = round(float(test_metrics.get("accuracy", 0) or 0), 2)
    consistency = round(float(test_metrics.get("consistency", 0) or 0), 2)
    errors = int(test_metrics.get("errors", 0) or 0)
    correct_chars = int(test_metrics.get("correct_chars", total_correct))
    incorrect_chars = int(test_metrics.get("incorrect_chars", total_incorrect))
    extra_chars = int(test_metrics.get("extra_chars", 0) or 0)
    elapsed_ms = int(test_metrics.get("elapsed_ms", 0) or 0)

    has_typing = lesson.kind not in ("info",)
    if not has_typing:
        passed = True
    else:
        passed = accuracy >= lesson.required_accuracy and wpm >= lesson.required_wpm
        if lesson.required_consistency and lesson.required_consistency > 0:
            passed = passed and consistency >= lesson.required_consistency

    progress = get_or_create_progress(db, user)

    if source == "placement":
        progress.placement_level_id = None
        db.flush()

    attempt = LessonAttempt(
        user_id=user.id,
        lesson_id=lesson_id,
        passed=passed,
        source=source,
        is_retry=False,
        wpm=wpm,
        accuracy=accuracy,
        consistency=consistency,
        errors=errors,
        correct_chars=correct_chars,
        incorrect_chars=incorrect_chars,
        extra_chars=extra_chars,
        elapsed_ms=elapsed_ms,
        key_stats=key_stats or None,
    )
    db.add(attempt)
    db.flush()

    if source == "lesson" and lesson.kind != "info":
        newly_mastered = record_key_stats(db, user.id, key_stats or [])
    else:
        newly_mastered = []

    was_first_pass = False
    if source == "lesson" and passed:
        already = (
            db.query(LessonAttempt)
            .filter(
                LessonAttempt.user_id == user.id,
                LessonAttempt.lesson_id == lesson_id,
                LessonAttempt.passed.is_(True),
                LessonAttempt.source == "lesson",
            )
            .count()
        )
        if already <= 1:
            was_first_pass = True
            progress.completed_lessons += 1
            attempt.is_retry = False
        else:
            attempt.is_retry = True
        record_daily_activity(db, user.id, elapsed_ms, lesson_completed=was_first_pass)

    # certificate
    certificate = False
    if lesson.id == "L12-L5" and passed and not progress.certificate_awarded:
        progress.certificate_awarded = True
        progress.certificate_awarded_at = datetime.now(timezone.utc)
        certificate = True

    db.flush()
    newly = evaluate_learning_achievements(db, user.id)
    db.commit()

    next_lesson = None
    if source == "lesson" and passed:
        cl = current_lesson(db, user.id)
        if cl and cl.id != lesson_id:
            next_lesson = _lesson_out(cl)

    unlocked = compute_unlocked(db, user.id)
    course_complete = bool(unlocked) and passed_lesson_ids(db, user.id) == unlocked

    return {
        "attempt_id": attempt.id,
        "passed": passed,
        "source": source,
        "requirements": {
            "accuracy": lesson.required_accuracy,
            "wpm": lesson.required_wpm,
            "consistency": lesson.required_consistency,
        },
        "newly_mastered": newly_mastered,
        "next_lesson": next_lesson,
        "weak_keys": get_weak_keys(db, user.id),
        "new_achievements": newly,
        "certificate_awarded": certificate,
        "course_complete": course_complete,
    }


# ---------------------------------------------------------------------------
# dashboard + lesson status
# ---------------------------------------------------------------------------

def lesson_status(db: Session, user_id: str, lesson_id: str) -> str:
    passed = passed_lesson_ids(db, user_id)
    unlocked = compute_unlocked(db, user_id)
    if lesson_id in passed:
        return "passed"
    if lesson_id in unlocked:
        return "unlocked"
    return "locked"


def build_dashboard(db: Session, user: User) -> dict:
    progress = get_or_create_progress(db, user)
    levels = ordered_levels(db)
    lessons = ordered_lessons(db)
    unlocked = compute_unlocked(db, user.id)
    passed = passed_lesson_ids(db, user.id)
    skipped = placement_skipped_ids(db, progress)

    lessons_by_level: dict[str, list[LearningLesson]] = defaultdict(list)
    for lesson in lessons:
        lessons_by_level[lesson.level_id].append(lesson)

    level_out = []
    placement_pos = next((x.position for x in levels if x.id == progress.placement_level_id), 0) if progress.placement_level_id else 0
    for lv in levels:
        level_lessons = lessons_by_level.get(lv.id, [])
        if not level_lessons:
            continue
        lpass = sum(1 for l in level_lessons if l.id in passed)
        ltotal = len(level_lessons)
        any_unlocked = any(l.id in unlocked or l.id in skipped for l in level_lessons)
        if lpass == ltotal and ltotal > 0:
            status = "completed"
        elif any_unlocked or any(l.id in passed for l in level_lessons):
            status = "in_progress"
        elif lv.position <= placement_pos:
            status = "skipped"
        else:
            status = "locked"
        lesson_out = []
        for l in level_lessons:
            st = "passed" if l.id in passed else ("skipped" if l.id in skipped else ("unlocked" if l.id in unlocked else "locked"))
            lesson_out.append({**_lesson_out(l), "status": st, "best_accuracy": None})
        level_out.append({**_level_out(lv), "status": status, "lessons": lesson_out})

    metrics = lesson_metrics(db, user.id)
    mastery = get_mastery_summary(db, user.id)
    cl = current_lesson(db, user.id)
    current_level = None
    if cl:
        level = db.query(LearningLevel).filter(LearningLevel.id == cl.level_id).first()
        current_level = _level_out(level) if level else None

    total = len(lessons)
    completed = len(passed) + len(skipped)
    percent = round(completed / total * 100, 1) if total else 0

    placement_level = None
    if progress.placement_level_id:
        pl = db.query(LearningLevel).filter(LearningLevel.id == progress.placement_level_id).first()
        if pl:
            placement_level = _level_out(pl)

    weak_keys = get_weak_keys(db, user.id)
    recommendation = build_recommendation(db, user.id, weak_keys)

    today = practice_minutes_today(db, user.id)
    daily_goal = progress.daily_goal_minutes or config_int(db, "daily_goal_options", 10)

    return {
        "course": {
            "id": COURSE_ID,
            "title": "Typing Academy",
            "total_lessons": total,
            "total_levels": len(levels),
        },
        "progress": {
            "percent": percent,
            "completed_lessons": completed,
            "total_lessons": total,
            "current_level": current_level,
            "current_lesson": _lesson_out(cl) if cl else None,
            "wpm": metrics["wpm"],
            "accuracy": metrics["accuracy"],
            "streak_days": compute_streak(db, user.id),
            "keys_mastered": mastery["keys_mastered"],
            "practice_minutes_today": today,
            "daily_goal_minutes": daily_goal,
            "placement_level": placement_level,
            "placement_wpm": progress.placement_wpm,
            "placement_accuracy": progress.placement_accuracy,
            "certificate_awarded": progress.certificate_awarded,
            "certificate_awarded_at": progress.certificate_awarded_at,
        },
        "levels": level_out,
        "weak_keys": weak_keys[:8],
        "recommendation": recommendation,
        "practice_modes": get_config_value(db, "practice_modes") or [],
        "daily_goal_options": get_config_value(db, "daily_goal_options") or [5, 10, 15, 20, 30],
    }


def build_lesson_detail(db: Session, user: User, lesson_id: str, focus_keys: list[str] | None = None) -> dict:
    lesson = db.query(LearningLesson).filter(LearningLesson.id == lesson_id).first()
    if lesson is None:
        raise ValueError("Lesson not found")
    step_rows = db.query(LessonStep).filter(LessonStep.lesson_id == lesson_id).order_by(LessonStep.position).all()
    steps = build_lesson_steps(lesson, focus_keys, steps=step_rows)
    progress = get_or_create_progress(db, user)
    best = (
        db.query(LessonAttempt)
        .filter(LessonAttempt.user_id == user.id, LessonAttempt.lesson_id == lesson_id, LessonAttempt.passed.is_(True))
        .order_by(LessonAttempt.accuracy.desc())
        .first()
    )
    return {
        "lesson": _lesson_out(lesson),
        "steps": steps,
        "status": lesson_status(db, user.id, lesson_id),
        "is_final": lesson.id == "L12-L5",
        "best_attempt": {
            "wpm": best.wpm,
            "accuracy": best.accuracy,
            "passed": True,
            "created_at": best.created_at.isoformat(),
        }
        if best
        else None,
        "placement_level": progress.placement_level_id,
    }


def build_recommendation(db: Session, user_id: str, weak_keys: list[dict]) -> dict:
    mode = "weak_keys"
    focus = [w["key"] for w in weak_keys[:5]]
    reason = lesson_generator.recommendation_text(focus)
    _save_recommendation(db, user_id, mode, focus, reason)
    return {"mode": mode, "focus_keys": focus, "reason": reason}


def _save_recommendation(db: Session, user_id: str, mode: str, focus: list[str], reason: str) -> None:
    db.query(PracticeRecommendation).filter(PracticeRecommendation.user_id == user_id).delete()
    db.add(PracticeRecommendation(user_id=user_id, mode=mode, focus_keys=focus, reason=reason))
    db.flush()


# ---------------------------------------------------------------------------
# practice content
# ---------------------------------------------------------------------------

def generate_practice_content(db: Session, user_id: str, mode: str, focus_keys: list[str] | None = None) -> dict:
    rng = random.Random(f"{user_id}-{mode}-{datetime.now(timezone.utc).timestamp()}")
    focus = [k for k in (focus_keys or []) if k]
    alphabet = list("abcdefghijklmnopqrstuvwxyz")
    words_letters = alphabet + ["'"]
    punctuation_letters = alphabet + [",", ".", "?", "!", "'", '"', ":", ";", "-", "(", ")"]

    if mode == "weak_keys":
        weak = focus or [w["key"] for w in get_weak_keys(db, user_id)][:5]
        if not weak:
            weak = ["p", "q", "m"]
        allowed = list(set(alphabet + weak))
        title = "Weak Keys"
        text = lesson_generator.generate_words_text(weak, allowed, rng, count=16)
    elif mode == "accuracy":
        allowed = alphabet
        title = "Accuracy Drill"
        text = lesson_generator.generate_words_text([], allowed, rng, count=14, max_len=6)
    elif mode == "speed":
        allowed = alphabet
        title = "Speed Drill"
        text = lesson_generator.generate_words_text([], allowed, rng, count=30)
    elif mode == "consistency":
        allowed = alphabet
        title = "Consistency"
        text = lesson_generator.generate_sentences_text(allowed, rng, count=6, max_words=10)
    elif mode == "words":
        title = "Word Practice"
        text = lesson_generator.generate_words_text([], alphabet, rng, count=25)
    elif mode == "sentences":
        title = "Sentence Practice"
        text = lesson_generator.generate_sentences_text(alphabet, rng, count=5, max_words=10)
    elif mode == "punctuation":
        title = "Punctuation Practice"
        text = lesson_generator.generate_sentences_text(punctuation_letters, rng, count=6, max_words=9, enders=[".", "!", "?", ",", ";"])
    elif mode == "numbers":
        title = "Number Practice"
        text = lesson_generator.generate_numbers_text("data", list("0123456789"), rng)
    elif mode == "mixed":
        title = "Mixed Practice"
        words = lesson_generator.generate_words_text([], alphabet, rng, count=10)
        sentences = lesson_generator.generate_sentences_text(alphabet, rng, count=3)
        text = f"{words} {sentences}"
    else:
        title = "Practice"
        text = lesson_generator.generate_words_text([], alphabet, rng, count=20)

    return {"mode": mode, "title": title, "text": text, "focus_keys": focus}


def record_practice_session(db: Session, user: User, data: dict) -> dict:
    session = PracticeSession(
        user_id=user.id,
        mode=data.get("mode", "mixed"),
        duration_ms=int(data.get("duration_ms", 0) or 0),
        chars=int(data.get("chars", 0) or 0),
        errors=int(data.get("errors", 0) or 0),
        accuracy=round(float(data.get("accuracy", 0) or 0), 2),
        wpm=round(float(data.get("wpm", 0) or 0), 2),
        focus_keys=data.get("focus_keys"),
    )
    db.add(session)
    record_daily_activity(db, user.id, session.duration_ms, practice=True)
    progress = get_or_create_progress(db, user)
    db.commit()
    return {
        "id": session.id,
        "practice_minutes_today": practice_minutes_today(db, user.id),
        "daily_goal_minutes": progress.daily_goal_minutes,
        "streak_days": compute_streak(db, user.id),
    }


# ---------------------------------------------------------------------------
# placement
# ---------------------------------------------------------------------------

def placement_recommendation(wpm: float, accuracy: float) -> tuple[str, str]:
    """Map placement test performance to a starting level."""
    if accuracy < 85 or wpm < 8:
        return "L1", "Touch typing basics will help you build a solid foundation."
    if wpm < 15:
        return "L2", "You have the idea — let's master the home row first."
    if wpm < 22:
        return "L3", "Home row feels good. Time to add the top row."
    if wpm < 32:
        return "L4", "You can handle the top row. Let's finish the alphabet."
    if wpm < 42:
        return "L5", "You already type the full alphabet. Let's smooth it out."
    if accuracy < 94 or wpm < 55:
        return "L6", "You are comfortable with lowercase typing. Let's add capitals."
    if wpm < 70:
        return "L7", "Great control. Punctuation is next."
    if wpm < 85:
        return "L8", "Strong typing. Time for numbers and symbols."
    return "L11", "You're a fast typist. Let's train consistency and speed."


def apply_placement(db: Session, user: User, metrics: dict) -> dict:
    wpm = round(float(metrics.get("wpm", 0) or 0), 2)
    accuracy = round(float(metrics.get("accuracy", 0) or 0), 2)
    level_id, reason = placement_recommendation(wpm, accuracy)
    progress = get_or_create_progress(db, user)
    progress.placement_level_id = level_id
    progress.placement_wpm = wpm
    progress.placement_accuracy = accuracy
    if progress.started_at is None:
        progress.started_at = datetime.now(timezone.utc)
    db.flush()
    newly = evaluate_learning_achievements(db, user.id)
    db.commit()
    level = db.query(LearningLevel).filter(LearningLevel.id == level_id).first()
    return {
        "recommended_level": _level_out(level) if level else None,
        "wpm": wpm,
        "accuracy": accuracy,
        "reason": reason,
        "placement_level_id": level_id,
        "new_achievements": newly,
    }


# ---------------------------------------------------------------------------
# learning statistics
# ---------------------------------------------------------------------------

def build_learning_stats(db: Session, user: User) -> dict:
    progress = get_or_create_progress(db, user)
    lessons = ordered_lessons(db)
    attempts = (
        db.query(LessonAttempt)
        .filter(LessonAttempt.user_id == user.id, LessonAttempt.source == "lesson")
        .order_by(LessonAttempt.created_at.asc())
        .all()
    )
    passed_lessons = [a for a in attempts if a.passed]
    total = len(lessons)
    completed = progress.completed_lessons
    percent = round(completed / total * 100, 1) if total else 0.0

    avg_acc = sum(a.accuracy for a in passed_lessons) / len(passed_lessons) if passed_lessons else 0.0
    avg_wpm = sum(a.wpm for a in passed_lessons) / len(passed_lessons) if passed_lessons else 0.0

    mastery = get_mastery_summary(db, user.id)
    mastered_rows = [r for r in mastery["rows"] if r["mastered"]]
    unmastered = [r for r in mastery["rows"] if not r["mastered"] and r["repetitions"] > 0]

    weak_keys = get_weak_keys(db, user.id)
    strong = sorted(mastered_rows, key=lambda r: (-r["accuracy"], -r["repetitions"]))[:8]

    heatmap = {
        r["key"]: {"accuracy": r["accuracy"], "repetitions": r["repetitions"], "mastered": r["mastered"]}
        for r in mastery["rows"]
    }

    daily_rows = db.query(DailyPractice).filter(DailyPractice.user_id == user.id).order_by(DailyPractice.day).all()
    practice_history = [
        {"date": d.day, "minutes": round(d.time_ms / 60000, 1), "lessons": d.lessons_completed}
        for d in daily_rows[-60:]
    ]

    cl = current_lesson(db, user.id)
    current_level = None
    if cl:
        lvl = db.query(LearningLevel).filter(LearningLevel.id == cl.level_id).first()
        if lvl:
            current_level = _level_out(lvl)

    return {
        "course_progress": percent,
        "lessons_completed": completed,
        "total_lessons": total,
        "keys_mastered": len(mastered_rows),
        "total_keys": len(mastery["rows"]),
        "avg_accuracy": round(avg_acc, 1),
        "avg_wpm": round(avg_wpm, 1),
        "best_wpm": round(max((a.wpm for a in passed_lessons), default=0.0), 1),
        "best_accuracy": round(max((a.accuracy for a in passed_lessons), default=0.0), 1),
        "practice_minutes": total_practice_minutes(db, user.id),
        "practice_days": len(daily_rows),
        "streak_days": compute_streak(db, user.id),
        "current_level": current_level,
        "weakest_keys": weak_keys[:8],
        "strongest_keys": strong,
        "unmastered_keys": sorted(unmastered, key=lambda r: (r["accuracy"], -r["repetitions"]))[:8],
        "heatmap": heatmap,
        "practice_history": practice_history,
        "certificate_awarded": progress.certificate_awarded,
        "placement_level_id": progress.placement_level_id,
    }


# ---------------------------------------------------------------------------
# admin helpers
# ---------------------------------------------------------------------------

def all_key_mastery_stats(db: Session) -> list[dict]:
    """Aggregate weak-key statistics across all learners (for admin)."""
    rows = db.query(KeyMastery, User.username).join(User, User.id == KeyMastery.user_id).all()
    per_key: dict[str, dict] = {}
    for km, username in rows:
        entry = per_key.setdefault(km.key, {"key": km.key, "users": 0, "repetitions": 0, "error_rate": 0.0})
        entry["users"] += 1
        entry["repetitions"] += km.repetitions
    for entry in per_key.values():
        entry["error_rate"] = 0.0
    return sorted(per_key.values(), key=lambda e: -e["repetitions"])
