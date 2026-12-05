from sqlalchemy import JSON, Text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import CHAR

from app.models.mixins import TimestampMixin
from app.database import Base


class TextDataset(Base, TimestampMixin):
    """Typing text datasets (word lists, quotes, sentences) per language."""

    __tablename__ = "text_datasets"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True)
    kind: Mapped[str] = mapped_column(Text, nullable=False)  # words | quote | sentence
    language: Mapped[str] = mapped_column(Text, default="en", nullable=False)
    name: Mapped[str] = mapped_column(Text, default="default", nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    content: Mapped[dict] = mapped_column(JSON, nullable=False)  # {"words": [...]} | {"quotes": [...]}


class UserSetting(Base, TimestampMixin):
    __tablename__ = "user_settings"

    user_id: Mapped[str] = mapped_column(CHAR(36), primary_key=True)
    settings: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
