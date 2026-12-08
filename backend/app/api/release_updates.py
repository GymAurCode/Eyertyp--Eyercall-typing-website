from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, get_optional_user, require_admin
from app.database import get_db
from app.models import ReleaseUpdate, ReleaseUpdateEntry, User, UserReleaseRead

public_router = APIRouter(prefix="/api/releases", tags=["releases"])
admin_router = APIRouter(prefix="/api/admin/releases", tags=["admin releases"])

ReleaseCategory = Literal[
    "New Feature",
    "Bug Fix",
    "Improvement",
    "Performance",
    "UI/UX Update",
    "Security",
    "General Update",
]

_HTML_TAG = re.compile(r"</?\s*[a-zA-Z][^>]*>")
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
_UNSAFE_SCHEME = re.compile(r"(?i)\b(?:javascript|vbscript|data)\s*:")


def _sanitize_description(value: str) -> str:
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    value = _HTML_TAG.sub("", value)
    value = _UNSAFE_SCHEME.sub("[blocked]:", value)
    value = _CONTROL_CHARS.sub("", value).strip()
    if not value:
        raise ValueError("Description must contain visible text")
    return value


def _clean_label(value: str) -> str:
    cleaned = _HTML_TAG.sub("", value).strip()
    if not cleaned:
        raise ValueError("This field must contain visible text")
    return cleaned


class ReleaseEntryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ReleaseCategory
    description: str = Field(min_length=1, max_length=6000)

    @field_validator("description")
    @classmethod
    def sanitize_description(cls, value: str) -> str:
        return _sanitize_description(value)


class ReleaseUpdateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=160)
    version: str = Field(min_length=1, max_length=40)
    is_featured: bool = False
    release_date: datetime | None = None
    entries: list[ReleaseEntryInput] = Field(min_length=1, max_length=30)

    @field_validator("title", "version")
    @classmethod
    def clean_labels(cls, value: str) -> str:
        return _clean_label(value)


class GuestNotificationState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    read_ids: list[str] = Field(default_factory=list, max_length=10000)


def _entry_values(entry: ReleaseUpdateEntry) -> dict:
    return {
        "id": entry.id,
        "category": entry.category,
        "description": entry.description,
        "display_order": entry.display_order,
    }


def _release_values(
    release: ReleaseUpdate, *, is_read: bool | None = None
) -> dict:
    values = {
        "id": release.id,
        "title": release.title,
        "version": release.version,
        "status": release.status,
        "is_featured": release.is_featured,
        "release_date": release.release_date or release.published_at,
        "published_at": release.published_at,
        "created_at": release.created_at,
        "updated_at": release.updated_at,
        "created_by": release.created_by,
        "entries": [_entry_values(entry) for entry in release.entries],
    }
    if is_read is not None:
        values["is_read"] = is_read
    return values


def _replace_entries(release: ReleaseUpdate, entries: list[ReleaseEntryInput]) -> None:
    release.entries = [
        ReleaseUpdateEntry(
            category=entry.category,
            description=entry.description,
            display_order=index,
        )
        for index, entry in enumerate(entries)
    ]


def _published_query(db: Session):
    return db.query(ReleaseUpdate).filter(ReleaseUpdate.status == "published")


def _release_or_404(db: Session, release_id: str) -> ReleaseUpdate:
    release = (
        db.query(ReleaseUpdate)
        .options(selectinload(ReleaseUpdate.entries))
        .filter(ReleaseUpdate.id == release_id)
        .first()
    )
    if release is None:
        raise HTTPException(status_code=404, detail="Release update not found")
    return release


