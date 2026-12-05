from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Mode = Literal["time", "words", "quote", "custom"]
ResultStatus = Literal["valid", "suspicious", "rejected"]


class TestStartRequest(BaseModel):
    mode: Mode
    duration_seconds: int | None = Field(default=None, ge=1, le=600)
    word_count: int | None = Field(default=None, ge=1, le=500)
    language: str = "en"
    punctuation: bool = False
    numbers: bool = False
    stop_on_error: bool = False

    @model_validator(mode="after")
    def validate_config(self) -> "TestStartRequest":
        if self.mode in ("time", "custom") and not self.duration_seconds:
            raise ValueError("time/custom mode requires duration_seconds")
        if self.mode in ("words", "custom") and not self.word_count:
            raise ValueError("words/custom mode requires word_count")
        return self


class Keystroke(BaseModel):
    k: str = Field(max_length=4)
    t: Literal["c", "b"]  # c = character, b = backspace
    ms: int = Field(ge=0)


class TestCompleteRequest(BaseModel):
    keystrokes: list[Keystroke] = Field(min_length=1, max_length=20000)
    client_started_at: int | None = Field(default=None, ge=0)
    client_elapsed_ms: int | None = Field(default=None, ge=0)


class TestResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    language: str = "en"
    punctuation: bool = False
    numbers: bool = False
    raw_wpm: float
    adjusted_wpm: float
    accuracy: float
    consistency: float
    correct_chars: int
    incorrect_chars: int
    extra_chars: int
    missed_chars: int
    backspaces: int
    errors: int
    total_keystrokes: int
    total_words: int
    elapsed_ms: int
    started_at: datetime
    completed_at: datetime
    result_status: str
    is_perfect: bool
    is_personal_best: bool
    created_at: datetime


class NewAchievementOut(BaseModel):
    key: str
    name: str
    icon: str


class PersonalBestCelebrationOut(BaseModel):
    is_new_record: bool
    is_match: bool
    is_first_result: bool
    new_wpm: float
    previous_wpm: float | None = None
    wpm_diff: float
    accuracy: float
    mode_label: str


class PrestigeUpgradeOut(BaseModel):
    new_tier: str
    name: str
    description: str
    color: str
    animation: str


class TestCompleteOut(BaseModel):
    status: ResultStatus
    reasons: list[str] = []
    result: TestResultOut
    personal_best: PersonalBestSummary | None = None
    is_new_personal_best: bool = False
    personal_best_celebration: PersonalBestCelebrationOut | None = None
    prestige_upgrade: PrestigeUpgradeOut | None = None
    rank: dict | None = None
    new_achievements: list[NewAchievementOut] = []


class PersonalBestSummary(BaseModel):
    wpm: float
    accuracy: float


class TestHistoryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    created_at: datetime
    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    language: str = "en"
    punctuation: bool = False
    numbers: bool = False
    raw_wpm: float
    adjusted_wpm: float
    accuracy: float
    consistency: float = 0.0
    correct_chars: int = 0
    incorrect_chars: int = 0
    extra_chars: int = 0
    missed_chars: int = 0
    errors: int
    elapsed_ms: int
    result_status: str
    is_personal_best: bool
    total_words: int


class TestHistoryOut(BaseModel):
    items: list[TestHistoryItem]
    total: int
    page: int
    page_size: int
    pages: int