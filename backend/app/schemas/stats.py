from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class StatSummary(BaseModel):
    total_tests: int = 0
    total_time_ms: int = 0
    total_chars: int = 0
    total_words: int = 0
    total_errors: int = 0
    avg_wpm: float = 0.0
    best_wpm: float = 0.0
    avg_accuracy: float = 0.0
    best_accuracy: float = 0.0
    last_test_at: datetime | None = None


class StatsPoint(BaseModel):
    date: str
    wpm: float = 0.0
    accuracy: float = 0.0
    tests: int = 0


class ActivityPoint(BaseModel):
    date: str
    tests: int = 0
    time_ms: int = 0


class StatsHistoryOut(BaseModel):
    summary: StatSummary
    wpm_series: list[StatsPoint]
    accuracy_series: list[StatsPoint]
    activity: list[ActivityPoint]
    personal_bests: list[dict]
    current_streak: int = 0