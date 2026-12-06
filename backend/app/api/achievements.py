from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models import Achievement, User, UserAchievement
from app.schemas.achievement import AchievementListOut, AchievementOut, UserAchievementOut
from app.services.achievements import (
    achievement_progress,
    evaluate_title_achievements,
)

router = APIRouter(prefix="/api/achievements", tags=["achievements"])


@router.get("", response_model=AchievementListOut)
def my_achievements(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    evaluate_title_achievements(db, user.id, datetime.now(timezone.utc))
    unlocked_rows = (
        db.query(UserAchievement)
        .filter(UserAchievement.user_id == user.id)
        .order_by(UserAchievement.unlocked_at.desc())
        .all()
    )
    unlocked_by_id = {ua.achievement_id.rstrip(): ua for ua in unlocked_rows}
    catalog = db.query(Achievement).order_by(Achievement.created_at).all()

    items = []
    for ach in catalog:
        ua = unlocked_by_id.get(ach.id.rstrip())
        progress = achievement_progress(db, user.id, ach)
        if ua is not None and ach.target_value:
            progress = float(ach.target_value)
        items.append(
            UserAchievementOut(
                achievement=AchievementOut(
                    id=ach.id,
                    key=ach.key,
                    name=ach.name,
                    description=ach.description,
                    category=ach.category,
                    icon=ach.icon,
                ),
                unlocked_at=ua.unlocked_at if ua else None,
                progress=progress,
                progress_target=float(ach.target_value) if progress is not None else None,
            )
        )
    unlocked = len(unlocked_rows)
    db.commit()
    return AchievementListOut(total=len(items), unlocked=unlocked, items=items)