from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.database import Base
from app.models.mixins import TimestampMixin
from app.models.test import new_uuid
from app.models.types import UTCDateTime


class BotProfile(Base, TimestampMixin):
    """A non-human leaderboard opponent.

    Bots deliberately do not have a row in ``users``. They have no password,
    no email, and no refresh session, so they cannot authenticate. Their
    leaderboard entries use ``bot_id`` instead of ``user_id`` and never enter
    achievements, prestige, personal bests, seasonal titles, or title awards.
    """

    __tablename__ = "bot_profiles"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=new_uuid)
    username: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    bot_title: Mapped[str] = mapped_column(String(80), nullable=False)
    skill_level: Mapped[str] = mapped_column(String(16), nullable=False)
    base_wpm: Mapped[float] = mapped_column(Float, nullable=False)
    base_accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    tests_completed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_generated_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    last_active_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)