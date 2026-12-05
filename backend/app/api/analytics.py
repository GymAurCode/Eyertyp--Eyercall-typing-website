"""Comprehensive analytics endpoint for the profile/stats dashboard."""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, distinct, case
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_user
from app.database import get_db
from app.models import (
    DailyActivity,
    LeaderboardEntry,
    PersonalBest,
    TestResult,
    TypingStatistic,
    User,
)
from app.schemas.stats import StatSummary
from app.services.titles import active_equipped_titles

router = APIRouter(prefix="/api/stats", tags=["analytics"])

TIME_OPTIONS = [15, 30, 60, 120]
WORD_OPTIONS = [10, 25, 50, 100]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _format_duration(ms: int) -> str:
    total_sec = ms // 1000
    h = total_sec // 3600
    m = (total_sec % 3600) // 60
    s = total_sec % 60
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _cutoff(period: str | None, days: int | None) -> datetime | None:
    now = datetime.now(timezone.utc)
    if period == "day":
        return now - timedelta(days=1)
    if period == "week":
        return now - timedelta(days=7)
    if period == "month":
        return now - timedelta(days=30)
    if period == "3months":
        return now - timedelta(days=90)
    if period == "6months":
        return now - timedelta(days=180)
    if period == "year":
        return now - timedelta(days=365)
    if days is not None:
        return now - timedelta(days=days)
    return None


def _mode_filter(query, mode: str | None, duration_seconds: int | None, word_count: int | None):
    if mode:
        query = query.filter(TestResult.mode == mode)
    if duration_seconds is not None:
        query = query.filter(TestResult.duration_seconds == duration_seconds)
    if word_count is not None:
        query = query.filter(TestResult.word_count == word_count)
    return query


# ---------------------------------------------------------------------------
# Main analytics endpoint
# ---------------------------------------------------------------------------

@router.get("/analytics")
def get_analytics(
    period: str | None = Query(None),
    days: int | None = Query(None, ge=1, le=3650),
    mode: str | None = Query(None),
    duration_seconds: int | None = Query(None),
    word_count: int | None = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(period, days)

    # All valid results for this user
    base = db.query(TestResult).filter(
        TestResult.user_id == user.id,
        TestResult.result_status == "valid",
    )
    if cutoff is not None:
        base = base.filter(TestResult.created_at >= cutoff)
    base = _mode_filter(base, mode, duration_seconds, word_count)

    results = base.order_by(TestResult.created_at.asc()).all()

    # --- Profile stats ---
    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).first()
    profile = _profile_stats(stat, user, active_equipped_titles(db, [user.id]).get(user.id))

    # --- All-time leaderboard ranks per config ---
    lb_ranks = _leaderboard_ranks(db, user.id)

    # --- Mode best scores (personal bests) ---
    mode_bests = _mode_bests(db, user.id)

    # --- Activity heatmap ---
    heatmap = _activity_heatmap(db, user.id, cutoff)

    # --- Summary for filtered results ---
    summary = _compute_summary(results)

    # --- Graph data ---
    wpm_trend = _wpm_trend(results)
    acc_consistency_trend = _acc_consistency_trend(results)
    wpm_raw_trend = _wpm_raw_trend(results)
    distribution = _performance_distribution(results)

    return {
        "profile": profile,
        "leaderboard_ranks": lb_ranks,
        "mode_bests": mode_bests,
        "heatmap": heatmap,
        "summary": summary,
        "wpm_trend": wpm_trend,
        "acc_consistency_trend": acc_consistency_trend,
        "wpm_raw_trend": wpm_raw_trend,
        "distribution": distribution,
    }


# ---------------------------------------------------------------------------
# Profile stats (all-time, unfiltered)
# ---------------------------------------------------------------------------

def _profile_stats(stat: TypingStatistic | None, user: User, title: dict | None = None) -> dict:
    if stat is None:
        return {
            "username": user.username,
            "avatar_url": user.avatar_url,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "total_tests": 0,
            "total_time_ms": 0,
            "total_time_formatted": "00:00",
            "total_chars": 0,
            "total_words": 0,
            "total_errors": 0,
            "avg_wpm": 0,
            "best_wpm": 0,
            "avg_accuracy": 0,
            "best_accuracy": 0,
            "last_test_at": None,
            "title": title,
        }
    avg_wpm = stat.wpm_sum / stat.total_tests if stat.total_tests else 0.0
    avg_acc = stat.accuracy_sum / stat.total_tests if stat.total_tests else 0.0
    return {
        "username": user.username,
        "avatar_url": user.avatar_url,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "total_tests": stat.total_tests,
        "total_time_ms": stat.total_time_ms,
        "total_time_formatted": _format_duration(stat.total_time_ms),
        "total_chars": stat.total_chars,
        "total_words": stat.total_words,
        "total_errors": stat.total_errors,
        "avg_wpm": round(avg_wpm, 1),
        "best_wpm": round(stat.best_wpm, 1),
        "avg_accuracy": round(avg_acc, 1),
        "best_accuracy": round(stat.best_accuracy, 1),
        "last_test_at": stat.last_test_at.isoformat() if stat.last_test_at else None,
        "title": title,
    }


