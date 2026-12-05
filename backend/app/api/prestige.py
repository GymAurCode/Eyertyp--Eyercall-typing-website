"""Prestige title API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_user
from app.database import get_db
from app.models import User
from app.services.prestige import (
    PrestigeTier,
    get_prestige_info,
    get_prestige_history,
    get_all_tiers,
    get_or_create_prestige,
)

router = APIRouter(prefix="/api/prestige", tags=["prestige"])


class PrestigeInfoOut(BaseModel):
    tier: str
    name: str
    description: str
    color: str
    animation: str
    earned_at: str
    stats: dict


class PrestigeHistoryItem(BaseModel):
    previous_tier: str | None
    new_tier: str
    change_reason: str
    wpm: float
    accuracy: float
    rank: int
    total_players: int
    consecutive_top3: int
    consecutive_top10: int
    consecutive_top100: int
    created_at: str


class PrestigeTierDef(BaseModel):
    tier: str
    name: str
    description: str
    color: str
    animation: str
    requirements: dict


@router.get("/me", response_model=PrestigeInfoOut)
def my_prestige(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get current user's prestige title information."""
    info = get_prestige_info(db, user.id)
    return PrestigeInfoOut(**info)


@router.get("/me/history", response_model=list[PrestigeHistoryItem])
def my_prestige_history(
    limit: int = Query(10, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get current user's prestige title change history."""
    history = get_prestige_history(db, user.id, limit=limit)
    return [PrestigeHistoryItem(**item) for item in history]


@router.get("/user/{username}", response_model=PrestigeInfoOut)
def user_prestige(
    username: str,
    db: Session = Depends(get_db),
):
    """Get a user's prestige title information (public)."""
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    info = get_prestige_info(db, user.id)
    return PrestigeInfoOut(**info)


@router.get("/tiers", response_model=list[PrestigeTierDef])
def list_tiers():
    """Get all prestige tier definitions."""
    tiers = get_all_tiers()
    return [PrestigeTierDef(**tier) for tier in tiers]
