/**
 * Socket.IO wiring.
 *
 * The server owns both clocks: the countdown start and the race end. Clients
 * receive `startAt`/`endAt` and derive their own remaining time from them, so a
 * client with a slow frame or a throttled tab still agrees with everyone else.
 */

import {
  JoinError,
  PROGRESS_BATCH_MS,
  RoomState,
  allRooms,
  applyFinish,
  applyProgress,
  beginCountdown,
  CAR_COUNTDOWN_MS,
  bindSocket,
  canAutoStart,
  createRoom,
  createRoomLimiter,
  destroyRoom,
  emptyProgress,
  finishRace,
  findQuickJoinRoom,
  getOnlineCount,
  getRoom,
  joinableRooms,
  joinRoom,
  markDisconnected,
  playerPayload,
  removePlayer,
  resetRoom,
  roomIdForSocket,
  roomPayload,
  roomSummary,
  selfPayload,
  setOnlineDelta,
  standings,
  sweepRooms,
  unbindSocket,
  pickFreeSkin,
} from "./rooms.js";
import { hashPassword, normalizeNickname, normalizeRoomId } from "./ids.js";
import {
  addBots,
  clearBots,
  humanCount,
  stepRoomBots,
} from "./bots.js";
import { BOT_NAMES } from "./shared/bots.js";

/**
 * Grace period between the last keystroke and the race being closed.
 *
 * Long enough for the final report to flush and other players' trailing
 * progress to arrive, short enough that the results feel immediate.
 */
const FINISH_GRACE_MS = 600;

/** Emits the lobby list to everyone. */
function broadcastLobby(io) {
  io.emit("lobbyList", {
    online: getOnlineCount(),
    en: joinableRooms("en", "typing").map(roomSummary),
    ur: joinableRooms("ur", "typing").map(roomSummary),
    carEn: joinableRooms("en", "carRace").map(roomSummary),
    carUr: joinableRooms("ur", "carRace").map(roomSummary),
  });
}

/** Full room state, sent to everyone in the room. */
function broadcastRoom(io, room) {
  io.to(room.id).emit("roomUpdate", {
    room: roomPayload(room),
    startsInMs:
      room.state === RoomState.COUNTDOWN ? Math.max(0, room.startAt - Date.now()) : null,
  });
}

/**
 * The race payload.
 *
 * `serverTime` lets the client measure its clock offset instead of assuming its
 * own clock is correct, which matters on machines with a skewed system time.
 */
function raceStatePayload(room) {
  return {
    state: room.state,
    text: room.text,
    language: room.language,
    wordCount: room.wordCount,
    durationSeconds: room.durationSeconds,
    lockWords: room.lockWords,
    startAt: room.startAt,
    endAt: room.endAt,
    finishedAt: room.finishedAt,
    serverTime: Date.now(),
    players: [...room.players.values()].map(playerPayload),
  };
}

function emitRaceState(io, room) {
  io.to(room.id).emit("raceState", raceStatePayload(room));
}

function emitResults(io, room) {
  io.to(room.id).emit("raceResults", {
    roomId: room.id,
    roomName: room.name,
    language: room.language,
    durationSeconds: room.durationSeconds,
    finishedAt: room.finishedAt,
    standings: standings(room),
  });
}

/**
 * Starts a countdown once the room fills up, so a full room starts without the
 * host reaching for the button. Below capacity the room keeps waiting — that is
 * what lets a 20-player room gather its players.
 */
function maybeAutoStart(io, room) {
  if (!canAutoStart(room)) return;
  if (beginCountdown(room)) {
    emitRaceState(io, room);
    broadcastRoom(io, room);
  }
}

/**
 * Ticks every live room.
 *
 * Two things need a clock: the countdown → running transition and the race
 * deadline. A single interval per process rather than one timer per room keeps
 * the timer count bounded regardless of how many rooms are open.
 */
