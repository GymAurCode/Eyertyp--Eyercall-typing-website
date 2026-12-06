from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

Period = Literal["daily", "weekly", "monthly", "all_time"]


class PrestigeInfo(BaseModel):
    tier: str
    name: str
    color: str


class TitleBadgeInfo(BaseModel):
    title_id: str
    name: str
    tier: str
    color: str
    secondary_color: str | None = None
    glow: str | None = None
    animation: str = "none"
    season_id: str | None = None
    season_number: int | None = None
    expires_at: str | None = None
    is_synthetic: bool = False


class LeaderboardItem(BaseModel):
    rank: int
    username: str
    avatar_url: str | None = None
    wpm: float
    accuracy: float
    tests: int = 0
    result_date: str | None = None
    prestige: PrestigeInfo | None = None
    title: TitleBadgeInfo | None = None
    # Public bot marker. The internal bot_id is deliberately never exposed.
    is_bot: bool = False
    bot_title: str | None = None
    is_synthetic: bool = False
    is_competition: bool = False


class UserBest(BaseModel):
    wpm: float
    accuracy: float
    rank: int | None = None
    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    is_synthetic: bool = False


class LeaderboardOut(BaseModel):
    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    period: str
    items: list[LeaderboardItem]
    total_players: int = 0
    user_rank: int | None = None
    user_best: UserBest | None = None


class LeaderboardConfig(BaseModel):
    mode: str
    duration_seconds: int | None = None
    word_count: int | None = None
    period: Period = "all_time"
