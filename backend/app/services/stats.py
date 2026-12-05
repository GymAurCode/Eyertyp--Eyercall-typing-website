from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import (
    DailyActivity,
    LeaderboardEntry,
    PersonalBest,
    TestResult,
    TypingStatistic,
)


def update_stats(db: Session, user_id: str, result: TestResult) -> None:
    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user_id).first()
    if stat is None:
        stat = TypingStatistic(
            user_id=user_id,
            total_tests=0,
            total_time_ms=0,
            total_chars=0,
            total_words=0,
            total_errors=0,
            wpm_sum=0.0,
            accuracy_sum=0.0,
            best_wpm=0.0,
            best_accuracy=0.0,
        )
        db.add(stat)

    stat.total_tests += 1
    stat.total_time_ms += result.elapsed_ms
    stat.total_chars += result.correct_chars
    stat.total_words += result.total_words
    stat.total_errors += result.errors
    stat.wpm_sum += result.adjusted_wpm
    stat.accuracy_sum += result.accuracy
    stat.best_wpm = max(stat.best_wpm, result.adjusted_wpm)
    stat.best_accuracy = max(stat.best_accuracy, result.accuracy)
    stat.last_test_at = result.completed_at

    day = result.completed_at.strftime("%Y-%m-%d")
    daily = db.query(DailyActivity).filter(DailyActivity.user_id == user_id, DailyActivity.day == day).first()
    if daily is None:
        daily = DailyActivity(user_id=user_id, day=day, tests=0, time_ms=0, chars=0, words=0, errors=0)
        db.add(daily)
    daily.tests += 1
    daily.time_ms += result.elapsed_ms
    daily.chars += result.correct_chars
    daily.words += result.total_words
    daily.errors += result.errors
    db.flush()


def update_personal_best(db: Session, user_id: str, result: TestResult) -> tuple[bool, float | None]:
    """Update PB for the result's exact configuration.
    
    Returns:
        Tuple of (is_new_pb, previous_best_wpm). 
        - is_new_pb: True if a new PB was set
        - previous_best_wpm: The previous best WPM (None if this is the first test for this config)
    """
    pb = (
        db.query(PersonalBest)
        .filter(
            PersonalBest.user_id == user_id,
            PersonalBest.mode == result.mode,
            PersonalBest.duration_seconds == result.duration_seconds,
            PersonalBest.word_count == result.word_count,
            PersonalBest.language == result.language,
            PersonalBest.punctuation == result.punctuation,
            PersonalBest.numbers == result.numbers,
        )
        .first()
    )
    
    previous_best_wpm = pb.wpm if pb else None
    
    if pb is None:
        db.add(
            PersonalBest(
                user_id=user_id,
                result_id=result.id,
                mode=result.mode,
                duration_seconds=result.duration_seconds,
                word_count=result.word_count,
                language=result.language,
                punctuation=result.punctuation,
                numbers=result.numbers,
                wpm=result.adjusted_wpm,
                accuracy=result.accuracy,
            )
        )
        db.flush()
        return True, previous_best_wpm

    if result.adjusted_wpm > pb.wpm:
        pb.wpm = result.adjusted_wpm
        pb.accuracy = result.accuracy
        pb.result_id = result.id
        pb.updated_at = datetime.now(timezone.utc)
        db.flush()
        return True, previous_best_wpm
    
    return False, previous_best_wpm


def compute_rank(db: Session, result: TestResult) -> int | None:
    """Rank of a result within its leaderboard (1-based) counting valid entries."""
    base = (
        db.query(LeaderboardEntry)
        .filter(
            LeaderboardEntry.mode == result.mode,
            LeaderboardEntry.duration_seconds == result.duration_seconds,
            LeaderboardEntry.word_count == result.word_count,
            LeaderboardEntry.language == result.language,
            LeaderboardEntry.punctuation == result.punctuation,
            LeaderboardEntry.numbers == result.numbers,
        )
    )
    ahead = base.filter(LeaderboardEntry.adjusted_wpm > result.adjusted_wpm).count()
    equal = base.filter(LeaderboardEntry.adjusted_wpm == result.adjusted_wpm).count()
    return ahead + equal + 1


def add_leaderboard_entry(db: Session, result: TestResult, username: str) -> None:
    from app.services.season import ensure_current_season

    season = ensure_current_season(db)
    season_id = (
        season.id
        if season.start_at <= result.completed_at < season.end_at
        else None
    )
    db.add(
        LeaderboardEntry(
            user_id=result.user_id,
            result_id=result.id,
            username=username,
            mode=result.mode,
            duration_seconds=result.duration_seconds,
            word_count=result.word_count,
            language=result.language,
            punctuation=result.punctuation,
            numbers=result.numbers,
            adjusted_wpm=result.adjusted_wpm,
            accuracy=result.accuracy,
            result_date=result.completed_at,
            season_id=season_id,
        )
    )
    db.flush()