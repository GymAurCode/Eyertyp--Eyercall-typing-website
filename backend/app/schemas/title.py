from __future__ import annotations

from pydantic import BaseModel


class TitleVisualOut(BaseModel):
    """Compact equipped-title payload attached to player-facing records."""

    title_id: str
    name: str
    description: str | None = None
    category: str | None = None
    rarity: str | None = None
    tier: str
    color: str
    secondary_color: str | None = None
    glow: str | None = None
    animation: str | None = None
    season_id: str | None = None
    season_number: int | None = None
    expires_at: str | None = None
    is_synthetic: bool = False