function startRoomClock(io) {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of liveRooms()) {
      if (room.state === RoomState.COUNTDOWN && now >= room.startAt) {
        room.state = RoomState.RUNNING;
        emitRaceState(io, room);
        broadcastRoom(io, room);
        continue;
      }

      // Bots advance on the same tick as the clock, so their progress is
      // broadcast at the same cadence as a human's.
      if (room.state === RoomState.RUNNING) stepRoomBots(room, now);

      if (room.state === RoomState.RUNNING && now >= room.endAt) {
        if (finishRace(room)) {
          emitResults(io, room);
          broadcastRoom(io, room);
        }
      }
    }
  }, 250);
  timer.unref?.();
  return timer;
}

/** Every room the server knows about, for the clock. */
function liveRooms() {
  return [...allRooms().values()];
}

/**
 * Flushes buffered progress per room at a fixed cadence.
 *
 * Clients report up to 10x/second each; with 20 players that is 200 messages a
 * second fanned out to 20 sockets. Batching turns that into one message per room
 * per 100ms, and only for players whose figures actually changed.
 */
function startProgressBatcher(io) {
  const timer = setInterval(() => {
    for (const room of allRoomsSafe()) {
      if (room.pendingProgress.size === 0) continue;
      if (room.state !== RoomState.RUNNING && room.state !== RoomState.FINISHED) {
        room.pendingProgress.clear();
        continue;
      }

      // Standings are read before the buffer is cleared, so a batch that
      // contains a finisher already reflects that finish when it is broadcast.
      const rows = standings(room);
      const order = new Map(rows.map((r) => [r.playerId, r.rank]));
      const updates = [...room.pendingProgress.values()];

      flushProgress(io, room, order);

      // A player reaching the end ends the race for everyone. Scheduled after a
      // short grace period so the final keystroke is the last thing applied.
      if (updates.some((u) => u.finished)) scheduleFinish(io, room);
    }
  }, PROGRESS_BATCH_MS);
  timer.unref?.();
  return timer;
}

/**
 * Sends the room's buffered progress to its players.
 *
 * Split out from the batcher so a finish can flush immediately rather than
 * waiting up to 100ms for the next tick.
 */
function flushProgress(io, room, order = null) {
  if (room.pendingProgress.size === 0) return;

  const updates = [...room.pendingProgress.values()];
  room.pendingProgress.clear();

  const ranks = order ?? new Map(standings(room).map((r) => [r.playerId, r.rank]));

  io.to(room.id).emit("progress", {
    serverTime: Date.now(),
    endAt: room.endAt,
    players: updates.map((u) => ({ ...u, rank: ranks.get(u.id) ?? null })),
  });
}

/**
 * Closes the race after a short grace period.
 *
 * The delay exists so the winning keystroke has landed and any trailing reports
 * from other players are batched in before standings are frozen. A room already
 * finished by the clock is left alone.
 */
function scheduleFinish(io, room) {
  const timer = setTimeout(() => {
    const live = getRoom(room.id);
    if (!live) return;
    // Fold in anything that arrived during the grace window.
    if (live.pendingProgress.size > 0) flushProgress(io, live);
    if (live.state === RoomState.RUNNING && finishRace(live)) {
      emitResults(io, live);
      broadcastRoom(io, live);
    }
  }, FINISH_GRACE_MS);
  timer.unref?.();
}

function allRoomsSafe() {
  return liveRooms();
}

/**
 * Handles a socket error without letting it kill the process.
 *
 * Errors are reported to the client as `{ code, message }` so the UI can show
 * something specific ("room full") instead of a generic failure.
 */
function fail(socket, code, message) {
  socket.emit("error", { code, message });
}

/**
 * Attaches all handlers.
 *
 * @param {import("socket.io").Server} io
 */
