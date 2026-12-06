from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Index,
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.types import UTCDateTime, utcnow


def new_uuid() -> str:
    return str(uuid.uuid4())


class TestSession(Base, TimestampMixin):
    """Server-generated session for a typing test. The client never creates one."""

    __tablename__ = "test_sessions"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=True)
    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    punctuation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    numbers: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    stop_on_error: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    text_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("text_datasets.id"), nullable=True)
    expected_text: Mapped[str] = mapped_column(Text, nullable=False)
    text_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", index=True, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class TestResult(Base, TimestampMixin):
    __tablename__ = "test_results"
    __table_args__ = (
        Index("ix_results_user_created", "user_id", "created_at"),
        Index("ix_results_user_wpm", "user_id", "adjusted_wpm"),
        Index("ix_results_mode_config_created", "mode", "duration_seconds", "word_count", "created_at"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=False)
    session_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("test_sessions.id"), unique=True, nullable=False)

    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    punctuation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    numbers: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    text_id: Mapped[str | None] = mapped_column(CHAR(36), nullable=True)

    raw_wpm: Mapped[float] = mapped_column(Float, nullable=False)
    adjusted_wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    consistency: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    correct_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    incorrect_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    extra_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    missed_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    backspaces: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    errors: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_keystrokes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_words: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    elapsed_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    completed_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)

    result_status: Mapped[str] = mapped_column(String(16), default="valid", index=True, nullable=False)
    is_perfect: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_personal_best: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    client_started_at: Mapped[int | None] = mapped_column(Integer, nullable=True)
    client_elapsed_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    fingerprint: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    rejection_reasons: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Demo/batch records remain inspectable but are excluded from public
    # statistics, personal bests, and genuine leaderboard rankings.
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    synthetic_batch_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    competition_approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    competition_approved_by: Mapped[str | None] = mapped_column(
        CHAR(36), ForeignKey("users.id"), nullable=True
    )


class PersonalBest(Base, TimestampMixin):
    __tablename__ = "personal_bests"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "mode",
            "duration_seconds",
            "word_count",
            "language",
            "punctuation",
            "numbers",
            name="uq_personal_best_config",
        ),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=False)
    result_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("test_results.id"), nullable=False)

    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    punctuation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    numbers: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class LeaderboardEntry(Base, TimestampMixin):
    __tablename__ = "leaderboard_entries"
    __table_args__ = (
        Index("ix_lb_config_date", "mode", "duration_seconds", "word_count", "created_at"),
        Index("ix_lb_config_wpm", "mode", "duration_seconds", "word_count", "adjusted_wpm"),
        CheckConstraint(
            "(user_id IS NOT NULL AND result_id IS NOT NULL AND bot_id IS NULL) OR "
            "(user_id IS NULL AND result_id IS NULL AND bot_id IS NOT NULL)",
            name="ck_leaderboard_entries_participant",
        ),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    # Exactly one of user_id (human) or bot_id (AI) is set. Bot entries have no
    # test_results row, so they cannot affect personal bests or achievements.
    user_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=True)
    result_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("test_results.id"), unique=True, nullable=True)
    bot_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("bot_profiles.id"), index=True, nullable=True)
    username: Mapped[str] = mapped_column(String(32), index=True, nullable=False)

    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    punctuation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    numbers: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    adjusted_wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    result_date: Mapped[datetime] = mapped_column(UTCDateTime(), index=True, nullable=False)
    season_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("seasons.id"), index=True, nullable=True)

    reviewed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    flagged: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class TypingStatistic(Base, TimestampMixin):
    """Per-user aggregate statistics row, updated incrementally on each valid result."""

    __tablename__ = "typing_statistics"

    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), primary_key=True)
    total_tests: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_time_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_words: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_errors: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    wpm_sum: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    accuracy_sum: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    best_wpm: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    best_accuracy: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    last_test_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class DailyActivity(Base, TimestampMixin):
    __tablename__ = "daily_activities"
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_daily_activity_user_day"),)

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=False)
    day: Mapped[str] = mapped_column(String(10), nullable=False)  # YYYY-MM-DD
    tests: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    time_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    words: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    errors: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class SuspiciousResult(Base, TimestampMixin):
    __tablename__ = "suspicious_results"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    result_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("test_results.id"), unique=True, nullable=False)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=False)
    reasons: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[str] = mapped_column(Text, nullable=True)
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reviewed_by: Mapped[str | None] = mapped_column(CHAR(36), nullable=True)
