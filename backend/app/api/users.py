from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_authenticated_user, get_current_user, get_optional_user
from app.database import get_db
from app.models import (
    Achievement,
    PersonalBest,
    TestResult,
    TypingStatistic,
    User,
    UserAchievement,
    UserSetting,
)
from app.schemas.auth import UserOut
from app.schemas.user import (
    DisplayNameUpdate,
    PersonalBestOut,
    ProfileOut,
    ProfileStats,
    UserSummary,
)
from app.schemas.settings import SettingsOut
from app.schemas.title import TitleVisualOut
from app.services.ranking import eligible_leaderboard_filters
from app.services.titles import active_equipped_titles
from app.services.result_classification import verified_personal_best_filter

router = APIRouter(prefix="/api/users", tags=["users"])


def _equipped_title(db: Session, user_id: str) -> dict | None:
    """Return the player's active equipped title, if any."""
    return active_equipped_titles(db, [user_id]).get(user_id)


def _user_payload(db: Session, user: User) -> UserOut:
    payload = UserOut.model_validate(user)
    raw_title = _equipped_title(db, user.id)
    payload.title = TitleVisualOut.model_validate(raw_title) if raw_title else None
    return payload


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_authenticated_user), db: Session = Depends(get_db)):
    return _user_payload(db, user)


@router.patch("/me/display-name", response_model=UserOut)
def update_display_name(
    body: DisplayNameUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.display_name = body.display_name
    db.commit()
    db.refresh(user)
    return _user_payload(db, user)


# ---------------------------------------------------------------------------
# Profile picture
# ---------------------------------------------------------------------------

MAX_AVATAR_BYTES = 1024 * 1024


def _avatar_mime(data: bytes) -> str | None:
    """Sniff the image type from its magic bytes; the declared type is not trusted."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


def _avatar_url(user: User) -> str:
    return f"/api/users/{user.username}/avatar?v={user.avatar_version}"


@router.post("/me/avatar", response_model=UserOut)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = await file.read(MAX_AVATAR_BYTES + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Choose an image to upload.")
    if len(data) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Profile pictures must be 1 MB or smaller.",
        )
    mime = _avatar_mime(data)
    if mime is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a PNG, JPEG, WebP or GIF image.",
        )

    user.avatar_image = data
    user.avatar_mime = mime
    user.avatar_version = (user.avatar_version or 0) + 1
    user.avatar_url = _avatar_url(user)
    db.commit()
    db.refresh(user)
    return _user_payload(db, user)


@router.delete("/me/avatar", response_model=UserOut)
def remove_avatar(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.avatar_image = None
    user.avatar_mime = None
    user.avatar_url = None
    user.avatar_version = (user.avatar_version or 0) + 1
    db.commit()
    db.refresh(user)
    return _user_payload(db, user)


def _avatar_response(user: User, cache: str) -> Response:
    if not user.avatar_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile picture")
    return Response(
        content=bytes(user.avatar_image),
        media_type=user.avatar_mime or "application/octet-stream",
        headers={
            "Cache-Control": cache,
            "Content-Disposition": "inline",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/me/avatar")
def my_avatar(user: User = Depends(get_current_user)):
    return _avatar_response(user, "private, max-age=0, must-revalidate")


@router.get("/{username}/avatar")
def user_avatar(
    username: str,
    v: str | None = Query(None),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.username == username).first()
    if user is None or not user.avatar_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile picture")
    return _avatar_response(
        user,
        "public, max-age=31536000, immutable"
        if v is not None
        else "public, max-age=300",
    )


@router.get("/{username}", response_model=ProfileOut)
def profile(username: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).first()
    stats = ProfileStats()
    if stat is not None:
        stats.total_tests = stat.total_tests
        stats.total_time_ms = stat.total_time_ms
        stats.total_chars = stat.total_chars
        stats.total_words = stat.total_words
        stats.total_errors = stat.total_errors
        stats.avg_wpm = round(stat.wpm_sum / stat.total_tests, 2) if stat.total_tests else 0.0
        stats.best_wpm = round(stat.best_wpm, 2)
        stats.avg_accuracy = round(stat.accuracy_sum / stat.total_tests, 2) if stat.total_tests else 0.0
        stats.best_accuracy = round(stat.best_accuracy, 2)

    bests = verified_personal_best_filter(
        db.query(PersonalBest)
        .filter(PersonalBest.user_id == user.id)
        .order_by(PersonalBest.mode, PersonalBest.duration_seconds, PersonalBest.word_count)
    ).all()
    recent = (
        db.query(TestResult)
        .filter(
            TestResult.user_id == user.id,
            TestResult.result_status == "valid",
            TestResult.is_synthetic.is_(False),
            TestResult.synthetic_batch_id.is_(None),
        )
        .order_by(TestResult.created_at.desc())
        .limit(10)
        .all()
    )
    recent_results = [
        {
            "id": r.id,
            "created_at": r.created_at.isoformat(),
            "mode": r.mode,
            "duration_seconds": r.duration_seconds,
            "word_count": r.word_count,
            "wpm": round(r.adjusted_wpm, 1),
            "accuracy": round(r.accuracy, 1),
        }
        for r in recent
    ]

    return ProfileOut(
        user=UserSummary(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            avatar_url=user.avatar_url,
        ),
        stats=stats,
        personal_bests=[PersonalBestOut.model_validate(b) for b in bests],
        recent_results=recent_results,
        title=_equipped_title(db, user.id),
    )


# ---------------------------------------------------------------------------
# Public player profile (for leaderboard panel)
# ---------------------------------------------------------------------------

class PublicPlayerProfile(BaseModel):
    username: str
    display_name: str | None = None
    avatar_url: str | None = None
    is_private: bool = False
    created_at: str | None = None
    # Public stats (only when profile is public)
    total_tests: int | None = None
    total_time_ms: int | None = None
    total_time_formatted: str | None = None
    avg_wpm: float | None = None
    best_wpm: float | None = None
    avg_accuracy: float | None = None
    best_accuracy: float | None = None
    personal_bests: list[dict] = []
    achievements: list[dict] = []
    achievements_total: int = 0
    title: TitleVisualOut | None = None
    # Leaderboard rank info
    rank: int | None = None
    total_players: int | None = None
    percentile: float | None = None


def _get_profile_visibility(db: Session, user_id: str) -> str:
    """Get user's profile visibility from settings. Defaults to 'public'."""
    setting = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
    if setting is None:
        return "public"
    merged = dict(setting.settings)
    return merged.get("profile_visibility", "public")


def _format_duration(ms: int) -> str:
    total_sec = ms // 1000
    hours = total_sec // 3600
    minutes = (total_sec % 3600) // 60
    seconds = total_sec % 60
    if hours > 0:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes}:{seconds:02d}"