export function attachHandlers(io) {
  const allowCreate = createRoomLimiter();

  io.on("connection", (socket) => {
    setOnlineDelta(1);
    socket.emit("hello", { socketId: socket.id, serverTime: Date.now() });
    broadcastLobby(io);

    // Keeps proxies from dropping an idle socket mid-race.
    socket.on("ping", () => socket.emit("pong", { serverTime: Date.now() }));

    /** Nickname chosen before joining; also used as the display name in the lobby. */
    socket.data.nickname = null;
    socket.data.avatarUrl = null;
    socket.data.userId = null;

    socket.on("setNickname", (payload = {}) => {
      const nick = normalizeNickname(payload.nickname);
      if (!nick) {
        fail(socket, "bad_nickname", "Pick a nickname of 1-20 characters.");
        return;
      }
      socket.data.nickname = nick;
      if (typeof payload.avatarUrl === "string") {
        socket.data.avatarUrl = payload.avatarUrl.slice(0, 500) || null;
      }
      if (typeof payload.userId === "string") {
        socket.data.userId = payload.userId.slice(0, 64) || null;
      }
      socket.emit("nicknameSet", { nickname: nick });
      broadcastLobby(io);
    });

    /** The lobby list, on demand and on a timer from the client. */
    socket.on("lobbyList", () => broadcastLobby(io));

    /** Leaves whatever room this socket is in, if any. */
    const leaveCurrent = (reason) => {
      const roomId = roomIdForSocket(socket.id);
      if (!roomId) return;
      const room = getRoom(roomId);
      if (!room) {
        unbindSocket(socket.id);
        return;
      }

      const { hostChanged } = removePlayer(room, socket.id, { reason });

      // Empty room: tear it down rather than leaving a ghost in the list.
      if (room.players.size === 0) {
        destroyRoom(room);
        socket.emit("left", { reason });
        broadcastLobby(io);
        return;
      }

      if (hostChanged) {
        socket.to(room.id).emit("hostChanged", { hostId: room.hostId });
      }
      broadcastRoom(io, room);
      maybeAutoStart(io, room);
      broadcastLobby(io);
      socket.emit("left", { reason });
    };

    socket.on("leaveRoom", () => leaveCurrent("left"));

    /** Common tail for joinRoom / quickJoin / createRoom. */
    const finishJoin = (room, player, resumed) => {
      socket.join(room.id);
      bindSocket(socket.id, room.id);
      socket.emit("roomJoined", {
        room: roomPayload(room),
        self: selfPayload(player),
        resumed,
        invitePath: `/multiplayer/room/${room.id}`,
        hasPassword: Boolean(room.passwordHash),
      });
      broadcastRoom(io, room);
      maybeAutoStart(io, room);
      broadcastLobby(io);
    };

    socket.on("createRoom", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }
      if (!allowCreate(socket.id)) {
        fail(
          socket,
          "rate_limited",
          "Too many rooms created. Try again in a minute.",
        );
        return;
      }

      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before creating a room.");
        return;
      }
      socket.data.nickname = nickname;

      const password =
        typeof payload.password === "string" && payload.password.length > 0
          ? payload.password.slice(0, 64)
          : null;

      const room = createRoom({
        name: payload.roomName,
        privacy: payload.privacy,
        language: payload.language,
        duration: payload.duration,
        maxPlayers: payload.maxPlayers,
        punctuation: payload.punctuation,
        numbers: payload.numbers,
        lockWords: payload.lockWords,
        // Hashed here rather than inside createRoom so the plaintext never
        // reaches the room object.
        passwordHash: password ? hashPassword(password) : null,
      });

      const { player } = joinRoom(room, {
        socketId: socket.id,
        nickname,
        avatarUrl: socket.data.avatarUrl,
        userId: socket.data.userId,
        isCreator: true,
        /** Car races: which car this racer drives. */
        skin: payload.skin,
      });

      // First in, so first player is host.
      room.hostId = player.id;
      player.isHost = true;

      finishJoin(room, player, false);
      socket.emit("roomCreated", {
        room: roomPayload(room),
        self: selfPayload(player),
        invitePath: `/multiplayer/room/${room.id}`,
        // Only the boolean ever leaves the process; the hash stays in the room.
        hasPassword: Boolean(room.passwordHash),
      });
    });

    socket.on("joinRoom", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }

      const id = normalizeRoomId(payload.roomId);
      if (!id) {
        fail(socket, "bad_room_id", "That does not look like a room ID.");
        return;
      }

      const room = getRoom(id);
      if (!room) {
        fail(socket, "not_found", "No room with that ID.");
        return;
      }

      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before joining.");
        return;
      }
      socket.data.nickname = nickname;

      try {
        const { player, resumed } = joinRoom(room, {
          socketId: socket.id,
          nickname,
          avatarUrl: socket.data.avatarUrl,
          userId: socket.data.userId,
          resumeToken: payload.resumeToken,
          password: payload.password,
        });
        finishJoin(room, player, resumed);
      } catch (err) {
        if (err instanceof JoinError) fail(socket, err.code, err.message);
        else throw err;
      }
    });

    /**
     * Quick join: an open public room of the same language, else a new one.
     *
     * Creating here rather than in the client keeps "is it joinable" and "make
     * one" as a single server-side decision, so two players clicking at the same
     * moment cannot both create a room when one already had space.
     */
    socket.on("quickJoin", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }

      const language = payload.language === "ur" ? "ur" : "en";
      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before joining.");
        return;
      }
      socket.data.nickname = nickname;

      let room = findQuickJoinRoom(language);

      if (!room) {
        if (!allowCreate(socket.id)) {
          fail(socket, "rate_limited", "Too many rooms created. Try again in a minute.");
          return;
        }
        room = createRoom({
          language,
          duration: payload.duration,
          maxPlayers: payload.maxPlayers,
          punctuation: payload.punctuation,
          numbers: payload.numbers,
          name: payload.roomName,
        });
      }

      const { player } = joinRoom(room, {
        socketId: socket.id,
        nickname,
        avatarUrl: socket.data.avatarUrl,
        userId: socket.data.userId,
      });

      // A quick-joined room with nobody else in it is hosted by whoever made it.
      if (!room.hostId) {
        room.hostId = player.id;
        player.isHost = true;
      }

      finishJoin(room, player, false);
    });

    socket.on("startRace", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;

      const player = room.players.get(socket.id);
      if (!player || player.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can start the race.");
        return;
      }
      if (room.state !== RoomState.WAITING) {
        fail(socket, "already_started", "The race has already started.");
        return;
      }

      if (beginCountdown(room)) {
        emitRaceState(io, room);
        broadcastRoom(io, room);
      }
    });

    /**
     * Progress.
     *
     * Buffered into the room's pending map and flushed by the batcher, so a
     * 20-player room costs one broadcast per 100ms rather than 200.
     */
    socket.on("progress", (payload = {}) => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;

      const player = room.players.get(socket.id);
      if (!player) return;

      const now = Date.now();
      const verdict = applyProgress(room, player, payload, now);
      if (!verdict.ok) return; // Silently ignored; see anti-cheat notes.

      if (payload.finished) {
        applyFinish(room, player, now);
        // Ending on the final keystroke should not wait for the next batch, but
        // the results are only final once every other player's latest report has
        // been folded in. Flushing first, then closing, guarantees nobody is
        // ranked below a progress figure the server had not seen yet.
        flushProgress(io, room);
        scheduleFinish(io, room);
      }

      room.pendingProgress.set(player.id, {
        id: player.id,
        nickname: player.nickname,
        color: player.color,
        progress: player.progress.progress,
        wpm: player.progress.wpm,
        accuracy: player.progress.accuracy,
        errors: player.progress.errors,
        finished: player.progress.finished,
        connected: player.connected,
      });

      room.lastActivityAt = now;
    });

    socket.on("playAgain", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;
      const player = room.players.get(socket.id);
      if (!player || player.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can restart the race.");
        return;
      }
      resetRoom(room);
      emitRaceState(io, room);
      broadcastRoom(io, room);
    });

    socket.on("backToLobby", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;
      const player = room.players.get(socket.id);
      if (!player || player.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can return everyone to the lobby.");
        return;
      }
      // Back to the pre-race waiting state, then straight into a fresh
      // countdown so everyone gets the same text again.
      resetRoom(room, { countdownMs: 250 });
      emitRaceState(io, room);
      broadcastRoom(io, room);
    });

    socket.on("kickPlayer", (payload = {}) => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;
      const me = room.players.get(socket.id);
      if (!me || me.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can remove players.");
        return;
      }

      const target = [...room.players.values()].find((p) => p.id === payload.playerId);
      if (!target || target.isHost) return;

      const targetSocket = io.sockets.sockets.get(target.socketId);
      targetSocket?.emit("kicked", { by: me.nickname });
      targetSocket?.leave(room.id);
      removePlayer(room, target.socketId, { reason: "kicked" });

      broadcastRoom(io, room);
      maybeAutoStart(io, room);
      broadcastLobby(io);
    });

    socket.on("disconnect", () => {
      setOnlineDelta(-1);
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;

      if (room) {
        const { player } = markDisconnected(room, socket.id);
        if (player) {
          // Grey the lane immediately, but keep the slot so a refresh can
          // reclaim it. The room list stays unchanged until the grace expires.
          io.to(room.id).emit("playerDisconnected", {
            playerId: player.id,
            nickname: player.nickname,
          });
        }
      }
      broadcastLobby(io);
    });
  });

  /* ── Car races ────────────────────────────────────────────── */

  /** Matchmaking: how long to wait for a human before filling with bots. */
  const MATCHMAKING_MS = 15_000;

  /**
   * Starts (or restarts) the matchmaking timer.
   *
   * Re-armed on every join so the clock measures "time since the last human
   * arrived": a room where someone is still trickling in should not have its
   * seats filled out from under them.
   */
  function armMatchmaking(io, room) {
    if (room.gameType !== "carRace") return;
    if (room.matchmakingTimer) clearTimeout(room.matchmakingTimer);
    if (room.state !== RoomState.WAITING) return;

    room.matchmakingTimer = setTimeout(() => {
      room.matchmakingTimer = null;
      const live = getRoom(room.id);
      if (!live || live.state !== RoomState.WAITING) return;
      if (!live.allowBots) return;

      const seats = live.maxPlayers - live.players.size;
      if (seats <= 0) return;

      /*
       * Fill every empty seat, not a partial top-up: the alternative is a
       * countdown that starts with a half-empty grid, which looks broken. The
       * room only reaches this state after 15 seconds of nobody joining, so the
       * odds of a human arriving are already low.
       */
      const added = addBots(live, seats, {
        targetWpm: live.botTargetWpm || 45,
        difficulty: live.botDifficulty || "medium",
      });

      if (added > 0) {
        broadcastRoom(io, live);
        broadcastLobby(io);
        // A full grid starts itself, exactly as it would for human racers.
        maybeAutoStart(io, live);
      }
    }, MATCHMAKING_MS);

    room.matchmakingTimer.unref?.();
  }

  /** Human joining a matchmaking room: bots give up their seats. */
  function yieldBots(io, room) {
    if (room.gameType !== "carRace") return;
    const removed = clearBots(room);
    if (removed > 0) broadcastRoom(io, room);
    armMatchmaking(io, room);
  }

  io.on("connection", (socket) => {
    socket.on("carRace:createRoom", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }

      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before creating a room.");
        return;
      }
      socket.data.nickname = nickname;

      const password =
        typeof payload.password === "string" && payload.password.length > 0
          ? payload.password.slice(0, 64)
          : null;

      const room = createRoom({
        gameType: "carRace",
        name: payload.roomName,
        privacy: payload.privacy,
        language: payload.language,
        duration: payload.duration,
        /* How long the race's passage is. The host chooses it, and every racer
           in the room types the same words. */
        wordCount: payload.wordCount,
        maxPlayers: payload.maxPlayers,
        punctuation: false,
        numbers: false,
        allowBots: payload.allowBots !== false,
        passwordHash: password ? hashPassword(password) : null,
      });

      /* The host's mistake rule, applied to the whole room. */
      room.stopOnError = ["letter", "word", "off"].includes(payload.stopOnError)
        ? payload.stopOnError
        : "letter";

      const botCount = Number(payload.botCount);
      if (room.allowBots && Number.isFinite(botCount) && botCount > 0) {
        room.botTargetWpm = Number(payload.targetWpm) || 45;
        room.botDifficulty = payload.difficulty || "medium";
        addBots(room, Math.min(botCount, room.maxPlayers - 1), {
          targetWpm: room.botTargetWpm,
          difficulty: room.botDifficulty,
        });
      }

      const { player } = joinRoom(room, {
        socketId: socket.id,
        nickname,
        avatarUrl: socket.data.avatarUrl,
        userId: socket.data.userId,
        isCreator: true,
        skin: pickFreeSkin([...room.players.values()].map((p) => p.skin).filter(Boolean)),
      });

      room.hostId = player.id;
      player.isHost = true;

      socket.join(room.id);
      bindSocket(socket.id, room.id);

      socket.emit("carRace:roomCreated", {
        room: roomPayload(room),
        self: selfPayload(player),
        invitePath: `/games/car-race/race?mode=friends&room=${room.id}`,
        hasPassword: Boolean(room.passwordHash),
      });
      broadcastRoom(io, room);
      broadcastLobby(io);
    });

    socket.on("carRace:join", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }

      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before joining.");
        return;
      }
      socket.data.nickname = nickname;

      const id = normalizeRoomId(payload.roomId);
      if (!id) {
        fail(socket, "bad_room_id", "That does not look like a room ID.");
        return;
      }

      const room = getRoom(id);
      if (!room || room.gameType !== "carRace") {
        fail(socket, "not_found", "No car race with that ID.");
        return;
      }

      try {
        const { player, resumed } = joinRoom(room, {
          socketId: socket.id,
          nickname,
          avatarUrl: socket.data.avatarUrl,
          userId: socket.data.userId,
          resumeToken: payload.resumeToken,
          password: payload.password,
          skin: pickFreeSkin([...room.players.values()].map((p) => p.skin).filter(Boolean)),
        });

        socket.join(room.id);
        bindSocket(socket.id, room.id);

        socket.emit("carRace:roomJoined", {
          room: roomPayload(room),
          self: selfPayload(player),
          resumed,
          invitePath: `/games/car-race/race?mode=friends&room=${room.id}`,
        });

        yieldBots(io, room);
        broadcastRoom(io, room);
        maybeAutoStart(io, room);
      } catch (err) {
        if (err instanceof JoinError) fail(socket, err.code, err.message);
        else throw err;
      }
    });

    /**
     * Matchmaking.
     *
     * Joins an open car race of the same language, else creates one. Bots are
     * only added after the matchmaking timeout, so a player who finds a room
     * with a real opponent never races one by accident.
     */
    socket.on("carRace:quickMatch", (payload = {}) => {
      if (roomIdForSocket(socket.id)) {
        fail(socket, "already_in_room", "Leave your current room first.");
        return;
      }

      const language = payload.language === "ur" ? "ur" : "en";
      const nickname = normalizeNickname(payload.nickname) ?? socket.data.nickname;
      if (!nickname) {
        fail(socket, "no_nickname", "Set a nickname before joining.");
        return;
      }
      socket.data.nickname = nickname;

      let room = [...liveRooms()].find(
        (r) =>
          r.gameType === "carRace" &&
          r.privacy === "public" &&
          r.language === language &&
          r.state === RoomState.WAITING &&
          r.players.size < r.maxPlayers,
      );

      if (!room) {
        if (!allowCreate(socket.id)) {
          fail(socket, "rate_limited", "Too many rooms created. Try again in a minute.");
          return;
        }
        room = createRoom({
          gameType: "carRace",
          language,
          duration: payload.duration,
          maxPlayers: payload.maxPlayers,
          allowBots: payload.allowBots !== false,
        });
        room.botTargetWpm = Number(payload.targetWpm) || 45;
        room.botDifficulty = payload.difficulty || "medium";
      }

      const { player } = joinRoom(room, {
        socketId: socket.id,
        nickname,
        avatarUrl: socket.data.avatarUrl,
        userId: socket.data.userId,
        skin: pickFreeSkin([...room.players.values()].map((p) => p.skin).filter(Boolean)),
      });

      if (!room.hostId) {
        room.hostId = player.id;
        player.isHost = true;
      }

      socket.join(room.id);
      bindSocket(socket.id, room.id);

      socket.emit("carRace:roomJoined", {
        room: roomPayload(room),
        self: selfPayload(player),
        resumed: false,
        invitePath: `/games/car-race/race?mode=friends&room=${room.id}`,
      });

      armMatchmaking(io, room);
      // The timer was armed before this player joined, so a bot may already be
      // sitting in a seat they were queued for. Give it up, then re-arm.
      yieldBots(io, room);
      broadcastRoom(io, room);
      broadcastLobby(io);
      maybeAutoStart(io, room);
    });

    /** Manual top-up, for the "fill with bots" toggle on a friends room. */
    socket.on("carRace:addBots", (payload = {}) => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room || room.gameType !== "carRace") return;

      const me = room.players.get(socket.id);
      if (!me || me.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can add bots.");
        return;
      }

      const count = Math.max(1, Math.min(7, Number(payload.count) || 1));
      const added = addBots(room, count, {
        targetWpm: Number(payload.targetWpm) || room.botTargetWpm || 45,
        difficulty: payload.difficulty || room.botDifficulty || "medium",
      });

      broadcastRoom(io, room);
      broadcastLobby(io);
      // Filling the grid with bots can be what makes the room full.
      maybeAutoStart(io, room);
    });

    socket.on("carRace:progress", (payload = {}) => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;

      const player = room.players.get(socket.id);
      if (!player) return;

      const now = Date.now();
      // Same validation as the typing race: nothing before the start, and the
      // same WPM ceiling and no-going-backwards rules.
      const verdict = applyProgress(room, player, payload, now);
      if (!verdict.ok) return;

      if (payload.finished) {
        applyFinish(room, player, now);
        const closer = setTimeout(() => {
          const live = getRoom(room.id);
          if (live && live.state === RoomState.RUNNING && finishRace(live)) {
            emitResults(io, live);
            broadcastRoom(io, live);
          }
        }, 600);
        closer.unref?.();
      }

      room.pendingProgress.set(player.id, {
        id: player.id,
        nickname: player.nickname,
        skin: player.skin,
        isBot: false,
        progress: player.progress.progress,
        wpm: player.progress.wpm,
        accuracy: player.progress.accuracy,
        errors: player.progress.errors,
        finished: player.progress.finished,
        connected: true,
      });

      room.lastActivityAt = now;
    });

    socket.on("carRace:startRace", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room || room.gameType !== "carRace") return;

      const me = room.players.get(socket.id);
      if (!me || me.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can start the race.");
        return;
      }

      if (beginCountdown(room, { countdownMs: CAR_COUNTDOWN_MS })) {
        if (room.matchmakingTimer) {
          clearTimeout(room.matchmakingTimer);
          room.matchmakingTimer = null;
        }
        emitRaceState(io, room);
        broadcastRoom(io, room);
      }
    });

    socket.on("carRace:playAgain", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room || room.gameType !== "carRace") return;

      const me = room.players.get(socket.id);
      if (!me || me.id !== room.hostId) {
        fail(socket, "not_host", "Only the host can restart the race.");
        return;
      }

      resetRoom(room, { countdownMs: CAR_COUNTDOWN_MS });
      emitRaceState(io, room);
      broadcastRoom(io, room);
    });

    /** Bot count in a room, for the lobby's "waiting" copy. */
    socket.on("carRace:roomInfo", () => {
      const roomId = roomIdForSocket(socket.id);
      const room = roomId ? getRoom(roomId) : null;
      if (!room) return;
      socket.emit("carRace:roomInfo", {
        roomId: room.id,
        humans: humanCount(room),
        bots: room.bots.size,
        allowBots: room.allowBots,
      });
    });
  });


  const clock = startRoomClock(io);
  const batcher = startProgressBatcher(io);
  const sweeper = setInterval(() => sweepRooms(), 60_000);
  sweeper.unref?.();

  return () => {
    clearInterval(clock);
    clearInterval(batcher);
    clearInterval(sweeper);
  };
}

export { broadcastLobby };
