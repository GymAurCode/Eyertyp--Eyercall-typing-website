from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Float, ForeignKey, Index, String, Integer, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.types import UTCDateTime, utcnow


def new_uuid() -> str:
    return str(uuid.uuid4())


class Season(Base, TimestampMixin):
    __tablename__ = "seasons"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    season_number: Mapped[int] = mapped_column(Integer, unique=True, index=True, nullable=False)
    start_at: Mapped[datetime] = mapped_column(UTCDateTime(), index=True, nullable=False)
    end_at: Mapped[datetime] = mapped_column(UTCDateTime(), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", index=True, nullable=False)  # active, completed


class SeasonCoordinator(Base):
    __tablename__ = "season_coordinator"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)


class UserTitle(Base, TimestampMixin):
    __tablename__ = "user_titles"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "title_id", "season_id", name="uq_user_title_ownership"
        ),
        # SQL treats NULL season_id values as distinct, so the ownership
        # unique constraint alone cannot stop duplicate global title rows.
        Index(
            "uq_user_title_global",
            "user_id",
            "title_id",
            unique=True,
            sqlite_where=text("season_id IS NULL"),
            postgresql_where=text("season_id IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), index=True, nullable=False)
    title_id: Mapped[str] = mapped_column(String(64), nullable=False) # E.g., "global_s1_rank1"
    season_id: Mapped[str | None] = mapped_column(CHAR(36), ForeignKey("seasons.id"), index=True, nullable=True)
    earned_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    renewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class SeasonFinalStanding(Base, TimestampMixin):
    """The verified top-10 finishing order of a completed season.

    It is written once, when the season is finalized, so progress checks and
    later audits do not depend on live entries that may be flagged afterwards.
    """

    __tablename__ = "season_final_standings"
    __table_args__ = (
        UniqueConstraint("season_id", "rank", name="uq_season_final_standing_rank"),
        UniqueConstraint("season_id", "user_id", name="uq_season_final_standing_user"),
        Index("ix_season_final_standings_user", "user_id", "season_id"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    season_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("seasons.id"), index=True, nullable=False
    )
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id"), index=True, nullable=False
    )
    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    result_date: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class EquippedTitle(Base, TimestampMixin):
    __tablename__ = "equipped_titles"

    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), primary_key=True)
    title_id: Mapped[str] = mapped_column(String(64), nullable=False)
