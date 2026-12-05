from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models import User
from app.schemas.learning import (
    AttemptRequest,
    DailyGoalRequest,
    LessonContentRequest,
    PlacementRequest,
    PracticeContentRequest,
    PracticeSessionRequest,
)
from app.services import learning as learning_service

router = APIRouter(prefix="/api/learning", tags=["learning"])


def _not_found(exc: ValueError):
    return HTTPException(status_code=404, detail=str(exc))


@router.get("/dashboard")
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return learning_service.build_dashboard(db, user)


@router.get("/lessons/{lesson_id}")
def lesson_detail(
    lesson_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return learning_service.build_lesson_detail(db, user, lesson_id)
    except ValueError as e:
        raise _not_found(e) from e


@router.post("/lessons/{lesson_id}/content")
def regenerate_lesson(
    lesson_id: str,
    body: LessonContentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return learning_service.build_lesson_detail(db, user, lesson_id, focus_keys=body.focus_keys)
    except ValueError as e:
        raise _not_found(e) from e


@router.post("/attempts")
def submit_attempt(
    body: AttemptRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return learning_service.submit_attempt(
            db=db,
            user=user,
            lesson_id=body.lesson_id,
            test_metrics=body.test_metrics.model_dump(),
            key_stats=[s.model_dump() for s in body.key_stats],
            total_correct=body.total_correct,
            total_incorrect=body.total_incorrect,
            source=body.source,
        )
    except ValueError as e:
        raise _not_found(e) from e


@router.post("/placement")
def submit_placement(
    body: PlacementRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return learning_service.apply_placement(db, user, body.metrics.model_dump())


@router.post("/practice/content")
def practice_content(
    body: PracticeContentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return learning_service.generate_practice_content(db, user.id, body.mode, body.focus_keys)


@router.post("/practice/sessions")
def submit_practice_session(
    body: PracticeSessionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return learning_service.record_practice_session(db, user, body.model_dump())


@router.get("/stats")
def learning_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return learning_service.build_learning_stats(db, user)


@router.patch("/goal")
def set_daily_goal(
    body: DailyGoalRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    progress = learning_service.get_or_create_progress(db, user)
    progress.daily_goal_minutes = body.minutes
    db.commit()
    return {"daily_goal_minutes": progress.daily_goal_minutes}
