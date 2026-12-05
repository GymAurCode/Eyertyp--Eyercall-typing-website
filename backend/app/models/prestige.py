from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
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


class PrestigeTitle(Base, TimestampMixin):
    """Tracks a user's current prestige tier and streak information."""

    __tablename__ = "prestige_titles"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id"), unique=True, index=True, nullable=False
    )

    # Current tier: "dominant", "legendary", "mythical", "transcendent", "eternal"
    current_tier: Mapped[str] = mapped_column(String(20), default="dominant", nullable=False)

    # Streak tracking
    consecutive_top3: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consecutive_top10: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consecutive_top100: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Performance metrics for tier calculation
    best_wpm_streak: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_top3_finishes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_top10_finishes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_top100_finishes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Timestamps
    tier_earned_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
    last_evaluated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class PrestigeTitleHistory(Base, TimestampMixin):
    """History of prestige title changes for audit and achievement display."""

    __tablename__ = "prestige_title_history"
    __table_args__ = (
        Index("ix_prestige_history_user_created", "user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id"), index=True, nullable=False
    )

    # Title change info
    previous_tier: Mapped[str | None] = mapped_column(String(20), nullable=True)
    new_tier: Mapped[str] = mapped_column(String(20), nullable=False)
    change_reason: Mapped[str] = mapped_column(String(50), nullable=False)

    # Context at time of change
    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    total_players: Mapped[int] = mapped_column(Integer, nullable=False)

    # Streak info at time of change
    consecutive_top3: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consecutive_top10: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consecutive_top100: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Result reference
    result_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("test_results.id"), index=True, nullable=False
    )
