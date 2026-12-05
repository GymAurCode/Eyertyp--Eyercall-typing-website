from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.game import GameProgress
from app.models.user import User

router = APIRouter(prefix="/api/games", tags=["games"])


class GameProgressItem(BaseModel):
    best_score: int
    games_played: int
    highest_score: int
    total_play_time_ms: int
    last_played_at: str | None


class GameProgressResponse(BaseModel):
    progress: dict[str, GameProgressItem]


class UpdateProgressRequest(BaseModel):
    score: int


@router.get("/progress", response_model=GameProgressResponse)
def get_progress(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(GameProgress).filter(
        GameProgress.user_id == user.id
    ).all()

    progress = {}
    for row in rows:
        progress[row.game_id] = GameProgressItem(
            best_score=row.best_score,
            games_played=row.games_played,
            highest_score=row.highest_score,
            total_play_time_ms=row.total_play_time_ms,
            last_played_at=row.last_played_at.isoformat() if row.last_played_at else None,
        )

    return GameProgressResponse(progress=progress)


@router.post("/progress/{game_id}")
def update_progress(
    game_id: str,
    req: UpdateProgressRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(GameProgress).filter(
        GameProgress.user_id == user.id,
        GameProgress.game_id == game_id,
    ).first()

    if not row:
        row = GameProgress(
            user_id=user.id,
            game_id=game_id,
        )
        db.add(row)

    row.games_played += 1
    row.highest_score = max(row.highest_score, req.score)
    row.best_score = max(row.best_score, req.score)
    row.last_played_at = datetime.now(timezone.utc)

    db.commit()
    return {"status": "ok"}
