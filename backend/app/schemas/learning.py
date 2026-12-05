from pydantic import BaseModel, Field


class KeyStat(BaseModel):
    key: str
    correct: int = 0
    incorrect: int = 0


class TestMetrics(BaseModel):
    wpm: float = 0.0
    accuracy: float = 0.0
    consistency: float = 0.0
    errors: int = 0
    correct_chars: int = 0
    incorrect_chars: int = 0
    extra_chars: int = 0
    elapsed_ms: int = 0


class AttemptRequest(BaseModel):
    lesson_id: str
    test_metrics: TestMetrics = TestMetrics()
    key_stats: list[KeyStat] = []
    total_correct: int = 0
    total_incorrect: int = 0
    source: str = Field(default="lesson", pattern=r"^(lesson|placement)$")


class LessonContentRequest(BaseModel):
    focus_keys: list[str] = []


class PracticeContentRequest(BaseModel):
    mode: str = "mixed"
    focus_keys: list[str] = []


class PracticeSessionRequest(BaseModel):
    mode: str = "mixed"
    duration_ms: int = 0
    chars: int = 0
    errors: int = 0
    accuracy: float = 0.0
    wpm: float = 0.0
    focus_keys: list[str] = []


class PlacementRequest(BaseModel):
    metrics: TestMetrics = TestMetrics()


class DailyGoalRequest(BaseModel):
    minutes: int = Field(..., ge=1, le=240)
