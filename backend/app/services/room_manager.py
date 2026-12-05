"""
In-memory room manager with WebSocket hub.

All room state is authoritative on the server. Clients receive
broadcasts but never drive state transitions unilaterally.
"""

from __future__ import annotations

import asyncio
import json
import logging
import secrets
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import WebSocket

from app.database import SessionLocal
from app.models.user import User
from app.services.textgen import generate_test_text

logger = logging.getLogger("typeforge.multiplayer")

# --- Constants ---
ROOM_CODE_LENGTH = 6
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # No I/O/0/1 to avoid confusion
MAX_CHAT_HISTORY = 50
CHAT_RATE_LIMIT_MSGS = 5
CHAT_RATE_LIMIT_WINDOW = 10.0  # seconds
RECONNECT_GRACE_PERIOD = 30.0  # seconds
ROOM_EXPIRY_MINUTES = 60
CLEANUP_INTERVAL = 30.0  # seconds
MIN_PLAYERS_TO_START = 2
PROGRESS_THROTTLE_MS = 250  # minimum ms between progress updates per player


@dataclass
class PlayerState:
    user_id: str
    username: str
    avatar_url: str | None
    is_host: bool = False
    is_ready: bool = False
    is_connected: bool = True
    joined_at: str = ""
    ws: WebSocket | None = None
    last_disconnect_at: float = 0.0
    last_progress_sent: float = 0.0
    # Challenge state
    wpm: float = 0.0
    accuracy: float = 0.0
    progress: float = 0.0
    correct_chars: int = 0
    errors: int = 0
    is_finished: bool = False
    completion_time: int = 0
    result_id: str | None = None


@dataclass
class ChallengeState:
    id: str
    room_id: str
    text: str
    language: str
    mode: str
    duration: int
    countdown: int
    status: str = "pending"  # pending | countdown | active | finished
    started_at: float = 0.0  # server timestamp ms
    countdown_start_at: float = 0.0
    ends_at: float = 0.0
    results_submitted: set[str] = field(default_factory=set)


@dataclass
class RoomState:
    id: str
    room_code: str
    room_name: str
    host_user_id: str
    status: str = "waiting"  # waiting | countdown | active | finished | closed
    countdown_duration: int = 5
    test_duration: int = 30
    language: str = "en"
    mode: str = "time"
    punctuation: bool = False
    numbers: bool = False
    stop_on_error: bool = False
    max_players: int = 8
    players: dict[str, PlayerState] = field(default_factory=dict)
    challenge: ChallengeState | None = None
    results: dict[str, Any] = field(default_factory=dict)
    chat_messages: list[dict[str, Any]] = field(default_factory=list)
    created_at: float = 0.0
    expires_at: float = 0.0


