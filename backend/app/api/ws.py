"""
WebSocket endpoint for real-time multiplayer communication.

Authenticates via JWT query parameter, then manages the
full lifecycle of a player's room connection.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.database import SessionLocal
from app.models.user import User
from app.security import decode_access_token
from app.services.room_manager import room_manager, PROGRESS_THROTTLE_MS

logger = logging.getLogger("typeforge.multiplayer")
router = APIRouter()


def get_user_from_token(token: str) -> User | None:
    payload = decode_access_token(token)
    if payload is None:
        return None
    db = SessionLocal()
    try:
        user = db.get(User, payload["sub"])
        if user and user.is_active and user.is_email_verified:
            # Detach from session to avoid lazy load issues
            db.expunge(user)
            return user
        return None
    except Exception:
        return None
    finally:
        db.close()


@router.websocket("/ws/multiplayer")
async def multiplayer_ws(websocket: WebSocket, token: str = Query(...)):
    user = get_user_from_token(token)
    if user is None:
        await websocket.close(code=4001, reason="Unauthorized")
        return

    await websocket.accept()
    user_id = user.id
    username = user.username
    avatar_url = user.avatar_url

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"event": "error", "message": "Invalid JSON"})
                continue

            event = data.get("event", "")

            try:
                if event == "ping":
                    await websocket.send_json({"event": "pong"})

                elif event == "join_room":
                    await _handle_join_room(websocket, user_id, username, avatar_url, data)

                elif event == "leave_room":
                    await _handle_leave_room(user_id)

                elif event == "create_room":
                    await _handle_create_room(websocket, user_id, username, avatar_url, data)

                elif event == "set_ready":
                    await _handle_set_ready(user_id, data)

                elif event == "update_settings":
                    await _handle_update_settings(user_id, data)

                elif event == "start_challenge":
                    await _handle_start_challenge(user_id)

                elif event == "player_progress":
                    await _handle_player_progress(user_id, data)

                elif event == "submit_result":
                    await _handle_submit_result(user_id, data)

                elif event == "chat_message":
                    await _handle_chat_message(websocket, user_id, data)

                elif event == "kick_player":
                    await _handle_kick_player(user_id, data)

                elif event == "play_again":
                    await _handle_play_again(user_id)

                else:
                    await websocket.send_json({"event": "error", "message": f"Unknown event: {event}"})

            except ValueError as e:
                await websocket.send_json({"event": "error", "message": str(e)})
            except Exception:
                logger.exception("Error handling event %s from user %s", event, user_id)
                await websocket.send_json({"event": "error", "message": "Internal server error"})

    except WebSocketDisconnect:
        logger.info("User %s disconnected", username)
    except Exception:
        logger.exception("WebSocket error for user %s", username)
    finally:
        room = await room_manager.leave_room(user_id)
        if room:
            await room_manager.send_room_update(room)
            # Broadcast player_left to remaining players
            await room_manager._broadcast_to_room(room, {
                "event": "player_left",
                "user_id": user_id,
                "username": username,
                "players": room_manager._players_list(room),
                "host_user_id": room.host_user_id,
            })


async def _handle_create_room(
    websocket: WebSocket,
    user_id: str,
    username: str,
    avatar_url: str | None,
    data: dict[str, Any],
):
    room_name = data.get("room_name", "")
    settings = data.get("settings", {})

    room = await room_manager.create_room(
        user_id=user_id,
        username=username,
        avatar_url=avatar_url,
        room_name=room_name,
        settings=settings,
        ws=websocket,
    )

    await websocket.send_json({
        "event": "room_created",
        "room_code": room.room_code,
        "room_id": room.id,
        "room_name": room.room_name,
        "host_user_id": room.host_user_id,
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
        "players": room_manager._players_list(room),
    })


async def _handle_join_room(
    websocket: WebSocket,
    user_id: str,
    username: str,
    avatar_url: str | None,
    data: dict[str, Any],
):
    room_code = data.get("room_code", "").upper()
    if not room_code:
        raise ValueError("Room code required")

    room = await room_manager.join_room(
        room_code=room_code,
        user_id=user_id,
        username=username,
        avatar_url=avatar_url,
        ws=websocket,
    )

    # Send room info to the joining player
    await websocket.send_json({
        "event": "room_joined",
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
        "players": room_manager._players_list(room),
        "chat_messages": room.chat_messages[-20:],
    })

    # Notify others
    await room_manager._broadcast_to_room(room, {
        "event": "player_joined",
        "player": {
            "user_id": user_id,
            "username": username,
            "avatar_url": avatar_url,
            "is_host": False,
            "is_ready": False,
            "is_connected": True,
            "joined_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        },
        "players": room_manager._players_list(room),
    })


async def _handle_leave_room(user_id: str):
    room = await room_manager.leave_room(user_id)
    if room:
        await room_manager._broadcast_to_room(room, {
            "event": "player_left",
            "user_id": user_id,
            "username": "",
            "players": room_manager._players_list(room),
            "host_user_id": room.host_user_id,
        })


async def _handle_set_ready(user_id: str, data: dict[str, Any]):
    is_ready = data.get("is_ready", False)
    room = await room_manager.set_player_ready(user_id, is_ready)
    if room:
        await room_manager._broadcast_to_room(room, {
            "event": "player_ready",
            "user_id": user_id,
            "is_ready": is_ready,
            "players": room_manager._players_list(room),
        })


async def _handle_update_settings(user_id: str, data: dict[str, Any]):
    settings = data.get("settings", {})
    room = await room_manager.update_room_settings(user_id, settings)
    if room:
        await room_manager._broadcast_to_room(room, {
            "event": "room_settings_updated",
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
        })


async def _handle_start_challenge(user_id: str):
    result = await room_manager.start_challenge(user_id)
    if result is None:
        raise ValueError("Cannot start challenge")

    room, challenge = result

    # Phase 1: Send challenge text to all players
    await room_manager._broadcast_to_room(room, {
        "event": "challenge_prepare",
        "challenge_id": challenge.id,
        "text": challenge.text,
        "language": challenge.language,
        "mode": challenge.mode,
        "duration": challenge.duration,
        "countdown": challenge.countdown,
    })

    # Phase 2: Countdown
    for i in range(challenge.countdown, 0, -1):
        await room_manager._broadcast_to_room(room, {
            "event": "challenge_countdown",
            "count": i,
            "server_time_ms": int(time.time() * 1000),
        })
        await asyncio.sleep(1)

    # Phase 3: GO!
    challenge.status = "active"
    challenge.started_at = int(time.time() * 1000)
    challenge.ends_at = challenge.started_at + challenge.duration * 1000
    room.status = "active"

    await room_manager._broadcast_to_room(room, {
        "event": "challenge_started",
        "challenge_id": challenge.id,
        "server_time_ms": challenge.started_at,
        "duration": challenge.duration,
    })

    # Phase 4: Auto-finish after duration + grace period
    asyncio.get_event_loop().call_later(
        challenge.duration + 10,
        lambda: asyncio.ensure_future(_auto_finish_challenge(room.room_code)),
    )


async def _auto_finish_challenge(room_code: str):
    room = room_manager.get_room(room_code)
    if room is None or not room.challenge:
        return
    if room.challenge.status != "active":
        return

    # Mark unfinished players
    for p in room.players.values():
        if not p.is_finished and p.is_connected:
            p.is_finished = True
            p.wpm = 0
            p.accuracy = 0

    results = await room_manager.finish_challenge(room)
    if results:
        await room_manager._broadcast_to_room(room, {
            "event": "challenge_finished",
            "results": results,
        })


async def _handle_player_progress(user_id: str, data: dict[str, Any]):
    room_code = room_manager.user_rooms.get(user_id)
    if not room_code:
        return
    room = room_manager.rooms.get(room_code)
    if not room or not room.challenge or room.challenge.status != "active":
        return

    player = room.players.get(user_id)
    if not player:
        return

    # Throttle
    now = time.time() * 1000
    if now - player.last_progress_sent < PROGRESS_THROTTLE_MS:
        return
    player.last_progress_sent = now

    player.wpm = data.get("wpm", 0)
    player.accuracy = data.get("accuracy", 0)
    player.progress = data.get("progress", 0)
    player.correct_chars = data.get("correct_chars", 0)
    player.errors = data.get("errors", 0)

    # Broadcast to all players
    await room_manager._broadcast_to_room(room, {
        "event": "player_progress",
        "user_id": user_id,
        "username": player.username,
        "wpm": player.wpm,
        "accuracy": player.accuracy,
        "progress": player.progress,
        "correct_chars": player.correct_chars,
        "errors": player.errors,
        "is_finished": player.is_finished,
    })


async def _handle_submit_result(user_id: str, data: dict[str, Any]):
    result = await room_manager.submit_result(
        user_id=user_id,
        wpm=data.get("wpm", 0),
        accuracy=data.get("accuracy", 0),
        errors=data.get("errors", 0),
        characters=data.get("characters", 0),
        correct_chars=data.get("correct_chars", 0),
        completion_time=data.get("completion_time", 0),
        keystrokes=json.dumps(data.get("keystrokes", [])),
    )
    if result is None:
        raise ValueError("Cannot submit result")

    room, result_data = result

    # Broadcast player finished
    player = room.players.get(user_id)
    await room_manager._broadcast_to_room(room, {
        "event": "player_finished",
        "user_id": user_id,
        "username": player.username if player else "",
        "wpm": result_data["wpm"],
        "accuracy": result_data["accuracy"],
        "completion_time": result_data["completion_time"],
        "rank": result_data["rank"],
    })

    # Check if challenge is finished
    if await room_manager.check_challenge_finished(room):
        results = await room_manager.finish_challenge(room)
        if results:
            await room_manager._broadcast_to_room(room, {
                "event": "challenge_finished",
                "results": results,
            })


async def _handle_chat_message(websocket: WebSocket, user_id: str, data: dict[str, Any]):
    content = data.get("content", "")
    msg = await room_manager.send_chat_message(user_id, content)
    if msg:
        room = room_manager.get_user_room(user_id)
        if room:
            await room_manager._broadcast_to_room(room, {
                "event": "chat_message",
                **msg,
            })


async def _handle_kick_player(user_id: str, data: dict[str, Any]):
    target_id = data.get("target_user_id", "")
    if not target_id:
        raise ValueError("Target user ID required")

    room = await room_manager.kick_player(user_id, target_id)
    if room:
        await room_manager._broadcast_to_room(room, {
            "event": "player_left",
            "user_id": target_id,
            "username": "",
            "players": room_manager._players_list(room),
            "host_user_id": room.host_user_id,
        })


async def _handle_play_again(user_id: str):
    room_code = room_manager.user_rooms.get(user_id)
    if not room_code:
        return
    room = room_manager.rooms.get(room_code)
    if not room:
        return
    if room.host_user_id != user_id:
        raise ValueError("Only host can restart")

    room.status = "waiting"
    room.challenge = None
    room.results = {}

    for p in room.players.values():
        p.is_ready = False
        p.wpm = 0
        p.accuracy = 0
        p.progress = 0
        p.correct_chars = 0
        p.errors = 0
        p.is_finished = False
        p.completion_time = 0
        p.result_id = None

    await room_manager._broadcast_to_room(room, {
        "event": "play_again",
        "players": room_manager._players_list(room),
        "host_user_id": room.host_user_id,
        "status": "waiting",
    })
