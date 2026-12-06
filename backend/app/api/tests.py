from __future__ import annotations

from math import ceil

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_user
from app.config import get_settings
from app.database import get_db
from app.models import TestResult, TestSession, User
from app.rate_limit import client_key, get_rate_limiter
from app.schemas.test import (
    TestCompleteRequest,
    TestCompleteOut,
    TestHistoryItem,
    TestHistoryOut,
    TestResultOut,
    TestStartRequest,
)
from app.services import results as results_service
from app.services.replay import KeystrokeEvent
from app.services.results import AlreadyCompletedError

settings = get_settings()
router = APIRouter(prefix="/api/tests", tags=["tests"])


def _rate_limit(request: Request, limit: int, bucket: str) -> None:
    limiter = get_rate_limiter()
    allowed, _ = limiter.allow(f"{bucket}:{client_key(request)}", limit)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many requests")


@router.post("/start", status_code=status.HTTP_201_CREATED)
def start_test(
    body: TestStartRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    _rate_limit(request, settings.RATE_LIMIT_TEST_START_PER_MINUTE, "test-start")

    session = results_service.start_session(
        db=db,
        user_id=user.id if user else None,
        mode=body.mode,
        duration_seconds=body.duration_seconds,
        word_count=body.word_count,
        language=body.language,
        punctuation=body.punctuation,
        numbers=body.numbers,
        stop_on_error=body.stop_on_error,
    )
    return {
        "session_id": session.id,
        "text": session.expected_text,
        "text_hash": session.text_hash,
        "mode": session.mode,
        "duration_seconds": session.duration_seconds,
        "word_count": session.word_count,
        "language": session.language,
        "punctuation": session.punctuation,
        "numbers": session.numbers,
        "stop_on_error": session.stop_on_error,
        "started_at": session.started_at.isoformat(),
    }


@router.post("/{session_id}/complete", response_model=TestCompleteOut)
def complete_test(
    session_id: str,
    body: TestCompleteRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    _rate_limit(request, settings.RATE_LIMIT_TEST_COMPLETE_PER_MINUTE, "test-complete")

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Log in to save your test result",
        )

    session = db.get(TestSession, session_id)
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    if session.user_id is not None and session.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your session")

    events = [KeystrokeEvent(e.k, e.t, e.ms) for e in body.keystrokes]

    try:
        response = results_service.complete_session(
            db=db,
            session=session,
            user=user,
            events=events,
            client_started_at=body.client_started_at,
            client_elapsed_ms=body.client_elapsed_ms,
        )
    except AlreadyCompletedError:
        existing = results_service.find_result_for_session(db, session.id)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Session already completed")
        response = results_service.result_response_for_existing(db, session, existing)

    return response


@router.get("/history", response_model=TestHistoryOut)
def test_history(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    mode: str | None = Query(None),
    duration_seconds: int | None = Query(None),
    word_count: int | None = Query(None),
    sort: str = Query("newest"),
    min_wpm: float | None = Query(None, ge=0),
    max_wpm: float | None = Query(None, ge=0),
    min_accuracy: float | None = Query(None, ge=0, le=100),
    max_accuracy: float | None = Query(None, ge=0, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TestResult).filter(
        TestResult.user_id == user.id,
        TestResult.result_status == "valid",
        TestResult.is_synthetic.is_(False),
        TestResult.synthetic_batch_id.is_(None),
    )
    if mode:
        query = query.filter(TestResult.mode == mode)
    if duration_seconds is not None:
        query = query.filter(TestResult.duration_seconds == duration_seconds)
    if word_count is not None:
        query = query.filter(TestResult.word_count == word_count)
    if min_wpm is not None:
        query = query.filter(TestResult.adjusted_wpm >= min_wpm)
    if max_wpm is not None:
        query = query.filter(TestResult.adjusted_wpm <= max_wpm)
    if min_accuracy is not None:
        query = query.filter(TestResult.accuracy >= min_accuracy)
    if max_accuracy is not None:
        query = query.filter(TestResult.accuracy <= max_accuracy)

    total = query.count()
    pages = max(1, ceil(total / page_size))

    # Sorting
    order_map = {
        "newest": TestResult.created_at.desc(),
        "oldest": TestResult.created_at.asc(),
        "wpm_desc": TestResult.adjusted_wpm.desc(),
        "wpm_asc": TestResult.adjusted_wpm.asc(),
        "accuracy_desc": TestResult.accuracy.desc(),
        "consistency_desc": TestResult.consistency.desc(),
    }
    order = order_map.get(sort, TestResult.created_at.desc())

    items = (
        query.order_by(order)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return TestHistoryOut(
        items=[TestHistoryItem.model_validate(r) for r in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.get("/{result_id}", response_model=TestResultOut)
def test_detail(
    result_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = (
        db.query(TestResult)
        .filter(
            TestResult.id == result_id,
            TestResult.user_id == user.id,
            TestResult.is_synthetic.is_(False),
            TestResult.synthetic_batch_id.is_(None),
        )
        .first()
    )
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Result not found")
    return result
