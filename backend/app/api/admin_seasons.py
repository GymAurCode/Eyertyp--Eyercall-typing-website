from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from app.api.deps import require_admin
from app.database import get_db
from app.models import Season, User
from app.schemas.auth import MessageResponse
from pydantic import BaseModel
from app.services.season import finalize_expired_season

router = APIRouter(prefix="/api/admin/seasons", tags=["admin"])

class SeasonCreate(BaseModel):
    season_number: int
    start_at: datetime
    end_at: datetime

@router.post("", response_model=MessageResponse)
def create_season(
    body: SeasonCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    if body.start_at >= body.end_at:
        raise HTTPException(status_code=400, detail="Start date must be before end date")

    existing = db.query(Season).filter(
        (Season.start_at <= body.end_at) & (Season.end_at >= body.start_at)
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Season overlaps with existing season")

    season = Season(
        season_number=body.season_number,
        start_at=body.start_at,
        end_at=body.end_at,
        status="active"
    )
    db.add(season)
    db.commit()
    return MessageResponse(message="Season created")

@router.post("/{season_id}/finalize", response_model=MessageResponse)
def finalize_season(
    season_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    season = db.get(Season, season_id)
    if not season:
        raise HTTPException(status_code=404, detail="Season not found")
    if season.status == "completed":
        return MessageResponse(message="Season already finalized")
    if not finalize_expired_season(db, season):
        raise HTTPException(status_code=400, detail="Season has not ended")
    db.commit()
    return MessageResponse(message="Season finalized and rewards distributed")