class RoomManager:
    def __init__(self):
        self.rooms: dict[str, RoomState] = {}  # room_code -> RoomState
        self.user_rooms: dict[str, str] = {}  # user_id -> room_code
        self._cleanup_task: asyncio.Task | None = None
        self._chat_rate_limits: dict[str, list[float]] = {}  # user_id -> [timestamps]

    def start_cleanup_task(self):
        if self._cleanup_task is None or self._cleanup_task.done():
            self._cleanup_task = asyncio.create_task(self._cleanup_loop())

    async def _cleanup_loop(self):
        while True:
            try:
                await asyncio.sleep(CLEANUP_INTERVAL)
                self._cleanup_expired_rooms()
            except asyncio.CancelledError:
                break
            except Exception:
                logger.exception("Error in room cleanup loop")

    def _cleanup_expired_rooms(self):
        now = time.time()
        expired = [
            code for code, room in self.rooms.items()
            if now > room.expires_at or (
                room.status == "finished"
                and room.challenge
                and room.challenge.status == "finished"
                and now > room.challenge.ends_at + 300  # 5 min after finish
            )
        ]
        for code in expired:
            self._close_room(code, "Room expired")

    def generate_room_code(self) -> str:
        for _ in range(100):
            code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(ROOM_CODE_LENGTH))
            if code not in self.rooms:
                return code
        raise RuntimeError("Could not generate unique room code")

    async def create_room(
        self,
        user_id: str,
        username: str,
        avatar_url: str | None,
        room_name: str,
        settings: dict[str, Any],
        ws: WebSocket,
    ) -> RoomState:
        if user_id in self.user_rooms:
            existing_code = self.user_rooms[user_id]
            if existing_code in self.rooms:
                await self.leave_room(user_id)

        room_code = self.generate_room_code()
        room_id = str(uuid.uuid4())
        now = time.time()

        room = RoomState(
            id=room_id,
            room_code=room_code,
            room_name=room_name,
            host_user_id=user_id,
            countdown_duration=settings.get("countdown_duration", 5),
            test_duration=settings.get("test_duration", 30),
            language=settings.get("language", "en"),
            mode=settings.get("mode", "time"),
            punctuation=settings.get("punctuation", False),
            numbers=settings.get("numbers", False),
            stop_on_error=settings.get("stop_on_error", False),
            max_players=settings.get("max_players", 8),
            created_at=now,
            expires_at=now + ROOM_EXPIRY_MINUTES * 60,
        )

        player = PlayerState(
            user_id=user_id,
            username=username,
            avatar_url=avatar_url,
            is_host=True,
            is_ready=False,
            is_connected=True,
            joined_at=datetime.now(timezone.utc).isoformat(),
            ws=ws,
        )
        room.players[user_id] = player

        self.rooms[room_code] = room
        self.user_rooms[user_id] = room_code

        # Persist to database
        self._persist_room(room)

        logger.info("Room %s created by %s (%s)", room_code, username, user_id)
        return room

    async def join_room(
        self,
        room_code: str,
        user_id: str,
        username: str,
        avatar_url: str | None,
        ws: WebSocket,
    ) -> RoomState:
        room_code = room_code.upper()
        room = self.rooms.get(room_code)
        if room is None:
            raise ValueError("Room not found")
        if room.status not in ("waiting",):
            raise ValueError(f"Room is {room.status}")
        if len(room.players) >= room.max_players:
            raise ValueError("Room is full")
        if user_id in room.players:
            existing = room.players[user_id]
            if existing.is_connected:
                raise ValueError("Already in room")
            # Reconnection
            existing.ws = ws
            existing.is_connected = True
            existing.last_disconnect_at = 0
            self.user_rooms[user_id] = room_code
            return room

        if user_id in self.user_rooms:
            other_code = self.user_rooms[user_id]
            if other_code != room_code and other_code in self.rooms:
                await self.leave_room(user_id)

        player = PlayerState(
            user_id=user_id,
            username=username,
            avatar_url=avatar_url,
            is_host=False,
            is_ready=False,
            is_connected=True,
            joined_at=datetime.now(timezone.utc).isoformat(),
            ws=ws,
        )
        room.players[user_id] = player
        self.user_rooms[user_id] = room_code

        logger.info("%s joined room %s", username, room_code)
        return room

    async def leave_room(self, user_id: str) -> RoomState | None:
        room_code = self.user_rooms.pop(user_id, None)
        if room_code is None:
            return None
        room = self.rooms.get(room_code)
        if room is None:
            return None

        player = room.players.get(user_id)
        if player:
            player.is_connected = False
            player.ws = None
            player.last_disconnect_at = time.time()

        # If host left, transfer or close
        if room.host_user_id == user_id:
            await self._transfer_host(room)

        # Remove disconnected players after grace period
        if player and not player.is_connected:
            asyncio.get_event_loop().call_later(
                RECONNECT_GRACE_PERIOD,
                lambda: asyncio.ensure_future(self._maybe_remove_player(room_code, user_id)),
            )

        return room

    async def _maybe_remove_player(self, room_code: str, user_id: str):
        room = self.rooms.get(room_code)
        if room is None:
            return
        player = room.players.get(user_id)
        if player is None or player.is_connected:
            return
        if time.time() - player.last_disconnect_at < RECONNECT_GRACE_PERIOD:
            return

        # Remove player
        del room.players[user_id]
        self.user_rooms.pop(user_id, None)

        if not room.players:
            self._close_room(room_code, "All players left")
        else:
            username = player.username
            await self._broadcast_to_room(room, {
                "event": "player_left",
                "user_id": user_id,
                "username": username,
                "players": self._players_list(room),
                "host_user_id": room.host_user_id,
            })

    async def _transfer_host(self, room: RoomState):
        # Find the longest-connected non-disconnected player
        candidates = [
            p for p in room.players.values()
            if p.user_id != room.host_user_id and p.is_connected
        ]
        if not candidates:
            self._close_room(room.room_code, "No players remaining")
            return

        candidates.sort(key=lambda p: p.joined_at)
        new_host = candidates[0]
        old_host_id = room.host_user_id
        room.host_user_id = new_host.user_id
        new_host.is_host = True

        # Unset old host flag
        old_host = room.players.get(old_host_id)
        if old_host:
            old_host.is_host = False

        await self._broadcast_to_room(room, {
            "event": "host_changed",
            "host_user_id": new_host.user_id,
            "username": new_host.username,
            "players": self._players_list(room),
        })

    def _close_room(self, room_code: str, reason: str = ""):
        room = self.rooms.pop(room_code, None)
        if room is None:
            return
        for uid in list(room.players.keys()):
            if self.user_rooms.get(uid) == room_code:
                del self.user_rooms[uid]
        logger.info("Room %s closed: %s", room_code, reason)

    async def set_player_ready(self, user_id: str, is_ready: bool) -> RoomState | None:
        room_code = self.user_rooms.get(user_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room or room.status != "waiting":
            return None
        player = room.players.get(user_id)
        if not player:
            return None
        player.is_ready = is_ready
        return room

    async def update_room_settings(self, user_id: str, settings: dict[str, Any]) -> RoomState | None:
        room_code = self.user_rooms.get(user_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room:
            return None
        if room.host_user_id != user_id:
            return None
        if room.status != "waiting":
            return None

        for key in ("countdown_duration", "test_duration", "language", "mode", "punctuation", "numbers", "stop_on_error", "max_players"):
            if key in settings:
                setattr(room, key, settings[key])
        return room

    async def kick_player(self, host_id: str, target_id: str) -> RoomState | None:
        room_code = self.user_rooms.get(host_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room or room.host_user_id != host_id:
            return None
        if target_id not in room.players or target_id == host_id:
            return None

        target = room.players[target_id]
        target_username = target.username

        # Notify the kicked player
        if target.ws:
            try:
                await target.ws.send_json({"event": "kicked", "reason": "Removed by host"})
                await target.ws.close()
            except Exception:
                pass

        del room.players[target_id]
        self.user_rooms.pop(target_id, None)

        return room

    async def start_challenge(self, user_id: str) -> tuple[RoomState, ChallengeState] | None:
        room_code = self.user_rooms.get(user_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room or room.host_user_id != user_id:
            return None
        if room.status != "waiting":
            return None

        # Need at least 2 players
        connected = [p for p in room.players.values() if p.is_connected]
        if len(connected) < MIN_PLAYERS_TO_START:
            raise ValueError(f"Need at least {MIN_PLAYERS_TO_START} connected players")

        # Generate text
        text = generate_test_text(
            mode=room.mode,
            duration_seconds=room.test_duration if room.mode == "time" else None,
            word_count=room.test_duration if room.mode == "words" else None,
            language=room.language,
            punctuation=room.punctuation,
            numbers=room.numbers,
        )

        challenge_id = str(uuid.uuid4())
        now_ms = int(time.time() * 1000)

        challenge = ChallengeState(
            id=challenge_id,
            room_id=room.id,
            text=text,
            language=room.language,
            mode=room.mode,
            duration=room.test_duration,
            countdown=room.countdown_duration,
            status="countdown",
            countdown_start_at=now_ms,
        )

        room.challenge = challenge
        room.status = "countdown"

        # Reset player states
        for p in room.players.values():
            p.is_ready = False
            p.wpm = 0.0
            p.accuracy = 0.0
            p.progress = 0.0
            p.correct_chars = 0
            p.errors = 0
            p.is_finished = False
            p.completion_time = 0
            p.result_id = None

        # Persist challenge
        self._persist_challenge(challenge, room)

        return room, challenge

    async def submit_result(
        self,
        user_id: str,
        wpm: float,
        accuracy: float,
        errors: int,
        characters: int,
        correct_chars: int,
        completion_time: int,
        keystrokes: str,
    ) -> tuple[RoomState, dict[str, Any]] | None:
        room_code = self.user_rooms.get(user_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room or not room.challenge:
            return None
        if room.challenge.status != "active" and room.challenge.status != "finished":
            return None
        if user_id in room.challenge.results_submitted:
            raise ValueError("Result already submitted")

        # Anti-cheat: validate timing
        now_ms = int(time.time() * 1000)
        elapsed = now_ms - room.challenge.started_at
        expected_ms = room.challenge.duration * 1000
        if elapsed > expected_ms + 5000:  # 5s grace
            raise ValueError("Challenge already ended")
        if completion_time < 1000:
            raise ValueError("Completion time too short")
        if wpm > 300:
            raise ValueError("Impossible WPM")

        room.challenge.results_submitted.add(user_id)

        player = room.players.get(user_id)
        if player:
            player.wpm = wpm
            player.accuracy = accuracy
            player.errors = errors
            player.correct_chars = correct_chars
            player.is_finished = True
            player.completion_time = completion_time

        # Calculate rank based on WPM then accuracy
        results = []
        for p in room.players.values():
            if p.is_finished:
                results.append((p.user_id, p.wpm, p.accuracy, p.completion_time))
        results.sort(key=lambda x: (-x[1], -x[2], x[3]))
        rank = next((i + 1 for i, r in enumerate(results) if r[0] == user_id), len(results) + 1)

        result_data = {
            "user_id": user_id,
            "wpm": wpm,
            "accuracy": accuracy,
            "errors": errors,
            "characters": characters,
            "correct_chars": correct_chars,
            "completion_time": completion_time,
            "rank": rank,
        }

        # Persist result
        self._persist_result(room.challenge.id, user_id, result_data, keystrokes)

        return room, result_data

    async def check_challenge_finished(self, room: RoomState) -> bool:
        if not room.challenge:
            return False
        connected = [p for p in room.players.values() if p.is_connected]
        return all(p.is_finished for p in connected) and len(connected) > 0

    async def finish_challenge(self, room: RoomState):
        if not room.challenge:
            return
        room.challenge.status = "finished"
        room.status = "finished"

        # Calculate final rankings
        results = []
        for p in room.players.values():
            if p.is_finished:
                results.append({
                    "user_id": p.user_id,
                    "username": p.username,
                    "avatar_url": p.avatar_url,
                    "wpm": p.wpm,
                    "accuracy": p.accuracy,
                    "errors": p.errors,
                    "characters": p.correct_chars + p.errors,
                    "correct_chars": p.correct_chars,
                    "completion_time": p.completion_time,
                    "rank": 0,
                })

        results.sort(key=lambda x: (-x["wpm"], -x["accuracy"], x["completion_time"]))
        for i, r in enumerate(results):
            r["rank"] = i + 1

        return results

    async def send_chat_message(self, user_id: str, content: str) -> dict[str, Any] | None:
        room_code = self.user_rooms.get(user_id)
        if not room_code:
            return None
        room = self.rooms.get(room_code)
        if not room:
            return None

        # Rate limit
        now = time.time()
        if user_id not in self._chat_rate_limits:
            self._chat_rate_limits[user_id] = []
        timestamps = self._chat_rate_limits[user_id]
        timestamps[:] = [t for t in timestamps if now - t < CHAT_RATE_LIMIT_WINDOW]
        if len(timestamps) >= CHAT_RATE_LIMIT_MSGS:
            raise ValueError("Chat rate limit exceeded")
        timestamps.append(now)

        # Validate
        content = content.strip()
        if not content or len(content) > 500:
            raise ValueError("Invalid message length")

        player = room.players.get(user_id)
        if not player:
            return None

        msg = {
            "message_id": str(uuid.uuid4()),
            "user_id": user_id,
            "username": player.username,
            "avatar_url": player.avatar_url,
            "content": content,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        room.chat_messages.append(msg)
        if len(room.chat_messages) > MAX_CHAT_HISTORY:
            room.chat_messages = room.chat_messages[-MAX_CHAT_HISTORY:]

        # Persist
        self._persist_message(room.id, user_id, content)

        return msg

    async def send_room_update(self, room: RoomState):
        await self._broadcast_to_room(room, {
            "event": "room_update",
            "players": self._players_list(room),
            "host_user_id": room.host_user_id,
            "status": room.status,
        })

    def get_room(self, room_code: str) -> RoomState | None:
        return self.rooms.get(room_code.upper())

    def get_user_room(self, user_id: str) -> RoomState | None:
        room_code = self.user_rooms.get(user_id)
        if room_code:
            return self.rooms.get(room_code)
        return None

    def _players_list(self, room: RoomState) -> list[dict[str, Any]]:
        return [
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
        ]

    async def _broadcast_to_room(self, room: RoomState, message: dict[str, Any]):
        dead: list[str] = []
        for uid, player in room.players.items():
            if player.ws and player.is_connected:
                try:
                    await player.ws.send_json(message)
                except Exception:
                    dead.append(uid)
        for uid in dead:
            player = room.players.get(uid)
            if player:
                player.is_connected = False
                player.ws = None
                player.last_disconnect_at = time.time()

    def _persist_room(self, room: RoomState):
        try:
            db = SessionLocal()
            try:
                from app.models.multiplayer import Room as RoomModel
                from app.models.types import utcnow

                now = utcnow()
                db_room = RoomModel(
                    id=room.id,
                    room_code=room.room_code,
                    host_user_id=room.host_user_id,
                    room_name=room.room_name,
                    status=room.status,
                    countdown_duration=room.countdown_duration,
                    test_duration=room.test_duration,
                    language=room.language,
                    mode=room.mode,
                    punctuation=room.punctuation,
                    numbers=room.numbers,
                    stop_on_error=room.stop_on_error,
                    max_players=room.max_players,
                    expires_at=datetime.fromtimestamp(room.expires_at, tz=timezone.utc).replace(tzinfo=None),
                    created_at=now,
                )
                db.add(db_room)

                # Add host as player
                from app.models.multiplayer import RoomPlayer
                db_player = RoomPlayer(
                    room_id=room.id,
                    user_id=room.host_user_id,
                    is_ready=False,
                    is_connected=True,
                    is_host=True,
                )
                db.add(db_player)
                db.commit()
            except Exception:
                db.rollback()
                logger.exception("Failed to persist room %s", room.room_code)
            finally:
                db.close()
        except Exception:
            logger.exception("DB session error persisting room")

    def _persist_challenge(self, challenge: ChallengeState, room: RoomState):
        try:
            db = SessionLocal()
            try:
                from app.models.multiplayer import MultiplayerChallenge
                db_challenge = MultiplayerChallenge(
                    id=challenge.id,
                    room_id=challenge.room_id,
                    text=challenge.text,
                    language=challenge.language,
                    mode=challenge.mode,
                    duration=challenge.duration,
                    countdown=challenge.countdown,
                    status=challenge.status,
                    created_at=datetime.now(timezone.utc).replace(tzinfo=None),
                )
                db.add(db_challenge)
                db.commit()
            except Exception:
                db.rollback()
                logger.exception("Failed to persist challenge")
            finally:
                db.close()
        except Exception:
            logger.exception("DB session error persisting challenge")

    def _persist_result(self, challenge_id: str, user_id: str, result: dict, keystrokes: str):
        try:
            db = SessionLocal()
            try:
                from app.models.multiplayer import ChallengeResult
                db_result = ChallengeResult(
                    challenge_id=challenge_id,
                    user_id=user_id,
                    wpm=result["wpm"],
                    accuracy=result["accuracy"],
                    errors=result["errors"],
                    characters=result["characters"],
                    correct_chars=result["correct_chars"],
                    completion_time=result["completion_time"],
                    keystrokes=keystrokes[:10000],  # Truncate for storage
                    rank=result["rank"],
                )
                db.add(db_result)
                db.commit()
            except Exception:
                db.rollback()
                logger.exception("Failed to persist result")
            finally:
                db.close()
        except Exception:
            logger.exception("DB session error persisting result")

    def _persist_message(self, room_id: str, user_id: str, content: str):
        try:
            db = SessionLocal()
            try:
                from app.models.multiplayer import RoomMessage
                msg = RoomMessage(
                    room_id=room_id,
                    user_id=user_id,
                    content=content,
                )
                db.add(msg)
                db.commit()
            except Exception:
                db.rollback()
            finally:
                db.close()
        except Exception:
            pass


# Singleton
room_manager = RoomManager()
