from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.types import UTCDateTime, utcnow


def new_release_id() -> str:
    return str(uuid.uuid4())


class ReleaseUpdate(Base, TimestampMixin):
    __tablename__ = "release_updates"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'published')",
            name="ck_release_updates_status",
        ),
        Index("ix_release_updates_status_published_at", "status", "published_at"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_release_id)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    version: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), default="draft", server_default=text("'draft'"), nullable=False
    )
    is_featured: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    release_date: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), default=utcnow, onupdate=utcnow, nullable=False
    )
    created_by: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    entries: Mapped[list[ReleaseUpdateEntry]] = relationship(
        back_populates="release_update",
        order_by="ReleaseUpdateEntry.display_order",
        cascade="all, delete-orphan",
    )
    reads: Mapped[list[UserReleaseRead]] = relationship(
        back_populates="release_update",
        cascade="all, delete-orphan",
    )


class ReleaseUpdateEntry(Base):
    __tablename__ = "release_update_entries"
    __table_args__ = (
        CheckConstraint(
            "category IN ('New Feature', 'Bug Fix', 'Improvement', 'Performance', "
            "'UI/UX Update', 'Security', 'General Update')",
            name="ck_release_update_entries_category",
        ),
        CheckConstraint("display_order >= 0", name="ck_release_update_entries_order"),
        Index("ix_release_update_entries_release_update_id", "release_update_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    release_update_id: Mapped[str] = mapped_column(
        CHAR(36),
        ForeignKey("release_updates.id", ondelete="CASCADE"),
        nullable=False,
    )
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)

    release_update: Mapped[ReleaseUpdate] = relationship(back_populates="entries")


class UserReleaseRead(Base):
    __tablename__ = "user_release_reads"
    __table_args__ = (
        Index("ix_user_release_reads_release_update_id", "release_update_id"),
    )

    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    release_update_id: Mapped[str] = mapped_column(
        CHAR(36),
        ForeignKey("release_updates.id", ondelete="CASCADE"),
        primary_key=True,
    )
    read_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utcnow)

    release_update: Mapped[ReleaseUpdate] = relationship(back_populates="reads")
