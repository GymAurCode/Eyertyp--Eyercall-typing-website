/**
 * Types for the car-race game.
 *
 * `CarPlayer` is the normalised shape both paths produce — the server room and
 * the client-side solo fallback — so the lanes and the results table never branch
 * on where the data came from.
 */

/* ── Settings ────────────────────────────────────────────────── */

/**
 * The three ways to race, as the in-game selector offers them.
 *
 * The selector lives *inside* the game rather than on a separate lobby page, so
 * these are the choices a player makes before the race starts.
 *
 *   - `bot` — a solo race against opponents simulated in the browser.
 *   - `multiplayer` — a real room on the race server, with real opponents.
 *   - `practice` — a time trial: no opponents, just the clock and the words.
 */
export type CarRaceMode = "bot" | "multiplayer" | "practice";

/** The room-backed modes, as the server knows them. */
export type CarRoomMode = "friends" | "random";

/** Every mode, in the order the selector shows them. */
export const CAR_RACE_MODES: ReadonlyArray<{ value: CarRaceMode; label: string }> = [
  { value: "bot", label: "VS Bot" },
  { value: "multiplayer", label: "Multiplayer" },
  { value: "practice", label: "Practice" },
];

export type BotDifficulty = "easy" | "medium" | "hard" | "insane" | "match";
export type CarLanguage = "en" | "ur";
export type CarPrivacy = "link" | "id";
export type CarRoomState = "waiting" | "countdown" | "running" | "finished";
export type CarViewMode = "lanes" | "text";

/**
 * The text lengths a race can be, in words.
 *
 * The length decides how long the race is *supposed* to take, and the duration
 * decides how long it actually has. A forty-word race at a hundred words per
 * minute is twenty-four seconds of typing, so a thirty-second race is a sprint
 * and a two-minute one is a long haul.
 */
export const CAR_TEXT_LENGTHS = [20, 40, 60, 100] as const;
export const CAR_DEFAULT_TEXT_LENGTH = 40;

/** The race durations, in seconds. */
export const CAR_DURATIONS = [30, 60, 120] as const;
export const CAR_DEFAULT_DURATION = 60;

/**
 * What a wrong key does.
 *
 * - `"letter"` — the wrong key is refused. The caret does not move, the
 *   character flashes red, the car skids, and the player must press the right
 *   key. TypeRacer's rule, and the default for this game.
 * - `"word"` — the wrong character is committed and shown red, but Space cannot
 *   commit the next word until the current one is clean. Backspace works.
 * - `"off"` — wrong characters are committed and shown red, and the player
 *   types straight through. Backspace works.
 *
 * In a room this is the host's setting and the server sends it, so every racer
 * faces the same rule.
 */
export type CarStopOnError = "letter" | "word" | "off";

export const STOP_ON_ERROR_OPTIONS: ReadonlyArray<{
  value: CarStopOnError;
  label: string;
  hint: string;
}> = [
  { value: "letter", label: "Letter", hint: "A wrong key is not accepted" },
  { value: "word", label: "Word", hint: "Space waits until the word is right" },
  { value: "off", label: "Off", hint: "Type through your mistakes" },
];

/** The rule a solo race uses unless the player picks another. */
export const CAR_DEFAULT_STOP_ON_ERROR: CarStopOnError = "letter";

export function normaliseStopOnError(value: unknown): CarStopOnError {
  return value === "word" || value === "off" ? value : CAR_DEFAULT_STOP_ON_ERROR;
}

export const BOT_COUNT_MIN = 1;

/**
 * The most cars that can be on a track at once, the player's own included.
 *
 * A top-down track shows every car in its own lane, so the field is limited
 * by the height of the road: five cars is what fits in a lane each without
 * the cars overlapping into an unreadable smear.
 *
 * This is a limit on a *race*, not on the garage — the garage still shows
 * every car the game has.
 */
export const CAR_MAX_CARS = 5;

/** The most opponents a bot race can field. */
export const BOT_COUNT_MAX = CAR_MAX_CARS - 1;

/** The most racers a room can hold. */
export const CAR_PLAYERS_MAX = CAR_MAX_CARS;

/* ── Racer ───────────────────────────────────────────────────── */

export interface CarPlayer {
  id: string;
  nickname: string;
  skin: string;
  isBot: boolean;
  isSelf: boolean;
  connected: boolean;
  wpm: number;
  /** (all keystrokes / 5) / minutes — counts mistakes as speed. */
  rawWpm: number;
  accuracy: number;
  /** 0–1 along the road. */
  progress: number;
  errors: number;
  finished: boolean;
  /**
   * When this racer finished, in race time.
   *
   * Null until they do. The results rank the finishers by it, so it is the
   * difference between first place and second.
   */
  finishTimeMs?: number | null;
  /** 1-based. Null before the race starts. */
  rank?: number | null;
  /** Visual only: the local player just mistyped. */
  skidding?: boolean;
  /** Visual only: the local nitro streak is active. */
  nitro?: boolean;
}

export interface CarStanding extends CarPlayer {
  rank: number;
  finishTimeMs: number | null;
  /** Expected characters the racer missed most, for the results table. */
  problemKeys?: Array<{ key: string; count: number }>;
}

/* ── Race ────────────────────────────────────────────────────── */

export interface CarRoom {
  id: string;
  name: string;
  gameType: "carRace";
  privacy: CarPrivacy;
  language: CarLanguage;
  durationSeconds: number;
  maxPlayers: number;
  wordCount: number;
  state: CarRoomState;
  hostId: string;
  allowBots: boolean;
  /** The host's rule. Everyone in the room faces this one. */
  stopOnError: CarStopOnError;
  players: CarPlayer[];
}

export interface CarRaceState {
  state: CarRoomState;
  text: string;
  language: CarLanguage;
  wordCount: number;
  durationSeconds: number;
  stopOnError: CarStopOnError;
  /** Epoch ms when typing opens. */
  startAt: number;
  /** Epoch ms when the race closes. */
  endAt: number;
  /** Lets the client measure its offset from the server's clock. */
  serverTime: number;
  players: CarPlayer[];
}

export interface CarResults {
  roomId: string;
  standings: CarStanding[];
  finishedAt: number;
}

/* ── Payloads ────────────────────────────────────────────────── */

export interface SoloSettings {
  nickname: string;
  skin: string;
  botCount: number;
  difficulty: BotDifficulty;
  /** Used by the "match" difficulty. */
  playerAvgWpm: number;
  language: CarLanguage;
  duration: number;
  /** How many words the race is. */
  wordCount: number;
  /** Host-equivalent rule; solo races have no host, so this is the player's. */
  stopOnError: CarStopOnError;
}

export interface CreateCarRoomPayload {
  roomName?: string;
  privacy: CarPrivacy;
  password?: string | null;
  language: CarLanguage;
  duration: number;
  /** How many words the race's passage is. */
  wordCount?: number;
  maxPlayers: number;
  /** Fill unclaimed seats with bots when the race begins. */
  allowBots: boolean;
  /** The host's mistake rule, applied to the whole room. */
  stopOnError: CarStopOnError;
}