# ---------------------------------------------------------------------------
# All-time leaderboard ranks for each major config
# ---------------------------------------------------------------------------

def _leaderboard_ranks(db: Session, user_id: str) -> list[dict]:
    """Return the user's rank for each standard config."""
    configs = (
        [{"mode": "time", "duration_seconds": d, "word_count": None} for d in TIME_OPTIONS]
        + [{"mode": "words", "duration_seconds": None, "word_count": w} for w in WORD_OPTIONS]
    )

    results = []
    for cfg in configs:
        # Find user's best in this config
        best = (
            db.query(func.max(LeaderboardEntry.adjusted_wpm))
            .filter(
                LeaderboardEntry.user_id == user_id,
                LeaderboardEntry.mode == cfg["mode"],
                LeaderboardEntry.duration_seconds == cfg["duration_seconds"],
                LeaderboardEntry.word_count == cfg["word_count"],
            )
            .scalar()
        )
        if best is None:
            results.append({
                "mode": cfg["mode"],
                "duration_seconds": cfg["duration_seconds"],
                "word_count": cfg["word_count"],
                "rank": None,
                "total_players": 0,
                "percentile": None,
                "best_wpm": None,
            })
            continue

        # Count players with better WPM
        ahead = (
            db.query(func.count(distinct(LeaderboardEntry.user_id)))
            .filter(
                LeaderboardEntry.mode == cfg["mode"],
                LeaderboardEntry.duration_seconds == cfg["duration_seconds"],
                LeaderboardEntry.word_count == cfg["word_count"],
                LeaderboardEntry.adjusted_wpm > best,
            )
            .scalar() or 0
        )
        total = (
            db.query(func.count(distinct(LeaderboardEntry.user_id)))
            .filter(
                LeaderboardEntry.mode == cfg["mode"],
                LeaderboardEntry.duration_seconds == cfg["duration_seconds"],
                LeaderboardEntry.word_count == cfg["word_count"],
            )
            .scalar() or 0
        )
        rank = ahead + 1
        percentile = round((1 - (rank - 1) / max(total, 1)) * 100, 1) if total > 0 else None

        results.append({
            "mode": cfg["mode"],
            "duration_seconds": cfg["duration_seconds"],
            "word_count": cfg["word_count"],
            "rank": rank,
            "total_players": total,
            "percentile": percentile,
            "best_wpm": round(best, 1),
        })

    return results


# ---------------------------------------------------------------------------
# Mode best scores (from PersonalBest)
# ---------------------------------------------------------------------------

def _mode_bests(db: Session, user_id: str) -> list[dict]:
    bests = (
        db.query(PersonalBest)
        .filter(PersonalBest.user_id == user_id)
        .all()
    )
    return [
        {
            "mode": b.mode,
            "duration_seconds": b.duration_seconds,
            "word_count": b.word_count,
            "wpm": round(b.wpm, 1),
            "accuracy": round(b.accuracy, 1),
            "updated_at": b.updated_at.isoformat() if b.updated_at else None,
        }
        for b in bests
    ]


# ---------------------------------------------------------------------------
# Activity heatmap
# ---------------------------------------------------------------------------

