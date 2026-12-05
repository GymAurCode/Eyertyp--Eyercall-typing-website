from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

ThemeName = Literal[
    "default",
    "hacker",
    "honey",
    "amethyst",
    "cyber",
    "crimson",
    "forest",
    "rose-gold",
    "arctic",
    "sunset",
    "dracula",
    "monochrome",
    "ocean",
    "lavender",
    "neon-pink",
    "coffee",
    "sakura",
    "emerald",
    "solar",
    "midnight",
    "rgb",
    "dark",
    "light",
    "nord",
]
ProfileVisibility = Literal["public", "private"]
CursorBlinkSpeed = Literal["slow", "normal", "fast"]
CursorColorMode = Literal["theme", "custom"]
CaretStyle = Literal["line", "thin-line", "thick-line", "block", "underline", "bar"]


class SettingsOut(BaseModel):
    theme: ThemeName = "default"
    font_size: int = Field(default=22, ge=12, le=40)
    font_family: str = Field(default="Roboto Mono", min_length=1, max_length=64)
    font_weight: int = Field(default=400, ge=400, le=700)
    line_height: float = Field(default=1.5, ge=1.0, le=2.5)
    ui_density: str = Field(default="cozy", pattern=r"^(compact|cozy|comfortable)$")

    show_wpm: bool = False
    show_accuracy: bool = False
    show_timer: bool = True
    show_errors: bool = True
    caret_style: CaretStyle = "block"
    smooth_caret: bool = True
    cursor_blink: bool = True
    cursor_blink_speed: CursorBlinkSpeed = "normal"
    cursor_color_mode: CursorColorMode = "theme"
    cursor_color: str = Field(default="#43C0B1", pattern=r"^#[0-9a-fA-F]{6}$")
    restart_with_enter: bool = False
    stop_on_error: bool = False
    punctuation: bool = False
    numbers: bool = False

    sound_enabled: bool = False
    completion_sound: bool = True
    sound_volume: int = Field(default=60, ge=0, le=100)

    profile_visibility: ProfileVisibility = "public"


class SettingsPatch(BaseModel):
    theme: ThemeName | None = None
    font_size: int | None = Field(default=None, ge=12, le=40)
    font_family: str | None = Field(default=None, min_length=1, max_length=64)
    font_weight: int | None = Field(default=None, ge=400, le=700)
    line_height: float | None = Field(default=None, ge=1.0, le=2.5)
    ui_density: str | None = Field(default=None, pattern=r"^(compact|cozy|comfortable)$")
    show_wpm: bool | None = None
    show_accuracy: bool | None = None
    show_timer: bool | None = None
    show_errors: bool | None = None
    caret_style: CaretStyle | None = None
    smooth_caret: bool | None = None
    cursor_blink: bool | None = None
    cursor_blink_speed: CursorBlinkSpeed | None = None
    cursor_color_mode: CursorColorMode | None = None
    cursor_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    restart_with_enter: bool | None = None
    stop_on_error: bool | None = None
    punctuation: bool | None = None
    numbers: bool | None = None
    sound_enabled: bool | None = None
    completion_sound: bool | None = None
    sound_volume: int | None = Field(default=None, ge=0, le=100)
    profile_visibility: ProfileVisibility | None = None
