from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


# --- Room Settings ---
class RoomSettings(BaseModel):
    countdown_duration: int = Field(default=5, ge=1, le=60)
    test_duration: int = Field(default=30, ge=5, le=300)
    language: str = Field(default="en", pattern=r"^(en|ur)$")
    mode: str = Field(default="time", pattern=r"^(time|words|quote)$")
    punctuation: bool = False
    numbers: bool = False
    stop_on_error: bool = False
    max_players: int = Field(default=8, ge=2, le=16)


# --- Create Room ---
class CreateRoomRequest(BaseModel):
    room_name: str = Field(default="", max_length=64)
    settings: RoomSettings = Field(default_factory=RoomSettings)


class CreateRoomResponse(BaseModel):
    room_code: str
    room_id: str
    host_user_id: str
    room_name: str
    settings: RoomSettings
    created_at: str


# --- Join Room ---
class JoinRoomRequest(BaseModel):
    room_code: str = Field(..., min_length=6, max_length=6)


class JoinRoomResponse(BaseModel):
    room_id: str
    room_code: str
    room_name: str
    status: str
    settings: RoomSettings
    players: list[PlayerInfo]
    host_user_id: str
    created_at: str


# --- Player Info ---
class PlayerInfo(BaseModel):
    user_id: str
    username: str
    avatar_url: str | None = None
    is_host: bool = False
    is_ready: bool = False
    is_connected: bool = True
    joined_at: str


# --- Room Info ---
class RoomInfo(BaseModel):
    room_id: str
    room_code: str
    room_name: str
    host_user_id: str
    status: str
    settings: RoomSettings
    players: list[PlayerInfo]
    created_at: str
    expires_at: str


# --- Challenge State ---
class ChallengeInfo(BaseModel):
    challenge_id: str
    room_id: str
    text: str
    language: str
    mode: str
    duration: int
    countdown: int
    status: str
    started_at: str | None = None
    ends_at: str | None = None


# --- Challenge Result ---
class ChallengeResultInfo(BaseModel):
    user_id: str
    username: str
    avatar_url: str | None = None
    wpm: float
    accuracy: float
    errors: int
    characters: int
    correct_chars: int
    completion_time: int
    rank: int | None = None
    submitted_at: str


# --- Chat Message ---
class ChatMessageInfo(BaseModel):
    message_id: str
    user_id: str
    username: str
    avatar_url: str | None = None
    content: str
    created_at: str


# --- WebSocket Events ---
class WSBaseEvent(BaseModel):
    event: str


class WSRoomCreated(WSBaseEvent):
    event: str = "room_created"
    room_code: str
    room_id: str
    room_name: str
    settings: RoomSettings
    host_user_id: str


class WSPlayerJoined(WSBaseEvent):
    event: str = "player_joined"
    player: PlayerInfo
    players: list[PlayerInfo]


class WSPlayerLeft(WSBaseEvent):
    event: str = "player_left"
    user_id: str
    username: str
    players: list[PlayerInfo]
    host_user_id: str | None = None


class WSPlayerReady(WSBaseEvent):
    event: str = "player_ready"
    user_id: str
    is_ready: bool
    players: list[PlayerInfo]


class WSRoomSettingsUpdated(WSBaseEvent):
    event: str = "room_settings_updated"
    settings: RoomSettings


class WSChallengePrepare(WSBaseEvent):
    event: str = "challenge_prepare"
    challenge_id: str
    text: str
    language: str
    mode: str
    duration: int
    countdown: int


class WSChallengeCountdown(WSBaseEvent):
    event: str = "challenge_countdown"
    count: int
    server_time_ms: int


class WSChallengeStarted(WSBaseEvent):
    event: str = "challenge_started"
    challenge_id: str
    server_time_ms: int
    duration: int


class WSPlayerProgress(WSBaseEvent):
    event: str = "player_progress"
    user_id: str
    username: str
    wpm: float
    accuracy: float
    progress: float
    correct_chars: int
    errors: int
    is_finished: bool


class WSPlayerFinished(WSBaseEvent):
    event: str = "player_finished"
    user_id: str
    username: str
    wpm: float
    accuracy: float
    completion_time: int
    rank: int | None = None


class WSChallengeFinished(WSBaseEvent):
    event: str = "challenge_finished"
    results: list[ChallengeResultInfo]


class WSChatMessage(WSBaseEvent):
    event: str = "chat_message"
    message_id: str
    user_id: str
    username: str
    avatar_url: str | None = None
    content: str
    created_at: str


class WSHostChanged(WSBaseEvent):
    event: str = "host_changed"
    host_user_id: str
    username: str


class WSRoomClosed(WSBaseEvent):
    event: str = "room_closed"
    reason: str = ""


class WSError(WSBaseEvent):
    event: str = "error"
    message: str


class WSPong(WSBaseEvent):
    event: str = "pong"
