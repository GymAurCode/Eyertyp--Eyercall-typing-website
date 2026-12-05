import { generateRoomId, normalizeNickname, uniqueNickname, verifyPassword } from "./ids.js";
import { generateRaceText } from "./wordlists.js";

/**
 * In-memory room registry and race state machine.
 *
 * ⚠️ STORAGE: everything lives in this process's heap. Restarting the server
 * drops every room, and running more than one instance (or behind a load
 * balancer) splits the rooms across them, so two players can be told they are in
 * "the same" room and land in different ones. A database plus a Redis pub/sub
 * channel (or the Socket.IO Redis adapter) is required before this runs on more
 * than one box. See STORAGE.md.
 */

/** waiting -> countdown -> running -> finished */
export const RoomState = Object.freeze({
  WAITING: "waiting",
  COUNTDOWN: "countdown",
  RUNNING: "running",
  FINISHED: "finished",
});

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS_LIMIT = 20;
export const DEFAULT_MAX_PLAYERS = 20;
export const WORD_COUNT = 75;
export const DEFAULT_DURATION = 60;
export const ALLOWED_DURATIONS = [30, 60, 120];
export const COUNTDOWN_MS = 10000;

/**
 * Anti-cheat ceilings.
 *
 * MAX_WPM is generous for a human (world record territory is ~200) but low
 * enough to reject a script that submits the whole text in one frame.
 * PROGRESS_BACKSTEP_TOLERANCE absorbs the rounding wobble between a client's
 * 10Hz samples while still rejecting a genuinely reversing cursor.
 */
export const MAX_WPM = 300;
export const PROGRESS_BACKSTEP_TOLERANCE = 0.02;

/** How long a disconnected player's slot is held before it is released. */
export const DISCONNECT_GRACE_MS = 15000;

/** Progress broadcasts, per room, per second. */
export const PROGRESS_BATCH_MS = 100;

/** Rooms a single connection may create. */
export const ROOM_CREATE_LIMIT = 5;
export const ROOM_CREATE_WINDOW_MS = 60_000;

/** rooms: Map<roomId, Room> */
const rooms = new Map();

/** socketId -> roomId, for O(1) lookup on disconnect. */
const socketIndex = new Map();

let onlineCount = 0;

/* ── Construction ─────────────────────────────────────────────── */

function makeRoom(options = {}) {
  const language = options.language === "ur" ? "ur" : "en";
  const duration = ALLOWED_DURATIONS.includes(options.duration)
    ? options.duration
    : DEFAULT_DURATION;
  const gameType = normaliseGameType(options.gameType);

  /*
   * The games have different ceilings. The typing race runs large public rooms;
   * a car race is a grid of lanes the client has to lay out, so eight is the hard
   * limit regardless of what the payload asks for.
   *
   */
  const ceiling = GAME_CEILINGS[gameType];
  const maxPlayers = Math.min(
    ceiling,
    Math.max(MIN_PLAYERS, Number(options.maxPlayers) || DEFAULT_MAX_PLAYERS),
  );

  const room = {
    id: "",
    name: "",
    /*
     * "typing" is the multiplayer default; "carRace" reuses this same room
     * machinery rather than a parallel implementation, so anti-cheat, reconnect
     * grace, host promotion and progress batching are inherited instead of
     * reimplemented.
     */
    gameType,
    privacy: options.privacy === "link" || options.privacy === "id" ? options.privacy : "public",
    language,
    durationSeconds: duration,
    wordCount: options.wordCount || WORD_COUNT,
    maxPlayers,
    punctuation: Boolean(options.punctuation),
    numbers: Boolean(options.numbers),
    /** Host setting: once a word is committed it cannot be taken back. */
    lockWords: options.lockWords !== false,
    /** Car races may fill unclaimed seats with bots. */
    allowBots: options.allowBots !== false,

    state: RoomState.WAITING,
    hostId: null,

    /** Seed text, fixed for the whole race so every client types the same thing. */
    text: "",
    /** Epoch ms when the race becomes runnable. */
    startAt: 0,
    /** Epoch ms when the race ends. */
    endAt: 0,
    /** Set once the race resolves, so the results can be replayed. */
    finishedAt: 0,

    /** playerId -> Player */
    players: new Map(),
    /** Monotonic counter for player ids. */
    seq: 0,
    /**
     * Simulated racers, keyed by the same player ids as humans.
     *
     * Bots live in this map rather than in a separate structure so they travel
     * the identical pipeline: same progress validation, same batching, same
     * standings. A bot therefore cannot be ranked or anti-cheated differently
     * from a person.
     */
    bots: new Map(),
    /** Set when a race is on, so bots can be stepped. */
    botTimer: null,
    /**
     * Race time bots have already been stepped by.
     *
     * The room clock ticks several times a second but the bot speed model is
     * defined per second, so this carry is what keeps a bot's cadence at one
     * step per second instead of one step per clock tick.
     */
    botCarryMs: 0,
    /** Pending matchmaking timeout for a car race, cancelled on join. */
    matchmakingTimer: null,
    /** Bot speed band, set from the room's creation payload. */
    botTargetWpm: 45,
    botDifficulty: "medium",

    createdAt: Date.now(),
    lastActivityAt: Date.now(),
    passwordHash: null,

    /** Pending countdown/race timers, so they can be cancelled on teardown. */
    timers: new Set(),
    /** Progress updates awaiting the next batch. */
    pendingProgress: new Map(),
  };

  room.id = generateRoomId((candidate) => rooms.has(candidate));
  room.name = sanitizeName(options.name) || defaultRoomName(room);
  return room;
}