@router.get("/{username}/public", response_model=PublicPlayerProfile)
def public_profile(
    username: str,
    mode: str | None = Query(None),
    duration_seconds: int | None = Query(None),
    word_count: int | None = Query(None),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    visibility = _get_profile_visibility(db, user.id)
    is_private = visibility == "private"

    profile = PublicPlayerProfile(
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        is_private=is_private,
        created_at=user.created_at.isoformat() if hasattr(user, "created_at") and user.created_at else None,
        title=_equipped_title(db, user.id),
    )

    if is_private:
        return profile

    # Fetch stats
    stat = db.query(TypingStatistic).filter(TypingStatistic.user_id == user.id).first()
    if stat is not None:
        profile.total_tests = stat.total_tests
        profile.total_time_ms = stat.total_time_ms
        profile.total_time_formatted = _format_duration(stat.total_time_ms)
        profile.avg_wpm = round(stat.wpm_sum / stat.total_tests, 2) if stat.total_tests else 0.0
        profile.best_wpm = round(stat.best_wpm, 2)
        profile.avg_accuracy = round(stat.accuracy_sum / stat.total_tests, 2) if stat.total_tests else 0.0
        profile.best_accuracy = round(stat.best_accuracy, 2)

    # Fetch personal bests
    bests = verified_personal_best_filter(
        db.query(PersonalBest)
        .filter(PersonalBest.user_id == user.id)
        .order_by(PersonalBest.mode, PersonalBest.duration_seconds, PersonalBest.word_count)
    ).all()
    profile.personal_bests = [
        {
            "mode": b.mode,
            "duration_seconds": b.duration_seconds,
            "word_count": b.word_count,
            "wpm": round(b.wpm, 1),
            "accuracy": round(b.accuracy, 1),
        }
        for b in bests
    ]

    # Unlocked achievements, newest first, so the profile card can show badges.
    unlocked = (
        db.query(Achievement, UserAchievement.unlocked_at)
        .join(UserAchievement, UserAchievement.achievement_id == Achievement.id)
        .filter(UserAchievement.user_id == user.id)
        .order_by(UserAchievement.unlocked_at.desc())
        .limit(12)
        .all()
    )
    profile.achievements_total = (
        db.query(UserAchievement).filter(UserAchievement.user_id == user.id).count()
    )
    profile.achievements = [
        {
            "key": ach.key,
            "name": ach.name,
            "description": ach.description,
            "category": ach.category,
            "icon": ach.icon,
            "unlocked_at": unlocked_at.isoformat() if unlocked_at else None,
        }
        for ach, unlocked_at in unlocked
    ]

    # Compute rank for the requested config
    from app.models import LeaderboardEntry
    from app.services.ranking import best_entry_subquery, participant_count, rank_for_entry

    if mode and mode != "overall":
        filters = [
            LeaderboardEntry.user_id == user.id,
            LeaderboardEntry.mode == mode,
        ]
        if duration_seconds is not None:
            filters.append(LeaderboardEntry.duration_seconds == duration_seconds)
        if word_count is not None:
            filters.append(LeaderboardEntry.word_count == word_count)

        user_best_entry = (
            db.query(LeaderboardEntry)
            .filter(*eligible_leaderboard_filters(filters))
            .order_by(LeaderboardEntry.adjusted_wpm.desc())
            .first()
        )
        if user_best_entry is not None:
            all_filters = [
                LeaderboardEntry.mode == mode,
            ]
            if duration_seconds is not None:
                all_filters.append(LeaderboardEntry.duration_seconds == duration_seconds)
            if word_count is not None:
                all_filters.append(LeaderboardEntry.word_count == word_count)

            all_filters = eligible_leaderboard_filters(all_filters)
            profile.rank = rank_for_entry(
                db, best_entry_subquery(db, all_filters), user_best_entry
            )
            total = participant_count(db, all_filters)
            profile.total_players = total
            if total > 0:
                profile.percentile = round((1 - (profile.rank - 1) / total) * 100, 1)

    return profile