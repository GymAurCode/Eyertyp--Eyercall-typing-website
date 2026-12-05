/**
 * Socket.IO transport for the multiplayer race server.
 *
 * Replaces the old raw-WebSocket client (`multiplayerSocket.ts`), which spoke to
 * the Python backend's `/ws/multiplayer` and required a JWT. The race server is
 * unauthenticated — players are identified by nickname — so there is no token to
 * attach and no `authApi.me()` gate.
 *
 * One singleton socket for the whole app, with handler registration that mirrors
 * the old client's surface so the store could swap over without changing shape.
 */

import { io, type Socket } from "socket.io-client";

/**
 * Where the socket connects.
 *
 * Empty string means "the current origin", which is what both cases want: in dev
 * the Vite proxy forwards `/race/socket.io/` to the server, and in production the
 * app is served from the same host as the socket. Set `VITE_RACE_SERVER_URL` to
 * point at a different origin.
 *
 * Note the mount path is a separate option below — appending "/race" here would
 * be parsed by socket.io-client as a *namespace* and fail with "Invalid
 * namespace".
 */
export const RACE_SOCKET_URL =
  (import.meta.env.VITE_RACE_SERVER_URL as string | undefined)?.replace(
    /\/$/,
    "",
  ) ?? "";

/** Socket.IO engine mount path. Must match the server's `path` option. */
export const RACE_SOCKET_PATH = "/race/socket.io/";

export type RaceConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export interface RaceError {
  code: string;
  message: string;
}

type Handler = (payload: never) => void;
type StatusHandler = (status: RaceConnectionStatus) => void;

/**
 * A room update, shared with the typing races.
 *
 * The same event every race room broadcasts, so `gameType` is how a client
 * tells its own room from a race's — comparing room ids alone would leave a
 * client that is in both treating race traffic as its roster.
 */
export interface RoomUpdateEvent {
  room: {
    id: string;
    state?: string;
    gameType?: string;
    players?: unknown[];
  };
}

/** Events the server can send. Anything else is ignored. */
export interface ServerEvents {
  hello: { socketId: string; serverTime: number };
  nicknameSet: { nickname: string };
  lobbyList: {
    online: number;
    en: RoomSummary[];
    ur: RoomSummary[];
    /** Car races, published on the same broadcast. */
    carEn: RoomSummary[];
    carUr: RoomSummary[];
  };
  roomCreated: RoomJoinPayload & { hasPassword: boolean };
  roomJoined: RoomJoinPayload & { hasPassword: boolean };
  roomUpdate: { room: Room; startsInMs: number | null };
  raceState: RaceState;
  progress: ProgressBatch;
  raceResults: RaceResults;
  playerDisconnected: { playerId: string; nickname: string };
  hostChanged: { hostId: string };
  left: { reason: string };
  kicked: { by: string };
  error: RaceError;

  /* ── Car race ───────────────────────────────────────────── */

  "carRace:roomCreated": CarRoomCreated;
  "carRace:roomJoined": CarRoomJoined;
  "carRace:roomInfo": {
    roomId: string;
    humans: number;
    bots: number;
    allowBots: boolean;
  };
}

/** Events the client can send. */
export interface ClientEvents {
  setNickname: { nickname: string; avatarUrl?: string | null; userId?: string | null };
  lobbyList: Record<string, never>;
  createRoom: CreateRoomPayload;
  joinRoom: JoinRoomPayload;
  quickJoin: QuickJoinPayload;
  leaveRoom: Record<string, never>;
  startRace: Record<string, never>;
  progress: ProgressReport;
  playAgain: Record<string, never>;
  kickPlayer: { playerId: string };
  ping: Record<string, never>;

  /* ── Car race ───────────────────────────────────────────── */

  "carRace:createRoom": {
    roomName?: string;
    privacy: RoomPrivacy;
    password?: string | null;
    language: "en" | "ur";
    duration: number;
    maxPlayers: number;
    allowBots: boolean;
    nickname?: string;
    /** VS BOTS: how many opponents, and how fast. */
    botCount?: number;
    targetWpm?: number;
    difficulty?: string;
  };
  "carRace:join": {
    roomId: string;
    password?: string;
    resumeToken?: string;
    nickname?: string;
  };
  "carRace:quickMatch": {
    language: "en" | "ur";
    nickname?: string;
    duration?: number;
    maxPlayers?: number;
    allowBots?: boolean;
    targetWpm?: number;
    difficulty?: string;
  };
  "carRace:addBots": { count: number; targetWpm?: number; difficulty?: string };
  "carRace:progress": ProgressReport;
  "carRace:startRace": Record<string, never>;
  "carRace:playAgain": Record<string, never>;
  "carRace:roomInfo": Record<string, never>;
}