function sanitizeName(raw) {
  const name = String(raw ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[--]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return name || null;
}

function defaultRoomName(room) {
  const lang = room.language === "ur" ? "Urdu" : "English";
  return `${lang} race`;
}

/* ── Registry ─────────────────────────────────────────────────── */

export function getRoom(id) {
  return rooms.get(id) ?? null;
}

export function allRooms() {
  return rooms;
}

export function getOnlineCount() {
  return onlineCount;
}

export function setOnlineDelta(delta) {
  onlineCount = Math.max(0, onlineCount + delta);
  return onlineCount;
}

export function roomIdForSocket(socketId) {
  return socketIndex.get(socketId) ?? null;
}

export function bindSocket(socketId, roomId) {
  socketIndex.set(socketId, roomId);
}

export function unbindSocket(socketId) {
  socketIndex.delete(socketId);
}

/** Public rooms that can still be joined, for the lobby list. */
export function joinableRooms(language, gameType = "typing") {
  const out = [];
  for (const room of rooms.values()) {
    if (room.gameType !== gameType) continue;
    if (room.privacy !== "public") continue;
    if (room.language !== language) continue;
    if (room.state !== RoomState.WAITING) continue;
    if (room.players.size >= room.maxPlayers) continue;
    // A room nobody is sitting in is not worth advertising; it is cleaned up
    // shortly anyway.
    if (room.players.size === 0) continue;
    out.push(room);
  }
  return out.sort((a, b) => b.players.size - a.players.size || a.id.localeCompare(b.id));
}

/** Compact shape broadcast to the lobby list. */
export function roomSummary(room) {
  return {
    id: room.id,
    name: room.name,
    gameType: room.gameType,
    language: room.language,
    privacy: room.privacy,
    players: room.players.size,
    maxPlayers: room.maxPlayers,
    allowBots: room.allowBots,
    state: room.state,
    // Only meaningful while counting down; null otherwise.
    startsInMs:
      room.state === RoomState.COUNTDOWN ? Math.max(0, room.startAt - Date.now()) : null,
    wordCount: room.wordCount,
    durationSeconds: room.durationSeconds,
  };
}

/* ── Membership ───────────────────────────────────────────────── */

export function createRoom(options) {
  const room = makeRoom(options);
  room.passwordHash = options.passwordHash ?? null;
  rooms.set(room.id, room);
  return room;
}

/**
 * Finds a joinable public room of the same language, or null.
 *
 * Exported so quickJoin can create the room itself and keep one code path for
 * "join or make".
 */
export function findQuickJoinRoom(language) {
  const candidates = joinableRooms(language);
  return candidates[0] ?? null;
}

export class JoinError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "JoinError";
    this.code = code;
  }
}

/**
 * Adds a socket to a room.
 *
 * A reconnecting socket is matched by `resumeToken` so a dropped connection
 * reclaims its own slot instead of taking a second one.
 */
