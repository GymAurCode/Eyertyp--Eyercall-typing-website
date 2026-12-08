/**
 * Multiplayer race state.
 *
 * Zustand, matching the rest of the app. The socket is a transport, not state:
 * every field here is derived from a server event or set by a local action, so a
 * reconnect re-syncs from `roomUpdate` / `raceState` rather than drifting.
 *
 * The server owns both clocks. `serverOffset` is measured against `serverTime`
 * so a client with a skewed system clock still agrees with everyone else about
 * when the race starts and ends.
 */

import { create } from "zustand";
import {
  getRaceSocket,
  type CreateRoomPayload,
  type RaceConnectionStatus,
  type RaceError,
  type RacePlayer,
  type RaceResults,
  type RaceState,
  type Room,
  type RoomPrivacy,
  type RoomSummary,
  type Standing,
} from "../lib/raceSocket";
import { useAuthStore } from "./authStore";
import { useVerificationPromptStore } from "./verificationPrompt";

/** Which screen the room view is showing. */
export type RaceView = "lobby" | "room" | "race" | "results";

/** How much of the race screen is visible. */
export type RaceViewMode = "auto" | "lanes" | "text";

/** Local nickname, persisted so a refresh keeps it. */
const NICK_KEY = "typeforge.mp_nickname";
/** Resume token per room, so a reconnect reclaims the same lane. */
const RESUME_KEY = "typeforge.mp_resume";

interface MultiplayerState {
  /* ── Connection ─────────────────────────────────────────── */
  status: RaceConnectionStatus;

  /* ── Identity ───────────────────────────────────────────── */
  nickname: string;
  /** True when the player is not tied to a signed-in account. */
  isGuest: boolean;
  avatarUrl: string | null;
  userId: string | null;

  /* ── Lobby ──────────────────────────────────────────────── */
  view: RaceView;
  online: number;
  rooms: RoomSummary[];
  /** Language tab on the lobby page. */
  lobbyLanguage: "en" | "ur";

  /* ── Room ───────────────────────────────────────────────── */
  room: Room | null;
  /** This connection's slot id within the room. */
  selfId: string | null;
  isHost: boolean;
  invitePath: string | null;
  /** Room id this socket believes it is in, for the reconnect path. */
  pendingRoomId: string | null;
  /**
   * Kept after a failed join so an invite link can be retried with the same
   * password. Cleared as soon as the join succeeds.
   */
  pendingPassword: string | null;
  resuming: boolean;

  /* ── Race ───────────────────────────────────────────────── */
  race: RaceState | null;
  text: string;
  showCursors: boolean;
  viewMode: RaceViewMode;

  /* ── Results ────────────────────────────────────────────── */
  results: RaceResults | null;

  /* ── Feedback ───────────────────────────────────────────── */
  error: RaceError | null;
  /** Room id the error refers to, so it can be shown next to the right field. */
  errorContext: "lobby" | "room" | "password" | null;

  /* ── Actions ────────────────────────────────────────────── */
  connect: () => void;
  disconnect: () => void;
  setNickname: (nickname: string, opts?: { avatarUrl?: string | null; userId?: string | null; isGuest?: boolean }) => void;
  setLobbyLanguage: (language: "en" | "ur") => void;

  /** Gate competitive actions; returns false when the account is unverified. */
  requireVerified: () => boolean;

  quickJoin: () => void;
  createRoom: (payload: Omit<CreateRoomPayload, "nickname">) => void;
  joinRoom: (roomId: string, password?: string) => void;
  /** Join from an invite link, using the id from the URL. */
  joinRoomFromPath: (roomId: string) => void;
  leaveRoom: () => void;
  backToLobby: () => void;

  startRace: () => void;
  playAgain: () => void;
  kickPlayer: (playerId: string) => void;

  setShowCursors: (show: boolean) => void;
  setViewMode: (mode: RaceViewMode) => void;

  clearError: () => void;
  /** Player list with the local player resolved for "You" labelling. */
  selectSelfPlayer: () => RacePlayer | null;
  selectIsHost: () => boolean;
}

