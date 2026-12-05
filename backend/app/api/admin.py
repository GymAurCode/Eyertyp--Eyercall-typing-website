"""Admin foundation. V1 provides read/inspection endpoints; moderation actions
(user suspension, result flagging) are implemented at the data layer so the
admin dashboard can be added later without backend changes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.database import get_db
from app.models import SuspiciousResult, TestResult, User

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/system")
def system_stats(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(func.count(User.id)).scalar()
    results = db.query(func.count(TestResult.id)).scalar()
    suspicious = db.query(func.count(SuspiciousResult.id)).filter(SuspiciousResult.reviewed.is_(False)).scalar()
    return {"users": users, "results": results, "pending_suspicious": suspicious}


@router.get("/suspicious")
def suspicious_results(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total = db.query(func.count(SuspiciousResult.id)).scalar()
    rows = (
        db.query(SuspiciousResult)
        .order_by(SuspiciousResult.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "page": page,
        "items": [
            {
                "id": s.id,
                "result_id": s.result_id,
                "user_id": s.user_id,
                "reasons": s.reasons,
                "created_at": s.created_at.isoformat(),
                "reviewed": s.reviewed,
            }
            for s in rows
        ],
    }


@router.post("/suspicious/{suspicious_id}/review")
def review_suspicious(
    suspicious_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    row = db.get(SuspiciousResult, suspicious_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    row.reviewed = True
    row.reviewed_by = admin.id
    db.commit()
    return {"message": "Reviewed"}


@router.post("/users/{user_id}/suspend")
def suspend_user(
    user_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot suspend yourself")
    user.is_active = False
    db.commit()
    return {"message": "User suspended"}