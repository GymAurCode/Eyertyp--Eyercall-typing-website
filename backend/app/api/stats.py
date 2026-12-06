from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models import DailyActivity, PersonalBest, TestResult, TypingStatistic, User
from app.schemas.stats import ActivityPoint, StatSummary, StatsHistoryOut, StatsPoint
from app.services.result_classification import verified_personal_best_filter

router = APIRouter(prefix="/api/stats", tags=["stats"])


def _current_streak(db: Session, user_id: str) -> int:
    today = datetime.now(timezone.utc).date()
    activity_days = {
        date.fromisoformat(day)
        for (day,) in db.query(DailyActivity.day)
        .filter(DailyActivity.user_id == user_id, DailyActivity.tests > 0)
        .all()
    }

    if today in activity_days:
        current_day = today
    elif today - timedelta(days=1) in activity_days:
        current_day = today - timedelta(days=1)
    else:
        return 0

    streak = 0
    while current_day in activity_days:
        streak += 1
        current_day -= timedelta(days=1)
    return streak


@router.get("", response_model=StatSummary)
def stats_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).first()
    if stat is None:
        return StatSummary()
    avg_wpm = stat.wpm_sum / stat.total_tests if stat.total_tests else 0.0
    avg_acc = stat.accuracy_sum / stat.total_tests if stat.total_tests else 0.0
    return StatSummary(
        total_tests=stat.total_tests,
        total_time_ms=stat.total_time_ms,
        total_chars=stat.total_chars,
        total_words=stat.total_words,
        total_errors=stat.total_errors,
        avg_wpm=round(avg_wpm, 2),
        best_wpm=round(stat.best_wpm, 2),
        avg_accuracy=round(avg_acc, 2),
        best_accuracy=round(stat.best_accuracy, 2),
        last_test_at=stat.last_test_at,
    )


@router.get("/history", response_model=StatsHistoryOut)
def stats_history(
    days: int = Query(30, ge=7, le=365),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    summary = stats_summary(user=user, db=db)

    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    cutoff = today - timedelta(days=days - 1)

    results = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user.id,
            TestResult.result_status == "valid",
            TestResult.is_synthetic.is_(False),
            TestResult.synthetic_batch_id.is_(None),
            TestResult.completed_at >= cutoff,
        )
        .order_by(TestResult.completed_at.asc())
        .all()
    )

    per_day: dict[str, list[TestResult]] = defaultdict(list)
    for r in results:
        per_day[r.completed_at.strftime("%Y-%m-%d")].append(r)

    wpm_series: list[StatsPoint] = []
    accuracy_series: list[StatsPoint] = []
    activity: list[ActivityPoint] = []

    current = cutoff
    while current <= today:
        day_key = current.strftime("%Y-%m-%d")
        day_results = per_day.get(day_key, [])
        wpm_series.append(
            StatsPoint(
                date=day_key,
                wpm=round(sum(r.adjusted_wpm for r in day_results) / len(day_results), 2) if day_results else 0.0,
            )
        )
        accuracy_series.append(
            StatsPoint(
                date=day_key,
                accuracy=round(sum(r.accuracy for r in day_results) / len(day_results), 2) if day_results else 0.0,
            )
        )
        activity.append(
            ActivityPoint(
                date=day_key,
                tests=len(day_results),
                time_ms=sum(result.elapsed_ms for result in day_results),
            )
        )
        current += timedelta(days=1)

    bests = verified_personal_best_filter(
        db.query(PersonalBest)
        .filter(PersonalBest.user_id == user.id)
        .order_by(PersonalBest.mode, PersonalBest.duration_seconds, PersonalBest.word_count)
    ).all()
    personal_bests = [
        {
            "mode": b.mode,
            "duration_seconds": b.duration_seconds,
            "word_count": b.word_count,
            "wpm": round(b.wpm, 1),
            "accuracy": round(b.accuracy, 1),
            "updated_at": b.updated_at.isoformat(),
        }
        for b in bests
    ]

    return StatsHistoryOut(
        summary=summary,
        wpm_series=wpm_series,
        accuracy_series=accuracy_series,
        activity=activity,
        personal_bests=personal_bests,
        current_streak=_current_streak(db, user.id),
    )