/* ── Wire types ───────────────────────────────────────────────── */

export interface RoomSummary {
  id: string;
  name: string;
  gameType: "typing" | "carRace";
  language: "en" | "ur";
  privacy: RoomPrivacy;
  players: number;
  maxPlayers: number;
  /** Car races may top up empty seats with bots. */
  allowBots: boolean;
  state: RoomStateName;
  startsInMs: number | null;
  wordCount: number;
  durationSeconds: number;
}

export type RoomStateName = "waiting" | "countdown" | "running" | "finished";
export type RoomPrivacy = "public" | "link" | "id";

export interface PlayerProgress {
  typedChars: number;
  correctChars: number;
  wpm: number;
  rawWpm?: number;
  accuracy: number;
  progress: number;
  position: number;
  errors: number;
  backspaces: number;
  finished: boolean;
  finishedAtMs: number;
}

export interface RacePlayer {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  userId: string | null;
  isHost: boolean;
  connected: boolean;
  /** Car races: the skin this racer drives. */
  skin: string | null;
  /** Car races: simulated rather than human. */
  isBot: boolean;
  progress: PlayerProgress;
}

export interface Room {
  id: string;
  name: string;
  /** "typing" for the multiplayer race, "carRace" for the game. */
  gameType: "typing" | "carRace";
  privacy: RoomPrivacy;
  language: "en" | "ur";
  durationSeconds: number;
  wordCount: number;
  maxPlayers: number;
  punctuation: boolean;
  numbers: boolean;
  lockWords: boolean;
  /** Car races may fill unclaimed seats with bots. */
  allowBots: boolean;
  /** Car races: the host's mistake rule. */
  stopOnError?: "letter" | "word" | "off";
  state: RoomStateName;
  hostId: string;
  hasPassword: boolean;
  players: RacePlayer[];
}

export interface RoomJoinPayload {
  room: Room;
  /** This connection's player slot. */
  self: { playerId: string; resumeToken: string };
  resumed: boolean;
  invitePath: string;
}

export interface RaceState {
  state: RoomStateName;
  /** Identical for everyone in the room. */
  text: string;
  language: "en" | "ur";
  wordCount: number;
  durationSeconds: number;
  lockWords: boolean;
  /** Car races: the host's mistake rule. */
  stopOnError?: "letter" | "word" | "off";
  /** Epoch ms when typing opens. */
  startAt: number;
  /** Epoch ms when the race closes. */
  endAt: number;
  finishedAt: number;
  /** Lets the client measure its clock offset against the server's. */
  serverTime: number;
  players: RacePlayer[];
}

export interface ProgressReport {
  typedChars: number;
  correctChars: number;
  position: number;
  errors: number;
  backspaces: number;
  finished: boolean;
}

export interface ProgressUpdate {
  id: string;
  nickname: string;
  color?: string;
  /** Car races: the skin being driven. */
  skin?: string | null;
  /** Car races: simulated rather than human. */
  isBot?: boolean;
  progress: number;
  wpm: number;
  accuracy: number;
  errors: number;
  finished: boolean;
  connected: boolean;
  rank: number | null;
}

export interface ProgressBatch {
  serverTime: number;
  endAt: number;
  players: ProgressUpdate[];
}

export interface Standing {
  playerId: string;
  nickname: string;
  avatarUrl: string | null;
  isHost: boolean;
  connected: boolean;
  /** Car races: the skin being driven. */
  skin?: string | null;
  /** Car races: simulated rather than human. */
  isBot?: boolean;
  wpm: number;
  rawWpm?: number;
  accuracy: number;
  /** 0-100. */
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  errors: number;
  typedChars: number;
  correctChars: number;
  rank: number;
}

export interface RaceResults {
  roomId: string;
  roomName: string;
  language: "en" | "ur";
  durationSeconds: number;
  finishedAt: number;
  standings: Standing[];
}

export interface CreateRoomPayload {
  roomName?: string;
  privacy: RoomPrivacy;
  language: "en" | "ur";
  duration: number;
  maxPlayers: number;
  punctuation: boolean;
  numbers: boolean;
  lockWords: boolean;
  password?: string | null;
  nickname?: string;
}

export interface CarRoomCreated {
  room: Room;
  self: { playerId: string; resumeToken: string };
  invitePath: string;
  hasPassword: boolean;
}

export interface CarRoomJoined extends CarRoomCreated {
  resumed: boolean;
}

