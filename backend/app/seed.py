"""Development seed data. Only runs when SEED_ON_START=true and not in production.

Creates an admin user, a few demo users, the achievement catalog, text dataset
records, and realistic sample results so leaderboards/statistics are populated
during development. Never runs against a production database."""

import hashlib
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import ConfigurationError, ensure_secure_configuration, get_settings
from app.database import SessionLocal
from app.models import (
    Achievement,
    DailyActivity,
    LeaderboardEntry,
    PersonalBest,
    TestResult,
    TestSession,
    TextDataset,
    TypingStatistic,
    User,
)
from app.security import hash_password
from app.services.achievements import ensure_achievement_catalog

settings = get_settings()

SAMPLE_USERS = [
    ("nova", "nova@example.com", 132, 99.1),
    ("drifter", "drifter@example.com", 118, 97.8),
    ("keycap", "keycap@example.com", 105, 98.4),
    ("pulse", "pulse@example.com", 96, 96.5),
]


def run_seed(db: Session | None = None) -> None:
    # Defence in depth: the lifespan and get_settings() already validate, but a
    # script that calls run_seed() directly must not create an account with a
    # placeholder or empty administrator password.
    ensure_secure_configuration(settings)
    own_session = db is None
    if own_session:
        db = SessionLocal()
    try:
        _seed_admin(db)
        _seed_users(db)
        ensure_achievement_catalog(db)
        _seed_datasets(db)
        _seed_results(db)
    finally:
        if own_session:
            db.close()


def _seed_admin(db: Session) -> None:
    if not settings.ADMIN_PASSWORD.strip():
        raise ConfigurationError(
            "Refusing to create the administrator account: ADMIN_PASSWORD is empty."
        )
    existing = db.query(User).filter(User.username == settings.ADMIN_USERNAME).first()
    if existing:
        return
    db.add(
        User(
            username=settings.ADMIN_USERNAME,
            email=settings.ADMIN_EMAIL,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role="admin",
        )
    )
    db.commit()


def _seed_users(db: Session) -> None:
    for username, email, wpm, acc in SAMPLE_USERS:
        if db.query(User).filter(User.username == username).first():
            continue
        db.add(User(username=username, email=email, password_hash=hash_password("password123"), role="user"))
    db.commit()


def _seed_datasets(db: Session) -> None:
    existing = db.query(TextDataset).first()
    if existing:
        return
    db.add(TextDataset(id="en-words-1", kind="words", language="en", name="English Core", content={"words": []}))
    db.add(TextDataset(id="en-quotes-1", kind="quote", language="en", name="English Quotes", content={"quotes": []}))
    db.commit()


def _seed_results(db: Session) -> None:
    if db.query(TestResult).first():
        return
    rng = random.Random(42)
    now = datetime.now(timezone.utc)

    for username, _, base_wpm, base_acc in SAMPLE_USERS:
        user = db.query(User).filter(User.username == username).first()
        if user is None:
            continue
        for day_offset in range(14):
            for _ in range(rng.randint(1, 4)):
                mode = rng.choice(["time", "words"])
                if mode == "time":
                    duration = rng.choice([15, 30, 60])
                    config_wpm = base_wpm * rng.uniform(0.82, 1.05)
                    text = ("word " * 120).strip()
                    word_count = None
                    elapsed = duration * 1000
                else:
                    wc = rng.choice([10, 25, 50])
                    duration = None
                    word_count = wc
                    text = ("word " * wc).strip()
                    config_wpm = base_wpm * rng.uniform(0.8, 1.02)
                    elapsed = int(len(text) / 5 / (config_wpm / 60) * 1000)

                created = now - timedelta(days=day_offset, hours=rng.randint(0, 10), minutes=rng.randint(0, 59))
                session = TestSession(
                    user_id=user.id,
                    mode=mode,
                    duration_seconds=duration,
                    word_count=word_count,
                    language="en",
                    punctuation=False,
                    numbers=False,
                    expected_text=text,
                    text_hash=hashlib.sha256(text.encode()).hexdigest(),
                    started_at=created,
                    status="completed",
                    completed_at=created + timedelta(seconds=max(5, elapsed // 1000)),
                )
                db.add(session)
                db.flush()

                correct = int(len(text))
                raw_wpm = round(config_wpm * rng.uniform(1.0, 1.12), 2)
                accuracy = rng.uniform(base_acc - 4, base_acc)
                incorrect = max(0, int(round(correct * (100 - accuracy) / 100)))
                adjusted = round(correct / 5 / (elapsed / 60000), 2)

                result = TestResult(
                    user_id=user.id,
                    session_id=session.id,
                    mode=mode,
                    duration_seconds=duration,
                    word_count=word_count,
                    language="en",
                    punctuation=False,
                    numbers=False,
                    raw_wpm=raw_wpm,
                    adjusted_wpm=adjusted,
                    accuracy=round(accuracy, 2),
                    consistency=round(rng.uniform(70, 99), 2),
                    correct_chars=correct,
                    incorrect_chars=incorrect,
                    extra_chars=0,
                    missed_chars=0,
                    backspaces=0,
                    total_keystrokes=correct + incorrect,
                    total_words=len(text.split()),
                    elapsed_ms=elapsed,
                    started_at=created,
                    completed_at=created + timedelta(seconds=max(5, elapsed // 1000)),
                    result_status="valid",
                    is_perfect=incorrect == 0,
                    is_personal_best=False,
                )
                db.add(result)
                db.flush()

                db.add(
                    LeaderboardEntry(
                        user_id=user.id,
                        result_id=result.id,
                        username=user.username,
                        mode=mode,
                        duration_seconds=duration,
                        word_count=word_count,
                        language="en",
                        punctuation=False,
                        numbers=False,
                        adjusted_wpm=adjusted,
                        accuracy=round(accuracy, 2),
                        result_date=created,
                    )
                )

                pb = (
                    db.query(PersonalBest)
                    .filter(
                        PersonalBest.user_id == user.id,
                        PersonalBest.mode == mode,
                        PersonalBest.duration_seconds == duration,
                        PersonalBest.word_count == word_count,
                    )
                    .first()
                )
                if pb is None or adjusted > pb.wpm:
                    if pb is None:
                        pb = PersonalBest(
                            user_id=user.id,
                            result_id=result.id,
                            mode=mode,
                            duration_seconds=duration,
                            word_count=word_count,
                            language="en",
                            punctuation=False,
                            numbers=False,
                            wpm=adjusted,
                            accuracy=round(accuracy, 2),
                        )
                        db.add(pb)
                    else:
                        pb.wpm = adjusted
                        pb.accuracy = round(accuracy, 2)
                        pb.result_id = result.id

        stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).first()
        if stat is None:
            stat = TypingStatistic(user_id=user.id)
            db.add(stat)
        stat.total_tests = 30
        stat.total_time_ms = 30 * 30000
        stat.total_chars = 30 * 250
        stat.total_words = 30 * 50
        stat.total_errors = 30 * 6
        stat.wpm_sum = 30 * base_wpm
        stat.accuracy_sum = 30 * base_acc
        stat.best_wpm = base_wpm + 6
        stat.best_accuracy = min(100.0, base_acc + 0.6)
        stat.last_test_at = now - timedelta(hours=1)

    db.commit()