from __future__ import annotations

from datetime import datetime
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.title import TitleVisualOut


class PersonalBestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    language: str = "en"
    punctuation: bool = False
    numbers: bool = False
    wpm: float
    accuracy: float
    updated_at: datetime


class UserSummary(BaseModel):
    id: str
    username: str
    display_name: str | None = None
    avatar_url: str | None = None


class DisplayNameUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=50)

    @field_validator("display_name", mode="before")
    @classmethod
    def normalize_display_name(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        normalized = value.strip()
        if any(unicodedata.category(character) in {"Cc", "Cs"} for character in normalized):
            raise ValueError("Display name cannot contain control characters.")
        return normalized


class ProfileStats(BaseModel):
    total_tests: int = 0
    total_time_ms: int = 0
    total_chars: int = 0
    total_words: int = 0
    total_errors: int = 0
    avg_wpm: float = 0.0
    best_wpm: float = 0.0
    avg_accuracy: float = 0.0
    best_accuracy: float = 0.0


class ProfileOut(BaseModel):
    user: UserSummary
    stats: ProfileStats
    personal_bests: list[PersonalBestOut]
    recent_results: list[dict]
    title: TitleVisualOut | None = None