export interface JoinRoomPayload {
  roomId: string;
  password?: string;
  resumeToken?: string;
  nickname?: string;
}

export interface QuickJoinPayload {
  language: "en" | "ur";
  nickname?: string;
}

/* ── Client ───────────────────────────────────────────────────── */

/**
 * Thin wrapper over the socket.
 *
 * Deliberately minimal: it owns the connection lifecycle and reconnection, and
 * nothing else. All game state lives in the Zustand store, so there is no state
 * here to drift.
 */
export class RaceSocket {
  private socket: Socket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private statusHandlers = new Set<StatusHandler>();
  private status: RaceConnectionStatus = "disconnected";
  private intentionalClose = false;
  /**
   * Commands issued before the handshake finishes.
   *
   * Socket.IO itself buffers emits on an unconnected socket, but this wrapper
   * used to drop them. That matters most on a room deep link, where the route
   * sends `joinRoom` as soon as it mounts, a few milliseconds before the socket
   * opens. Identity and room entry are safe to replay; live typing progress is
   * not, so only the commands below are queued.
   */
  private queued: Array<{ event: string; payload: unknown }> = [];
  private static readonly QUEUEABLE = new Set<string>([
    "setNickname",
    "lobbyList",
    "createRoom",
    "joinRoom",
    "quickJoin",
  ]);

  getStatus(): RaceConnectionStatus {
    return this.status;
  }

  isConnected(): boolean {
    return this.socket?.connected === true;
  }

  private setStatus(status: RaceConnectionStatus): void {
    this.status = status;
    for (const h of this.statusHandlers) {
      try {
        h(status);
      } catch {
        /* one bad listener must not stop the rest */
      }
    }
  }

  connect(): void {
    if (this.socket) return;

    this.intentionalClose = false;
    this.setStatus("connecting");

    const socket = io(RACE_SOCKET_URL, {
      /*
       * Must match the server's mount path. The Vite proxy forwards this path to
       * the server; with the default /socket.io/ the handshake never matches and
       * the connection hangs until the reconnection limit is hit.
       */
      path: RACE_SOCKET_PATH,
      // WebSocket first: the dev proxy handles the upgrade, and long-polling
      // adds latency to progress updates for no benefit on localhost.
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
      // Race rounds are 30-120s, so give up after ~15s rather than retrying
      // forever against a server that is not running.
      reconnectionAttempts: 12,
    });

    socket.on("connect", () => {
      this.setStatus("connected");
      // Replay commands sent during the handshake, in their original order.
      const queued = this.queued;
      this.queued = [];
      for (const item of queued) {
        socket.emit(item.event, item.payload);
      }
    });

    socket.on("disconnect", () => {
      if (this.intentionalClose) this.setStatus("disconnected");
      else this.setStatus("reconnecting");
    });

    socket.on("connect_error", () => {
      this.setStatus(this.intentionalClose ? "disconnected" : "reconnecting");
    });

    // Forward every server event to the registered handlers.
    socket.onAny((event: string, payload: unknown) => {
      const set = this.handlers.get(event);
      if (!set) return;
      for (const h of [...set]) {
        try {
          (h as (p: unknown) => void)(payload);
        } catch {
          /* a throwing subscriber must not break the others */
        }
      }
    });

    this.socket = socket;
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.queued = [];
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.setStatus("disconnected");
  }

  send<K extends keyof ClientEvents>(
    event: K,
    payload?: ClientEvents[K],
  ): void {
    const body = payload ?? ({} as ClientEvents[K]);
    if (this.socket?.connected) {
      this.socket.emit(event, body);
      return;
    }
    if (RaceSocket.QUEUEABLE.has(event)) {
      this.queued.push({ event, payload: body });
    }
  }

  on<K extends keyof ServerEvents>(
    event: K,
    handler: (payload: ServerEvents[K]) => void,
  ): () => void {
    const key = event as string;
    if (!this.handlers.has(key)) this.handlers.set(key, new Set());
    this.handlers.get(key)!.add(handler as Handler);
    return () => {
      this.handlers.get(key)?.delete(handler as Handler);
    };
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    // Deliver the current state immediately so a late subscriber is not left
    // showing "disconnected" while the socket is already open.
    handler(this.status);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }
}

let instance: RaceSocket | null = null;

export function getRaceSocket(): RaceSocket {
  if (!instance) instance = new RaceSocket();
  return instance;
}

/** Test seam: drops the singleton so a suite can build its own. */
export function resetRaceSocket(): void {
  instance?.disconnect();
  instance = null;
}
