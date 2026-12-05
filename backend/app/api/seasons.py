from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models import EquippedTitle, Season, User, UserTitle
from app.services.season import get_current_season
from app.services.titles import evaluate_titles, is_active, title_catalog

router = APIRouter(prefix="/api/seasons", tags=["seasons"])
logger = logging.getLogger("typeforge")


class EquippedTitleUpdate(BaseModel):
    title_id: str | None


def _season_payload(season: Season, current_id: str | None) -> dict:
    return {
        "id": season.id,
        "season_number": season.season_number,
        "start_at": season.start_at.isoformat(),
        "end_at": season.end_at.isoformat(),
        "status": season.status,
        "is_current": season.id == current_id,
    }


@router.get("")
def list_seasons(db: Session = Depends(get_db)):
    current = get_current_season(db)
    seasons = db.query(Season).order_by(Season.season_number.desc()).all()
    db.commit()
    return {
        "current_season_id": current.id if current else None,
        "seasons": [_season_payload(season, current.id if current else None) for season in seasons],
    }


@router.get("/titles/me")
def my_titles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    try:
        evaluate_titles(db, now)
    except Exception:
        # Award calculation is maintenance work. Existing ownership is still
        # valid and must remain readable; log the real failure and retry on the
        # next request instead of returning an opaque 500.
        db.rollback()
        logger.exception("Title evaluation failed; returning existing owned titles")
    catalog = title_catalog(db, user, now)
    owned = sorted(
        [entry for entry in catalog if entry["owned"]],
        key=lambda entry: (entry.get("earned_at") or "", entry["title_id"]),
        reverse=True,
    )
    equipped = db.get(EquippedTitle, user.id)
    result = [
        {
            "title_id": title["title_id"],
            "season_id": title.get("season_id"),
            "season_number": title.get("season_number"),
            "name": title["name"],
            "description": title["description"],
            "tier": title["tier"],
            "rarity": title["rarity"],
            "color": title["color"],
            "secondary_color": title["secondary_color"],
            "glow": title["glow"],
            "animation": title["animation"],
            "earned_at": title["earned_at"],
            "expires_at": title["expires_at"],
            "expired": title["expired"],
            "is_synthetic": title.get("is_synthetic", False),
            "equipped": equipped is not None
            and equipped.title_id == title["title_id"]
            and not title["expired"],
        }
        for title in owned
    ]
    db.commit()
    return {
        "titles": result,
        "catalog": catalog,
        "equipped_title_id": equipped.title_id if equipped else None,
    }


@router.patch("/titles/me/equipped")
def set_equipped_title(
    body: EquippedTitleUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    if body.title_id is not None:
        owned = (
            db.query(UserTitle)
            .filter(UserTitle.user_id == user.id, UserTitle.title_id == body.title_id)
            .all()
        )
        if not owned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You have not earned this title",
            )
        if not any(is_active(title.expires_at, now) for title in owned):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This title has expired",
            )

        equipped = db.get(EquippedTitle, user.id)
        if equipped is None:
            db.add(EquippedTitle(user_id=user.id, title_id=body.title_id))
        else:
            equipped.title_id = body.title_id
    else:
        equipped = db.get(EquippedTitle, user.id)
        if equipped is not None:
            db.delete(equipped)

    db.commit()
    return {"equipped_title_id": body.title_id}
