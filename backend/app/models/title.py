from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Float, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.types import UTCDateTime, utcnow


def new_uuid() -> str:
    return str(uuid.uuid4())


class DailyLeaderboardSnapshot(Base, TimestampMixin):
    """A verified, UTC-day-stamped copy of a leaderboard's ranked users.

    The rows hold the dataset a board actually rendered at snapshot time, not
    the live values: a result that later becomes flagged no longer changes an
    already-verified day. rank is 1-based within snapshot_date and board_key.
    Only the top 10 are retained; that is the deepest rank any title or
    title-related achievement needs.
    """

    __tablename__ = "daily_leaderboard_snapshots"
    __table_args__ = (
        UniqueConstraint(
            "snapshot_date", "board_key", "rank", name="uq_snapshot_date_board_rank"
        ),
        Index("ix_snapshots_lookup", "snapshot_date", "board_key", "rank"),
        Index("ix_snapshots_season_user", "season_id", "board_key", "user_id"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    snapshot_date: Mapped[str] = mapped_column(String(10), index=True, nullable=False)
    board_key: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    word_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    season_id: Mapped[str | None] = mapped_column(
        CHAR(36), ForeignKey("seasons.id"), index=True, nullable=True
    )
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id"), index=True, nullable=False
    )
    username: Mapped[str] = mapped_column(String(32), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    result_date: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class TitleAwardEvent(Base, TimestampMixin):
    """Append-only audit trail for every first-time title award.

    UserTitle is the current ownership record and can be extended on a
    renewal. This table records when a title was first earned so a renewal can
    never erase the original earning date from the player's history.
    """

    __tablename__ = "title_award_events"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "title_id", "season_id", "reason", name="uq_title_award_event"
        ),
        Index(
            "uq_title_award_event_global",
            "user_id",
            "title_id",
            "reason",
            unique=True,
            sqlite_where=text("season_id IS NULL"),
            postgresql_where=text("season_id IS NULL"),
        ),
        Index("ix_title_award_events_user", "user_id", "awarded_at"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id"), index=True, nullable=False
    )
    title_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    season_id: Mapped[str | None] = mapped_column(
        CHAR(36), ForeignKey("seasons.id"), index=True, nullable=True
    )
    season_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    snapshot_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    reason: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    awarded_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