function readNickname(): string {
  try {
    return localStorage.getItem(NICK_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeNickname(value: string): void {
  try {
    localStorage.setItem(NICK_KEY, value);
  } catch {
    /* storage unavailable — the nickname still works for this session */
  }
}

function readResume(): string | null {
  try {
    return localStorage.getItem(RESUME_KEY);
  } catch {
    return null;
  }
}

function writeResume(value: string | null): void {
  try {
    if (value) localStorage.setItem(RESUME_KEY, value);
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}

/** Resets every room-scoped field, leaving identity and lobby state intact. */
function emptyRoomState() {
  return {
    room: null,
    selfId: null,
    isHost: false,
    invitePath: null,
    pendingRoomId: null,
    pendingPassword: null,
    race: null,
    text: "",
    results: null,
    view: "lobby" as RaceView,
    resuming: false,
  };
}

export const useMultiplayerStore = create<MultiplayerState>((set, get) => {
  const socket = getRaceSocket();

  /* ── Socket wiring ─────────────────────────────────────────── */

  socket.on("hello", () => {
    set({ status: "connected" });
  });

  socket.onStatus((status) => {
    set({ status });

    /*
     * On reconnect, rejoin automatically. The server holds the player's slot
     * for the grace period, so this reclaims the same lane rather than adding a
     * duplicate. Only attempted when we were actually in a room.
     */
    if (status === "connected") {
      const { pendingRoomId, nickname, pendingPassword, view } = get();
      if (pendingRoomId && nickname && (view === "room" || view === "race" || view === "results")) {
        set({ resuming: true });
        socket.send("joinRoom", {
          roomId: pendingRoomId,
          nickname,
          password: pendingPassword ?? undefined,
          resumeToken: readResume() ?? undefined,
        });
      }
    }
  });

  socket.on("lobbyList", (payload) => {
    const { lobbyLanguage } = get();
    set({
      online: payload.online,
      /*
       * Only typing races belong in this list. The server also publishes car
       * races under `carEn`/`carUr`; filtering by gameType here means the two
       * games can share one broadcast without either lobby showing the other's
       * rooms.
       */
      rooms: (payload[lobbyLanguage] ?? []).filter(
        (r) => (r as { gameType?: string }).gameType !== "carRace",
      ),
    });
  });

  socket.on("nicknameSet", (payload) => {
    writeNickname(payload.nickname);
    set({ nickname: payload.nickname });
  });

  socket.on("roomCreated", (payload) => {
    writeResume(payload.self.resumeToken);
    set({
      ...emptyRoomState(),
      room: payload.room,
      selfId: payload.self.playerId,
      isHost: payload.self.playerId === payload.room.hostId,
      invitePath: payload.invitePath,
      pendingRoomId: payload.room.id,
      view: "room",
      error: null,
      errorContext: null,
    });
  });

  socket.on("roomJoined", (payload) => {
    writeResume(payload.self.resumeToken);
    set({
      ...emptyRoomState(),
      room: payload.room,
      selfId: payload.self.playerId,
      isHost: payload.self.playerId === payload.room.hostId,
      invitePath: payload.invitePath,
      pendingRoomId: payload.room.id,
      // The password has served its purpose; keeping it would re-send it on the
      // next join, and leave it sitting in memory.
      pendingPassword: null,
      resuming: false,
      // A room already mid-race drops the joiner straight into the race view.
      view:
        payload.room.state === "waiting" || payload.room.state === "countdown"
          ? "room"
          : "race",
      error: null,
      errorContext: null,
    });
  });

  socket.on("roomUpdate", (payload) => {
    const { selfId, view } = get();
    set({
      room: payload.room,
      isHost: selfId !== null && payload.room.hostId === selfId,
    });

    // A room that fell back to waiting (host reset it) returns to the room view.
    if (payload.room.state === "waiting" && view === "results") {
      set({ results: null, view: "room" });
    }
  });

  socket.on("raceState", (payload: RaceState) => {
    set({
      race: payload,
      text: payload.text,
      // Results are stale the moment a new race is prepared.
      results: null,
      view: payload.state === "finished" ? get().view : "race",
    });
  });

  socket.on("raceResults", (payload) => {
    set({ results: payload, view: "results" });
  });

  socket.on("playerDisconnected", () => {
    /*
     * The lane is greyed out via `player.connected`, which the next roomUpdate
     * carries. No local mutation needed here, and mutating optimistically would
     * fight the authoritative update if the player reconnects a moment later.
     */
  });

  socket.on("hostChanged", (payload) => {
    const { selfId } = get();
    set((s) => (s.room ? { isHost: payload.hostId === selfId } : {}));
  });

  socket.on("left", () => {
    writeResume(null);
    set({ ...emptyRoomState(), error: null, errorContext: null });
  });

  socket.on("kicked", (payload) => {
    writeResume(null);
    set({
      ...emptyRoomState(),
      error: { code: "kicked", message: `Removed from the room by ${payload.by}.` },
      errorContext: "lobby",
    });
  });

  socket.on("error", (payload: RaceError) => {
    // Map the code to where the message belongs in the UI.
    const context: MultiplayerState["errorContext"] =
      payload.code === "bad_password"
        ? "password"
        : payload.code === "room_full" || payload.code === "already_started"
          ? "room"
          : "lobby";

    const { error } = get();
    set({
      error: payload,
      errorContext: context,
      // A failed join must not leave the UI stuck on a spinner.
      resuming: false,
      ...(context === "lobby"
        ? { pendingRoomId: error?.code === payload.code ? null : get().pendingRoomId }
        : {}),
    });
  });

  return {
    status: "disconnected",
    nickname: readNickname(),
    isGuest: true,
    avatarUrl: null,
    userId: null,

    view: "lobby",
    online: 0,
    rooms: [],
    lobbyLanguage: "en",

    room: null,
    selfId: null,
    isHost: false,
    invitePath: null,
    pendingRoomId: null,
    pendingPassword: null,
    resuming: false,

    race: null,
    text: "",
    showCursors: true,
    viewMode: "auto",

    results: null,
    error: null,
    errorContext: null,

    connect: () => socket.connect(),

    disconnect: () => {
      socket.disconnect();
      writeResume(null);
      set({ ...emptyRoomState(), status: "disconnected", error: null });
    },

    setNickname: (nickname, opts) => {
      writeNickname(nickname);
      set({
        nickname,
        avatarUrl: opts?.avatarUrl ?? get().avatarUrl,
        userId: opts?.userId ?? get().userId,
        isGuest: opts?.isGuest ?? get().isGuest,
      });
      socket.send("setNickname", {
        nickname,
        avatarUrl: opts?.avatarUrl ?? null,
        userId: opts?.userId ?? null,
      });
    },

    setLobbyLanguage: (lobbyLanguage) => {
      set({ lobbyLanguage });
      // Re-ask for the list so the tab switch is immediate rather than waiting
      // for the next broadcast.
      socket.send("lobbyList");
    },

    quickJoin: () => {
      if (!get().requireVerified()) return;
      const { nickname, lobbyLanguage } = get();
      set({ error: null, errorContext: null, resuming: true });
      socket.send("quickJoin", { language: lobbyLanguage, nickname });
    },

    createRoom: (payload) => {
      if (!get().requireVerified()) return;
      const { nickname } = get();
      set({ error: null, errorContext: null, resuming: true });
      socket.send("createRoom", { ...payload, nickname });
    },

    joinRoom: (roomId, password) => {
      if (!get().requireVerified()) return;
      const { nickname } = get();
      set({
        error: null,
        errorContext: null,
        resuming: true,
        pendingRoomId: roomId,
        pendingPassword: password ?? null,
      });
      socket.send("joinRoom", { roomId, nickname, password });
    },

    joinRoomFromPath: (roomId) => {
      const { pendingPassword } = get();
      get().joinRoom(roomId, pendingPassword ?? undefined);
    },

    /*
      Races are a competitive feature: an account that has not confirmed its
      email cannot take a lane. Re-checked server-side too — the race server is
      separate, so this guard is the UI half of the rule.
    */
    requireVerified: () => {
      const user = useAuthStore.getState().user;
      if (!user || user.is_email_verified) return true;
      useVerificationPromptStore.getState().raise();
      set({
        error: {
          code: "EMAIL_NOT_VERIFIED",
          message:
            "Verify your email address to race. Your account is ready — confirm the email we sent you and come back.",
        },
        errorContext: "lobby",
      });
      return false;
    },

    leaveRoom: () => {
      writeResume(null);
      socket.send("leaveRoom");
      set({ ...emptyRoomState(), error: null, errorContext: null });
    },

    backToLobby: () => {
      set({ view: "lobby" });
      socket.send("lobbyList");
    },

    startRace: () => socket.send("startRace"),
    playAgain: () => socket.send("playAgain"),
    kickPlayer: (playerId) => socket.send("kickPlayer", { playerId }),

    setShowCursors: (showCursors) => set({ showCursors }),
    setViewMode: (viewMode) => set({ viewMode }),
    clearError: () => set({ error: null, errorContext: null }),

    selectSelfPlayer: () => {
      const { room, selfId } = get();
      if (!room || !selfId) return null;
      return room.players.find((p) => p.id === selfId) ?? null;
    },

    selectIsHost: () => get().isHost,
  };
});

/* ── Derived helpers ───────────────────────────────────────────── */

/** Total characters in the race text, the denominator for lane progress. */
export function raceTextLength(text: string): number {
  return text.length;
}

/** Standings with a stable sort, matching what the server sent. */
export function sortedStandings(results: RaceResults | null): Standing[] {
  if (!results) return [];
  return [...results.standings].sort((a, b) => a.rank - b.rank);
}

export type { RoomPrivacy };