@public_router.get("")
def list_published_releases(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    query = _published_query(db)
    total = query.count()
    releases = (
        query.options(selectinload(ReleaseUpdate.entries))
        .order_by(ReleaseUpdate.published_at.desc(), ReleaseUpdate.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    read_ids: set[str] = set()
    if user and releases:
        read_ids = {
            release_id
            for (release_id,) in db.query(UserReleaseRead.release_update_id)
            .filter(
                UserReleaseRead.user_id == user.id,
                UserReleaseRead.release_update_id.in_(
                    [release.id for release in releases]
                ),
            )
            .all()
        }
    return {
        "items": [
            _release_values(
                release,
                is_read=release.id in read_ids if user else None,
            )
            for release in releases
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@public_router.post("/notifications")
def notification_state(
    guest_state: GuestNotificationState,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    query = _published_query(db).options(selectinload(ReleaseUpdate.entries))
    if user:
        query = query.filter(~ReleaseUpdate.reads.any(UserReleaseRead.user_id == user.id))
    elif guest_state.read_ids:
        query = query.filter(~ReleaseUpdate.id.in_(guest_state.read_ids))

    unread_count = query.count()
    newest = (
        query.order_by(ReleaseUpdate.published_at.desc(), ReleaseUpdate.id.desc())
        .first()
    )
    return {
        "unread_count": unread_count,
        "latest_unread": _release_values(newest) if newest else None,
    }


@public_router.post("/{release_id}/read", status_code=status.HTTP_200_OK)
def mark_release_read(
    release_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    release = (
        _published_query(db)
        .filter(ReleaseUpdate.id == release_id)
        .first()
    )
    if release is None:
        raise HTTPException(status_code=404, detail="Published release not found")
    existing = db.get(UserReleaseRead, (user.id, release.id))
    if existing is None:
        db.add(UserReleaseRead(user_id=user.id, release_update_id=release.id))
        db.commit()
    return {"is_read": True}


@admin_router.get("")
def admin_list_releases(
    status_filter: Literal["all", "draft", "published"] = Query("all", alias="status"),
    q: str = Query("", max_length=160),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(ReleaseUpdate)
    if status_filter != "all":
        query = query.filter(ReleaseUpdate.status == status_filter)
    search = q.strip()
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(
                ReleaseUpdate.title.ilike(pattern),
                ReleaseUpdate.version.ilike(pattern),
                ReleaseUpdate.entries.any(
                    or_(
                        ReleaseUpdateEntry.category.ilike(pattern),
                        ReleaseUpdateEntry.description.ilike(pattern),
                    )
                ),
            )
        )
    total = query.count()
    releases = (
        query.options(selectinload(ReleaseUpdate.entries))
        .order_by(ReleaseUpdate.updated_at.desc(), ReleaseUpdate.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [_release_values(release) for release in releases],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@admin_router.post("", status_code=status.HTTP_201_CREATED)
def create_release(
    body: ReleaseUpdateInput,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    release = ReleaseUpdate(
        title=body.title,
        version=body.version,
        is_featured=body.is_featured,
        release_date=body.release_date,
        created_by=admin.id,
    )
    _replace_entries(release, body.entries)
    db.add(release)
    db.commit()
    db.refresh(release)
    return _release_values(release)


@admin_router.patch("/{release_id}")
def update_release(
    release_id: str,
    body: ReleaseUpdateInput,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    release = _release_or_404(db, release_id)
    release.title = body.title
    release.version = body.version
    release.is_featured = body.is_featured
    release.release_date = body.release_date
    release.updated_at = datetime.now(timezone.utc)
    _replace_entries(release, body.entries)
    db.commit()
    db.refresh(release)
    return _release_values(release)


@admin_router.post("/{release_id}/publish")
def publish_release(
    release_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    release = _release_or_404(db, release_id)
    if release.status != "published":
        now = datetime.now(timezone.utc)
        release.status = "published"
        release.published_at = now
        if release.release_date is None:
            release.release_date = now
        release.updated_at = now
        db.commit()
        db.refresh(release)
    return _release_values(release)


@admin_router.post("/{release_id}/unpublish")
def unpublish_release(
    release_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    release = _release_or_404(db, release_id)
    if release.status == "published":
        release.status = "draft"
        release.published_at = None
        release.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(release)
    return _release_values(release)


@admin_router.delete("/{release_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_release(
    release_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    release = _release_or_404(db, release_id)
    db.delete(release)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