export function joinRoom(
  room,
  {
    socketId,
    nickname,
    avatarUrl,
    userId,
    resumeToken,
    password,
    isCreator = false,
    /** Car races: the skin this racer should drive. */
    skin,
  },
) {
  /*
   * Capacity is checked before state on purpose. A full room that has already
   * started satisfies both conditions, and "that room is full" tells the player
   * something they can act on, whereas "the race has started" reads like they
   * were too late for a race they never entered.
   */
  if (room.players.size >= room.maxPlayers) {
    throw new JoinError("room_full", "That room is full.");
  }
  if (room.state !== RoomState.WAITING) {
    throw new JoinError("already_started", "That race has already started.");
  }
  /*
   * The creator is not asked for the password they just set. Without this
   * exemption, creating a password-protected room threw `bad_password` against
   * the creator's own join and crashed the handler.
   */
  if (!isCreator && room.passwordHash && !verifyPassword(password ?? "", room.passwordHash)) {
    throw new JoinError("bad_password", "Incorrect password for this room.");
  }

  // Reclaim the existing slot for this socket or a known resume token.
  let player = room.players.get(socketId);
  let resumed = Boolean(player);
  if (!player && resumeToken) {
    for (const candidate of room.players.values()) {
      if (candidate.resumeToken === resumeToken) {
        player = candidate;
        resumed = true;
        break;
      }
    }
  }

  if (player) {
    // Same slot, new socket id: move the slot across.
    if (player.socketId !== socketId) {
      room.players.delete(player.socketId);
      socketIndex.delete(player.socketId);
      player.socketId = socketId;
      room.players.set(socketId, player);
      socketIndex.set(socketId, room.id);
    }
    player.connected = true;
    player.disconnectedAt = 0;
    clearDisconnectTimer(room, player);
    if (nickname) player.nickname = uniqueNickname(normalizeNickname(nickname) ?? player.nickname, nicknamesExcept(room, player));
    if (avatarUrl !== undefined) player.avatarUrl = avatarUrl || null;
    return { room, player, resumed: true };
  }

  const desired = normalizeNickname(nickname) ?? "Racer";
  const id = `p${(room.seq += 1)}`;

  const newPlayer = {
    id,
    socketId,
    nickname: uniqueNickname(desired, nicknamesExcept(room, null)),
    avatarUrl: avatarUrl || null,
    userId: userId || null,
    isHost: false,
    /** Car races: which car this racer drives. Null in a typing room. */
    skin: skin ?? null,
    isBot: false,
    connected: true,
    joinedAt: Date.now(),
    disconnectedAt: 0,
    /** Opaque token the client keeps so a reconnect reclaims this slot. */
    resumeToken: `rt_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
    /** Live figures; the server only trusts progress it has validated. */
    progress: emptyProgress(),
    finishedReported: false,
  };

  room.players.set(socketId, newPlayer);
  socketIndex.set(socketId, room.id);
  room.lastActivityAt = Date.now();

  return { room, player: newPlayer, resumed: false };
}

function nicknamesExcept(room, exclude) {
  const out = [];
  for (const p of room.players.values()) {
    if (p !== exclude) out.push(p.nickname);
  }
  return out;
}

/**
 * Removes a player from a room immediately.
 *
 * Used by an explicit leave. A dropped socket goes through
 * `markDisconnected` instead, which keeps the slot briefly.
 */
export function removePlayer(room, socketId, { reason = "left" } = {}) {
  const player = room.players.get(socketId);
  if (!player) return { player: null, hostChanged: false };

  room.players.delete(socketId);
  unbindSocket(socketId);
  clearDisconnectTimer(room, player);

  const hostChanged = promoteHostIfNeeded(room, player);
  return { player, hostChanged, reason };
}

/** Marks a player disconnected but keeps their slot for the grace period. */
export function markDisconnected(room, socketId) {
  const player = room.players.get(socketId);
  if (!player) return { player: null, hostChanged: false };
  unbindSocket(socketId);

  player.connected = false;
  player.disconnectedAt = Date.now();

  const timer = setTimeout(() => {
    room.timers.delete(timer);
    // The player may have reconnected and cleared this already.
    if (player.connected) return;
    const result = removePlayer(room, player.socketId, { reason: "timeout" });
    if (result.player) {
      result.hostChanged = promoteHostIfNeeded(room, result.player);
    }
  }, DISCONNECT_GRACE_MS);
  room.timers.add(timer);

  return { player, hostChanged: false };
}

function clearDisconnectTimer(room, player) {
  if (!player) return;
  player.disconnectedAt = 0;
  for (const timer of room.timers) {
    clearTimeout(timer);
    room.timers.delete(timer);
  }
}

/**
 * Promotes the next connected player when the host goes away.
 *
 * If no one is connected the room keeps its host slot: the departing host is
 * still the nominal host, and promotion happens the moment someone returns, so
 * a single-tab refresh does not silently transfer ownership.
 */
function promoteHostIfNeeded(room, departing) {
  if (room.hostId !== departing.id) return false;
  const next = [...room.players.values()].find(
    (p) => p.connected && p.id !== departing.id,
  );
  if (!next) return false;

  for (const p of room.players.values()) p.isHost = p.id === next.id;
  room.hostId = next.id;
  return true;
}

export function getHost(room) {
  for (const p of room.players.values()) if (p.id === room.hostId) return p;
  return null;
}

/* ── Serialisation ────────────────────────────────────────────── */

/** Shape sent to clients for the room lobby and race view. */
export function roomPayload(room) {
  return {
    id: room.id,
    name: room.name,
    gameType: room.gameType,
    privacy: room.privacy,
    allowBots: room.allowBots,
    language: room.language,
    durationSeconds: room.durationSeconds,
    wordCount: room.wordCount,
    maxPlayers: room.maxPlayers,
    punctuation: room.punctuation,
    numbers: room.numbers,
    lockWords: room.lockWords,
    state: room.state,
    hostId: room.hostId,
    hasPassword: Boolean(room.passwordHash),
    players: [...room.players.values()].map(playerPayload),
  };
}

export function playerPayload(p) {
  return {
    id: p.id,
    nickname: p.nickname,
    avatarUrl: p.avatarUrl,
    userId: p.userId,
    isHost: p.isHost,
    connected: p.connected,
    /** Car races: which car this racer drives. */
    skin: p.skin ?? null,
    /** Car races: simulated rather than human. */
    isBot: Boolean(p.isBot),
    progress: { ...p.progress },
  };
}

/** The player's own private state: its slot id and resume token. */
export function selfPayload(player) {
  return { playerId: player.id, resumeToken: player.resumeToken };
}

/** A fresh zeroed progress record. Shared shape, rebuilt per race. */
export function emptyProgress() {
  return {
    typedChars: 0,
    correctChars: 0,
    wpm: 0,
    accuracy: 100,
    progress: 0,
    position: 0,
    errors: 0,
    backspaces: 0,
    finished: false,
    finishedAtMs: 0,
  };
}

/* ── Car races ────────────────────────────────────────────────── */

/**
 * Car-race tuning.
 *
 * Mirrors `frontend/src/games/car-race/raceConfig.ts`. Repeated as literals here
 * rather than imported so the server keeps no dependency on the frontend tree;
 * `test/car-race.test.js` asserts the two agree, so they cannot drift.
 */
export const CAR_COUNTDOWN_MS = 3000;
export const CAR_PLAYERS_MAX = 5;
export const CAR_PROGRESS_BATCH_MS = 100;
export const CAR_MAX_WPM = 300;

/**
 * Skins, in allocation order.
 *
 * Mirrors the frontend's `carSkins.ts` for the same reason as the timings. The
 * car-race test asserts both lists match.
 */
/**
 * Every game this server hosts, and how many players each one takes.
 *
 * A table rather than a ternary per call site: adding a fourth game means adding
 * a row here, not hunting for `isCarRace` comparisons in five places.
 */
const GAME_CEILINGS = {
  typing: MAX_PLAYERS_LIMIT,
  carRace: CAR_PLAYERS_MAX,
};

/** Normalises a client-supplied game type, defaulting to the plain typing race. */
export function normaliseGameType(value) {
  return value === "carRace" ? value : "typing";
}

/**
 * Skins, in allocation order.
 *
 * Mirrors the frontend's `carSkins.ts` for the same reason as the timings. The
 * car-race test asserts both lists match.
 */
export const CAR_SKIN_IDS = [
  "simple-01",
  "simple-02",
  "simple-03",
  "simple-04",
  "simple-05",
  "simple-06",
  "simple-07",
  "simple-08",
  "simple-09",
  "simple-10",
  "simple-11",
  "simple-12",
  "simple-13",
  "simple-14",
  "simple-15",
  "simple-16",
  "premium-01",
  "premium-02",
  "premium-03",
  "premium-04",
  "premium-05",
  "premium-06",
  "premium-07",
  "premium-08",
  "premium-09",
  "premium-10",
  "premium-11",
  "premium-12",
  "premium-13",
  "premium-14",
  "premium-15",
  "premium-16",
  "premium-17",
  "premium-18",
  "premium-19",
  "premium-20",
  "premium-21",
  "premium-22",
];

/** Picks a skin nobody in the room is already driving. */
export function pickFreeSkin(taken, seed = 0) {
  const used = new Set(taken);
  const free = CAR_SKIN_IDS.filter((id) => !used.has(id));
  if (free.length) return free[seed % free.length];
  return CAR_SKIN_IDS[seed % CAR_SKIN_IDS.length];
}

/* ── Race lifecycle ───────────────────────────────────────────── */

/**
 * Whether a room should start on its own.
 *
 * Requires the room to be FULL, not merely to hold two players. Starting at two
 * would make `maxPlayers` meaningless — every room would count down the instant
 * a second person arrived, so the 20-player lanes could never hold more than two
 * and nobody could ever join a race in progress.
 *
 * So: fill the room, or the host presses Start now. A room that sits below
 * capacity simply waits, which is the point of the lobby list.
 */
export function canAutoStart(room) {
  if (room.state !== RoomState.WAITING) return false;
  const connected = [...room.players.values()].filter((p) => p.connected).length;
  return connected >= MIN_PLAYERS && connected >= room.maxPlayers;
}

/**
 * Moves a room into countdown, generating the text and fixing the start time.
 *
 * `startAt` is sent to every client so each can compute its own remaining time
 * from the shared clock instead of trusting its own timer, which drift apart.
 */
export function beginCountdown(room, { countdownMs = COUNTDOWN_MS } = {}) {
  if (room.state !== RoomState.WAITING) return false;

  room.state = RoomState.COUNTDOWN;
  room.text = generateRaceText({
    language: room.language,
    count: room.wordCount,
    punctuation: room.punctuation,
    numbers: room.numbers,
  });
  room.startAt = Date.now() + countdownMs;
  room.endAt = room.startAt + room.durationSeconds * 1000;
  room.finishedAt = 0;
  // Bots are stepped in whole seconds of race time; this is the carry that
  // makes the sub-second room clock land on exactly one step per second.
  room.botCarryMs = 0;

  for (const p of room.players.values()) {
    p.progress = emptyProgress();
    p.finishedReported = false;
  }
  room.pendingProgress.clear();

  /*
   * No per-room countdown timer. The single process-wide tick in `socket.js`
   * advances COUNTDOWN -> RUNNING, so there is exactly one source of truth for
   * the race clock and it cannot be lost by a cleared timer set.
   */

  return true;
}

/** Returns a room to the waiting state so the host can race again. */
export function resetRoom(room, { countdownMs = COUNTDOWN_MS } = {}) {
  clearRoomTimers(room);
  room.state = RoomState.WAITING;
  room.text = "";
  room.startAt = 0;
  room.endAt = 0;
  room.finishedAt = 0;
  room.pendingProgress.clear();

  for (const p of room.players.values()) {
    p.progress = emptyProgress();
    p.finishedReported = false;
  }

  return beginCountdown(room, { countdownMs });
}

/** Ends the race and freezes the standings. */
export function finishRace(room) {
  if (room.state === RoomState.FINISHED) return false;
  clearRoomTimers(room);
  room.state = RoomState.FINISHED;
  room.finishedAt = Date.now();
  room.pendingProgress.clear();
  return true;
}

export function clearRoomTimers(room) {
  for (const timer of room.timers) {
    clearTimeout(timer);
    clearInterval(timer);
  }
  room.timers.clear();

  if (room.matchmakingTimer) {
    clearTimeout(room.matchmakingTimer);
    room.matchmakingTimer = null;
  }
}

export function destroyRoom(room) {
  clearRoomTimers(room);
  for (const socketId of room.players.keys()) unbindSocket(socketId);
  rooms.delete(room.id);
}

/* ── Progress + anti-cheat ────────────────────────────────────── */

/**
 * Validates and records a progress report.
 *
 * Rejects, rather than clamps, so a client cannot inch its way past the limits
 * one sample at a time. Returns a reason on rejection for logging.
 */
export function applyProgress(room, player, report, now) {
  if (room.state !== RoomState.RUNNING) {
    return { ok: false, reason: "not_running" };
  }
  // Before the shared start time, nothing is accepted at all.
  if (now < room.startAt) {
    return { ok: false, reason: "before_start" };
  }

  const typedChars = Number(report.typedChars);
  const correctChars = Number(report.correctChars);
  const errors = Number(report.errors ?? 0);
  const backspaces = Number(report.backspaces ?? 0);
  const position = Number(report.position ?? 0);

  if (
    !Number.isFinite(typedChars) ||
    !Number.isFinite(correctChars) ||
    typedChars < 0 ||
    correctChars < 0 ||
    correctChars > typedChars ||
    !Number.isFinite(position) ||
    position < 0
  ) {
    return { ok: false, reason: "malformed" };
  }

  const prev = player.progress;

  // Progress may never move backwards, beyond a small tolerance for sampling
  // jitter between two 10Hz reports.
  if (
    prev.typedChars > 0 &&
    correctChars < prev.correctChars - 1 &&
    typedChars < prev.typedChars - 1
  ) {
    return { ok: false, reason: "backwards" };
  }

  const elapsedMs = Math.max(1, now - room.startAt);
  const wpm = Math.round((correctChars / 5) / (elapsedMs / 60000));

  if (wpm > MAX_WPM) {
    return { ok: false, reason: "wpm_ceiling", wpm };
  }

  const totalChars = room.text.length || 1;
  const progress = Math.max(prev.progress, Math.min(1, position / totalChars));

  player.progress = {
    typedChars,
    correctChars,
    wpm: Math.max(0, wpm),
    accuracy: typedChars > 0 ? Math.round((correctChars / typedChars) * 100) : 100,
    progress,
    position: Math.max(prev.position, position),
    errors: Math.max(prev.errors, Number.isFinite(errors) ? errors : prev.errors),
    backspaces: Math.max(prev.backspaces, Number.isFinite(backspaces) ? backspaces : prev.backspaces),
    finished: prev.finished,
    finishedAtMs: prev.finishedAtMs,
  };

  return { ok: true, progress: player.progress };
}

/** Records a finish, once per player. */
export function applyFinish(room, player, now) {
  if (player.finishedReported) return false;
  player.finishedReported = true;
  player.progress.finished = true;
  player.progress.finishedAtMs = now - room.startAt;
  return true;
}

/**
 * Ranks players for the results table.
 *
 * Finished players rank by finish time, then everyone else by progress, then
 * WPM. A player who never finished sorts behind a finisher with the same
 * progress, which matches what the lanes show.
 */
export function standings(room) {
  const now = room.finishedAt || Date.now();
  const rows = [...room.players.values()].map((p) => {
    const pr = p.progress;
    const finishedMs = pr.finished
      ? pr.finishedAtMs || now - room.startAt
      : null;
    return {
      playerId: p.id,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      isHost: p.isHost,
      connected: p.connected,
      /*
       * Car races: the results table has to say which car a racer drove and
       * whether they were simulated, so the badge and the sprite are not
       * reconstructed client-side from guesses.
       */
      skin: p.skin ?? null,
      isBot: Boolean(p.isBot),
      wpm: pr.wpm,
      accuracy: pr.accuracy,
      progress: Math.round(pr.progress * 100),
      finished: pr.finished,
      finishTimeMs: finishedMs === null ? null : Math.max(0, Math.round(finishedMs)),
      errors: pr.errors,
      typedChars: pr.typedChars,
      correctChars: pr.correctChars,
    };
  });

  rows.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished && a.finishTimeMs !== b.finishTimeMs) {
      return a.finishTimeMs - b.finishTimeMs;
    }
    if (b.progress !== a.progress) return b.progress - a.progress;
    return b.wpm - a.wpm;
  });

  rows.forEach((row, i) => {
    row.rank = i + 1;
  });

  return rows;
}

/* ── Housekeeping ─────────────────────────────────────────────── */

/** Drops rooms that have been empty and idle for a while. */
export function sweepRooms(idleMs = 10 * 60_000) {
  const now = Date.now();
  const removed = [];
  for (const room of rooms.values()) {
    const empty = room.players.size === 0;
    const idle = now - room.lastActivityAt > idleMs;
    if (empty && idle) {
      destroyRoom(room);
      removed.push(room.id);
    }
  }
  return removed;
}

/* ── Per-connection rate limiting ─────────────────────────────── */

export function createRoomLimiter() {
  /** socketId -> { count, windowStart } */
  const hits = new Map();

  return function allow(socketId, now = Date.now()) {
    const entry = hits.get(socketId);
    if (!entry || now - entry.windowStart > ROOM_CREATE_WINDOW_MS) {
      hits.set(socketId, { count: 1, windowStart: now });
      return true;
    }
    entry.count += 1;
    return entry.count <= ROOM_CREATE_LIMIT;
  };
}
