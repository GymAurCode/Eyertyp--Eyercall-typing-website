"""
REST API endpoints for multiplayer room management.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.api.deps import get_current_user
from app.schemas.multiplayer import (
    CreateRoomRequest,
    CreateRoomResponse,
    JoinRoomRequest,
    RoomInfo,
    RoomSettings,
    PlayerInfo,
)
from app.services.room_manager import room_manager

router = APIRouter(prefix="/api/multiplayer", tags=["multiplayer"])


@router.get("/room/{room_code}")
def get_room_info(
    room_code: str,
    user: User = Depends(get_current_user),
) -> dict:
    """Get public info about a room (for pre-join validation)."""
    room = room_manager.get_room(room_code.upper())
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found")

    return {
        "room_code": room.room_code,
        "room_name": room.room_name,
        "status": room.status,
        "player_count": len([p for p in room.players.values() if p.is_connected]),
        "max_players": room.max_players,
        "host_username": next(
            (p.username for p in room.players.values() if p.user_id == room.host_user_id),
            "Unknown",
        ),
    }


@router.get("/my-room")
def get_my_room(user: User = Depends(get_current_user)) -> dict:
    """Get the room the current user is in, if any."""
    room = room_manager.get_user_room(user.id)
    if room is None:
        return {"in_room": False}

    return {
        "in_room": True,
        "room_code": room.room_code,
        "room_id": room.id,
        "room_name": room.room_name,
        "host_user_id": room.host_user_id,
        "status": room.status,
        "settings": {
            "countdown_duration": room.countdown_duration,
            "test_duration": room.test_duration,
            "language": room.language,
            "mode": room.mode,
            "punctuation": room.punctuation,
            "numbers": room.numbers,
            "stop_on_error": room.stop_on_error,
            "max_players": room.max_players,
        },
        "players": [
            {
                "user_id": p.user_id,
                "username": p.username,
                "avatar_url": p.avatar_url,
                "is_host": p.is_host,
                "is_ready": p.is_ready,
                "is_connected": p.is_connected,
                "joined_at": p.joined_at,
            }
            for p in room.players.values()
        ],
    }


@router.get("/active-rooms")
def list_active_rooms(user: User = Depends(get_current_user)) -> dict:
    """List currently active rooms (for room browser)."""
    rooms = []
    for code, room in room_manager.rooms.items():
        if room.status == "waiting":
            rooms.append({
                "room_code": room.room_code,
                "room_name": room.room_name or f"Room {room.room_code}",
                "player_count": len([p for p in room.players.values() if p.is_connected]),
                "max_players": room.max_players,
                "host_username": next(
                    (p.username for p in room.players.values() if p.user_id == room.host_user_id),
                    "Unknown",
                ),
                "settings": {
                    "mode": room.mode,
                    "test_duration": room.test_duration,
                    "language": room.language,
                },
            })

    return {"rooms": rooms[:50]}  # Limit to 50 rooms
