from __future__ import annotations

"""Admin learning management: course/lesson CRUD, learner progress overview, and
weak-key statistics. Provides the architecture for admins to author lessons
without frontend changes."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.database import get_db
from app.models import (
    LearningConfig,
    LearningLevel,
    LearningLesson,
    LessonStep,
    User,
)
from app.services import learning as learning_service
from app.services.learning_course import ensure_learning_course

router = APIRouter(prefix="/api/admin/learning", tags=["admin-learning"])


class LevelUpsert(BaseModel):
    id: str
    position: int = 1
    title: str
    subtitle: str = ""
    description: str = ""
    icon: str = "book"
    color: str = "accent"
    published: bool = True


class LessonUpsert(BaseModel):
    id: str
    level_id: str
    position: int = 1
    title: str
    summary: str = ""
    kind: str = "keys"
    target_keys: list[str] = []
    allowed_keys: list[str] = []
    required_accuracy: float = 90.0
    required_wpm: float = 10.0
    required_consistency: float = 0.0
    min_repetitions: int = 20
    config: dict = Field(default_factory=dict)
    published: bool = True


class StepUpsert(BaseModel):
    position: int
    type: str
    title: str | None = None
    config: dict = Field(default_factory=dict)


class LessonStepsPatch(BaseModel):
    steps: list[StepUpsert]


class ConfigPatch(BaseModel):
    key: str
    value: dict


@router.get("/stats")
def learner_stats(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    from app.models import LessonAttempt, UserLearningProgress

    total_users = db.query(UserLearningProgress).count()
    total_attempts = db.query(LessonAttempt).count()
    passed = db.query(LessonAttempt).filter(LessonAttempt.passed.is_(True)).count()
    lessons = db.query(LearningLesson).count()
    weak = learning_service.all_key_mastery_stats(db)
    return {
        "learners": total_users,
        "total_lessons": lessons,
        "total_attempts": total_attempts,
        "passed_attempts": passed,
        "weak_keys": weak,
    }


@router.get("/levels")
def list_levels(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    levels = learning_service.ordered_levels(db)
    return [
        {
            "id": l.id,
            "position": l.position,
            "title": l.title,
            "subtitle": l.subtitle,
            "description": l.description,
            "icon": l.icon,
            "color": l.color,
            "published": l.published,
        }
        for l in levels
    ]


@router.post("/levels", status_code=201)
def create_level(body: LevelUpsert, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    existing = db.query(LearningLevel).filter(LearningLevel.id == body.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Level id already exists")
    level = LearningLevel(
        id=body.id,
        course_id="typing-academy",
        position=body.position,
        code=body.id,
        title=body.title,
        subtitle=body.subtitle,
        description=body.description,
        icon=body.icon,
        color=body.color,
        published=body.published,
    )
    db.add(level)
    db.commit()
    return {"id": level.id}


@router.patch("/levels/{level_id}")
def update_level(level_id: str, body: LevelUpsert, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    level = db.get(LearningLevel, level_id)
    if level is None:
        raise HTTPException(status_code=404, detail="Level not found")
    for field in ("position", "title", "subtitle", "description", "icon", "color", "published"):
        setattr(level, field, getattr(body, field))
    db.commit()
    return {"id": level.id}


@router.get("/lessons")
def list_lessons(
    level_id: str | None = Query(None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(LearningLesson)
    if level_id:
        query = query.filter(LearningLesson.level_id == level_id)
    lessons = query.order_by(LearningLesson.level_id, LearningLesson.position).all()
    return [
        {
            "id": l.id,
            "level_id": l.level_id,
            "position": l.position,
            "title": l.title,
            "summary": l.summary,
            "kind": l.kind,
            "target_keys": l.target_keys,
            "allowed_keys": l.allowed_keys,
            "required_accuracy": l.required_accuracy,
            "required_wpm": l.required_wpm,
            "min_repetitions": l.min_repetitions,
            "config": l.config,
            "published": l.published,
        }
        for l in lessons
    ]


@router.post("/lessons", status_code=201)
def create_lesson(body: LessonUpsert, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    existing = db.query(LearningLesson).filter(LearningLesson.id == body.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Lesson id already exists")
    lesson = LearningLesson(
        id=body.id,
        level_id=body.level_id,
        position=body.position,
        code=body.id,
        title=body.title,
        summary=body.summary,
        kind=body.kind,
        target_keys=body.target_keys,
        allowed_keys=body.allowed_keys,
        required_accuracy=body.required_accuracy,
        required_wpm=body.required_wpm,
        required_consistency=body.required_consistency,
        min_repetitions=body.min_repetitions,
        config=body.config,
        published=body.published,
    )
    db.add(lesson)
    db.flush()
    for i, stype in enumerate(["intro", "keys", "combinations", "test"], start=1):
        db.add(LessonStep(id=f"{body.id}-{stype}", lesson_id=body.id, position=i, type=stype, title=stype, config={}))
    db.commit()
    return {"id": lesson.id}


@router.patch("/lessons/{lesson_id}")
def update_lesson(lesson_id: str, body: LessonUpsert, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    lesson = db.get(LearningLesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Lesson not found")
    for field in ("position", "title", "summary", "kind", "target_keys", "allowed_keys", "required_accuracy", "required_wpm", "required_consistency", "min_repetitions", "config", "published"):
        setattr(lesson, field, getattr(body, field))
    db.commit()
    return {"id": lesson.id}


@router.patch("/lessons/{lesson_id}/steps")
def update_lesson_steps(lesson_id: str, body: LessonStepsPatch, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    lesson = db.get(LearningLesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Lesson not found")
    existing = {s.position: s for s in db.query(LessonStep).filter(LessonStep.lesson_id == lesson_id).all()}
    for item in body.steps:
        step = existing.get(item.position)
        if step is None:
            step = LessonStep(id=f"{lesson_id}-{item.type}", lesson_id=lesson_id, position=item.position, type=item.type, title=item.title, config=item.config)
            db.add(step)
        else:
            step.type = item.type
            step.title = item.title
            step.config = item.config
    db.commit()
    return {"ok": True}


@router.get("/configs")
def get_configs(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(LearningConfig).all()
    return {r.key: r.value for r in rows}


@router.patch("/configs")
def patch_config(body: ConfigPatch, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.query(LearningConfig).filter(LearningConfig.key == body.key).first()
    if row is None:
        row = LearningConfig(key=body.key, value=body.value)
        db.add(row)
    else:
        row.value = body.value
    db.commit()
    return {"key": body.key, "value": row.value}


@router.post("/reseed")
def reseed(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Idempotently refresh levels/lessons/steps from the bundled curriculum."""
    ensure_learning_course(db)
    return {"ok": True}
