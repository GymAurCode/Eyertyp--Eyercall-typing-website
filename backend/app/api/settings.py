from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models import User, UserSetting
from app.schemas.settings import SettingsOut, SettingsPatch

router = APIRouter(prefix="/api/settings", tags=["settings"])

DEFAULTS = SettingsOut().model_dump()


def _get_or_create(db: Session, user_id: str) -> UserSetting:
    setting = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
    if setting is None:
        setting = UserSetting(user_id=user_id, settings=dict(DEFAULTS))
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


@router.get("", response_model=SettingsOut)
def get_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    setting = _get_or_create(db, user.id)
    merged = dict(DEFAULTS)
    merged.update(setting.settings)
    return SettingsOut(**merged)


@router.patch("", response_model=SettingsOut)
def update_settings(
    patch: SettingsPatch,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    setting = _get_or_create(db, user.id)
    merged = dict(DEFAULTS)
    merged.update(setting.settings)
    merged.update(patch.model_dump(exclude_unset=True))
    setting.settings = merged
    db.commit()
    db.refresh(setting)
    return SettingsOut(**merged)