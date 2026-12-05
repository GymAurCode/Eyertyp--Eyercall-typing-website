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
    Index,
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.types import UTCDateTime, utcnow


def new_uuid() -> str:
    return str(uuid.uuid4())


class Room(Base, TimestampMixin):
    __tablename__ = "multiplayer_rooms"
    __table_args__ = (
        Index("ix_room_code", "room_code"),
        Index("ix_room_status", "status"),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    room_code: Mapped[str] = mapped_column(String(8), unique=True, nullable=False)
    host_user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), nullable=False)
    room_name: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), default="waiting", nullable=False)

    # Room settings (JSON blob)
    countdown_duration: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    test_duration: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    mode: Mapped[str] = mapped_column(String(16), default="time", nullable=False)
    punctuation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    numbers: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    stop_on_error: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    max_players: Mapped[int] = mapped_column(Integer, default=8, nullable=False)

    expires_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)


class RoomPlayer(Base, TimestampMixin):
    __tablename__ = "multiplayer_room_players"
    __table_args__ = (
        Index("ix_rp_room_user", "room_id", "user_id", unique=True),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    room_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), nullable=False)
    is_ready: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_connected: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_host: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    joined_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
    last_seen: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class MultiplayerChallenge(Base, TimestampMixin):
    __tablename__ = "multiplayer_challenges"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    room_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="en", nullable=False)
    mode: Mapped[str] = mapped_column(String(16), default="time", nullable=False)
    duration: Mapped[int] = mapped_column(Integer, nullable=False)
    countdown: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class ChallengeResult(Base, TimestampMixin):
    __tablename__ = "multiplayer_challenge_results"
    __table_args__ = (
        Index("ix_cr_challenge_user", "challenge_id", "user_id", unique=True),
    )

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    challenge_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("multiplayer_challenges.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), nullable=False)
    wpm: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    errors: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    characters: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    correct_chars: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_time: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    keystrokes: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    rank: Mapped[int | None] = mapped_column(Integer, nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class RoomMessage(Base, TimestampMixin):
    __tablename__ = "multiplayer_room_messages"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    room_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(CHAR(36), ForeignKey("users.id"), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