def _activity_heatmap(db: Session, user_id: str, cutoff: datetime | None) -> list[dict]:
    """Return daily activity for heatmap display."""
    query = db.query(DailyActivity).filter(DailyActivity.user_id == user_id)
    if cutoff is not None:
        # Convert cutoff to day string
        query = query.filter(DailyActivity.day >= cutoff.strftime("%Y-%m-%d"))
    rows = query.order_by(DailyActivity.day.asc()).all()

    # Also check TestResult for days not in DailyActivity (shouldn't happen but safe)
    return [
        {
            "date": r.day,
            "tests": r.tests,
            "time_ms": r.time_ms,
            "chars": r.chars,
            "words": r.words,
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Compute summary from filtered results
# ---------------------------------------------------------------------------

def _compute_summary(results: list[TestResult]) -> dict:
    if not results:
        return {
            "total_tests": 0,
            "total_time_ms": 0,
            "total_time_formatted": "00:00",
            "total_chars": 0,
            "total_words": 0,
            "total_errors": 0,
            "avg_wpm": 0,
            "best_wpm": 0,
            "avg_raw_wpm": 0,
            "best_raw_wpm": 0,
            "avg_accuracy": 0,
            "best_accuracy": 0,
            "avg_consistency": 0,
            "best_consistency": 0,
            "estimated_words": 0,
        }

    n = len(results)
    total_time = sum(r.elapsed_ms for r in results)
    total_chars = sum(r.correct_chars for r in results)
    total_words = sum(r.total_words for r in results)
    total_errors = sum(r.errors for r in results)

    wpms = [r.adjusted_wpm for r in results]
    raw_wpms = [r.raw_wpm for r in results]
    accs = [r.accuracy for r in results]
    cons = [r.consistency for r in results]

    avg_wpm = sum(wpms) / n
    avg_raw = sum(raw_wpms) / n
    avg_acc = sum(accs) / n
    avg_cons = sum(cons) / n

    # Speed change: compare first half vs second half avg WPM
    speed_change = 0.0
    if n >= 4:
        mid = n // 2
        first_half = wpms[:mid]
        second_half = wpms[mid:]
        avg_first = sum(first_half) / len(first_half)
        avg_second = sum(second_half) / len(second_half)
        # Normalize to per hour of typing
        total_hours = total_time / 3_600_000
        if total_hours > 0:
            speed_change = round((avg_second - avg_first) / total_hours, 2) if total_hours > 0 else 0.0

    # Last 10 averages
    last_10 = results[-10:] if n >= 10 else results
    last_10_avg_wpm = sum(r.adjusted_wpm for r in last_10) / len(last_10)
    last_10_avg_raw = sum(r.raw_wpm for r in last_10) / len(last_10)
    last_10_avg_acc = sum(r.accuracy for r in last_10) / len(last_10)
    last_10_avg_cons = sum(r.consistency for r in last_10) / len(last_10)

    # Estimated words: chars / 5
    estimated_words = total_chars // 5

    return {
        "total_tests": n,
        "total_time_ms": total_time,
        "total_time_formatted": _format_duration(total_time),
        "total_chars": total_chars,
        "total_words": total_words,
        "total_errors": total_errors,
        "avg_wpm": round(avg_wpm, 1),
        "best_wpm": round(max(wpms), 1),
        "avg_raw_wpm": round(avg_raw, 1),
        "best_raw_wpm": round(max(raw_wpms), 1),
        "avg_accuracy": round(avg_acc, 1),
        "best_accuracy": round(max(accs), 1),
        "avg_consistency": round(avg_cons, 1),
        "best_consistency": round(max(cons), 1),
        "estimated_words": estimated_words,
        "speed_change_per_hour": speed_change,
        "last_10_avg_wpm": round(last_10_avg_wpm, 1),
        "last_10_avg_raw_wpm": round(last_10_avg_raw, 1),
        "last_10_avg_accuracy": round(last_10_avg_acc, 1),
        "last_10_avg_consistency": round(last_10_avg_cons, 1),
    }


# ---------------------------------------------------------------------------
# Graph data: WPM trend (per test)
# ---------------------------------------------------------------------------

def _wpm_trend(results: list[TestResult]) -> list[dict]:
    return [
        {
            "index": i,
            "date": r.created_at.isoformat(),
            "wpm": round(r.adjusted_wpm, 1),
            "raw_wpm": round(r.raw_wpm, 1),
            "accuracy": round(r.accuracy, 1),
            "consistency": round(r.consistency, 1),
        }
        for i, r in enumerate(results)
    ]


# ---------------------------------------------------------------------------
# Graph data: Accuracy + Consistency trend
# ---------------------------------------------------------------------------

def _acc_consistency_trend(results: list[TestResult]) -> list[dict]:
    return [
        {
            "index": i,
            "date": r.created_at.isoformat(),
            "accuracy": round(r.accuracy, 1),
            "consistency": round(r.consistency, 1),
        }
        for i, r in enumerate(results)
    ]


# ---------------------------------------------------------------------------
# Graph data: WPM vs Raw WPM
# ---------------------------------------------------------------------------

def _wpm_raw_trend(results: list[TestResult]) -> list[dict]:
    return [
        {
            "index": i,
            "date": r.created_at.isoformat(),
            "wpm": round(r.adjusted_wpm, 1),
            "raw_wpm": round(r.raw_wpm, 1),
        }
        for i, r in enumerate(results)
    ]


# ---------------------------------------------------------------------------
# Performance distribution
# ---------------------------------------------------------------------------

def _performance_distribution(results: list[TestResult]) -> list[dict]:
    if len(results) < 5:
        return []
    buckets = [
        (0, 20, "0-20"),
        (20, 40, "20-40"),
        (40, 60, "40-60"),
        (60, 80, "60-80"),
        (80, 100, "80-100"),
        (100, 999, "100+"),
    ]
    counts = {label: 0 for _, _, label in buckets}
    for r in results:
        for lo, hi, label in buckets:
            if lo <= r.adjusted_wpm < hi:
                counts[label] += 1
                break
    return [{"range": label, "count": counts[label]} for _, _, label in buckets]
