from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class AchievementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    key: str
    name: str
    description: str
    category: str
    icon: str


class UserAchievementOut(BaseModel):
    achievement: AchievementOut
    unlocked_at: datetime | None = None
    progress: float | None = None
    progress_target: float | None = None


class AchievementListOut(BaseModel):
    total: int
    unlocked: int
    items: list[UserAchievementOut]