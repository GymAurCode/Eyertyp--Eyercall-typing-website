/**
 * Car-race rooms over the shared race socket.
 *
 * Reuses the multiplayer transport and the server's room system: the car-race
 * events carry a `carRace:` prefix but arrive on the same socket, so there is one
 * connection to manage rather than two.
 *
 * Normalises everything to `CarPlayer` so `CarRaceView` cannot tell whether the
 * race came from here or from the client-side solo fallback.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRaceSocket, type Room } from "../../lib/raceSocket";
import { CAR_PROGRESS_BATCH_MS } from "./raceConfig";
import type { CarPlayer, CarRoomState, CarStanding, CreateCarRoomPayload, CarStopOnError } from "./types";
import { normaliseStopOnError } from "./types";

export interface UseCarRaceRoomResult {
  /** False until the socket is up, which is when the solo fallback kicks in. */
  online: boolean;
  room: Room | null;
  race: {
    state: CarRoomState;
    text: string;
    startAt: number;
    endAt: number;
    durationSeconds: number;
    language: "en" | "ur";
    /** The host's rule. Identical for everyone in the room. */
    stopOnError: CarStopOnError;
  } | null;
  players: CarPlayer[];
  selfId: string | null;
  isHost: boolean;
  countdownSec: number;
  elapsedMs: number;
  results: CarStanding[] | null;
  invitePath: string | null;
  hasPassword: boolean;
  error: { code: string; message: string } | null;
  join: (roomId: string, password?: string) => void;
  quickMatch: (payload: { language: "en" | "ur"; allowBots: boolean }) => void;
  create: (payload: CreateCarRoomPayload) => void;
  addBots: (count: number, targetWpm: number, difficulty: string) => void;
  startRace: () => void;
  playAgain: () => void;
  leave: () => void;
  reportProgress: (live: {
    correctChars: number;
    typedChars: number;
    errors: number;
    position: number;
  }) => void;
  clearError: () => void;
}

/** Server payloads use the typing-race shape; map it onto the car's. */
function toCarPlayer(p: Room["players"][number], selfId: string | null): CarPlayer {
  return {
    id: p.id,
    nickname: p.nickname,
    skin: p.skin ?? "classic-red",
    isBot: Boolean(p.isBot),
    isSelf: p.id === selfId,
    connected: p.connected,
    wpm: p.progress.wpm,
    // Older rooms, and the bots the server simulates, have no raw figure; the
    // adjusted WPM is the honest fallback rather than zero.
    rawWpm: p.progress.rawWpm ?? p.progress.wpm,
    accuracy: p.progress.accuracy,
    // The server sends 0–100; the lanes expect 0–1.
    progress: Math.max(0, Math.min(1, p.progress.progress)),
    errors: p.progress.errors,
    finished: p.progress.finished,
  };
}

export function useCarRaceRoom(nickname: string): UseCarRaceRoomResult {
  const [online, setOnline] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [race, setRace] = useState<UseCarRaceRoomResult["race"]>(null);
  const [players, setPlayers] = useState<CarPlayer[]>([]);
  const [results, setResults] = useState<CarStanding[] | null>(null);
  const [invitePath, setInvitePath] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const socket = useMemo(() => getRaceSocket(), []);

  /* ── Connection ───────────────────────────────────────────── */

  useEffect(() => {
    const unsubStatus = socket.onStatus((status) => {
      setOnline(status === "connected");
    });
    socket.connect();

    return () => {
      unsubStatus();
    };
  }, [socket]);

  /* ── Server events ────────────────────────────────────────── */

  useEffect(() => {
    const offs = [
      socket.on("carRace:roomCreated", (payload) => {
        setRoom(payload.room);
        setSelfId(payload.self.playerId);
        setInvitePath(payload.invitePath);
        setHasPassword(payload.hasPassword);
        setResults(null);
        setError(null);
      }),

      socket.on("carRace:roomJoined", (payload) => {
        setRoom(payload.room);
        setSelfId(payload.self.playerId);
        setInvitePath(payload.invitePath);
        setResults(null);
        setError(null);
      }),

      // The room payload arrives on both the typing and the car channel; the
      // car events are what identify which room this client is in.
      socket.on("roomUpdate", (payload) => {
        setRoom((prev) =>
          prev && prev.id === payload.room.id ? payload.room : prev,
        );

        /*
         * The room's state is the authority once the race is over.
         *
         * When the clock runs out the server sends the standings and then the
         * finished room — but not a second race state, so a client that only
         * watched `raceState` would keep believing it was racing for ever.
         */
        if (payload.room.state === "finished") {
          setRace((prev) => (prev ? { ...prev, state: "finished" } : prev));
        }
      }),

      socket.on("raceState", (payload) => {
        setRace({
          state: payload.state as CarRoomState,
          text: payload.text,
          startAt: payload.startAt,
          endAt: payload.endAt,
          durationSeconds: payload.durationSeconds,
          language: payload.language as "en" | "ur",
          /*
           * The host's mistake rule, broadcast with the race so every racer
           * faces the same one. A room created before this field existed falls
           * back to the default — the rule the solo path has always used.
           */
          stopOnError: normaliseStopOnError(payload.stopOnError),
        });
        /*
         * A new race clears the last one's standings — but the state that
         * *ends* a race must not, because it arrives after them.
         */
        if (payload.state !== "finished") setResults(null);
      }),

      socket.on("progress", (payload) => {
        setPlayers((prev) => {
          if (prev.length === 0) return prev;
          let changed = false;
          const next = prev.map((p) => {
            const update = payload.players.find((u) => u.id === p.id);
            if (!update) return p;
            if (
              p.progress === update.progress &&
              p.wpm === update.wpm &&
              p.errors === update.errors &&
              p.finished === update.finished &&
              p.connected === update.connected
            ) {
              return p; // this lane did not move
            }
            changed = true;
            return {
              ...p,
              progress: update.progress,
              wpm: update.wpm,
              accuracy: update.accuracy,
              errors: update.errors,
              finished: update.finished,
              connected: update.connected,
            };
          });
          return changed ? next : prev;
        });
      }),

      socket.on("raceResults", (payload) => {
        // Only claim the results when they belong to this room.
        setRoom((prev) => {
          if (prev && payload.roomId !== prev.id) return prev;
          setResults(
            payload.standings.map((s) => ({
              id: s.playerId,
              nickname: s.nickname,
              skin: s.skin ?? "classic-red",
              isBot: Boolean(s.isBot),
              isSelf: s.playerId === selfId,
              connected: s.connected,
              wpm: s.wpm,
              rawWpm: s.rawWpm ?? s.wpm,
              accuracy: s.accuracy,
              progress: s.progress / 100,
              errors: s.errors,
              finished: s.finished,
              rank: s.rank,
              finishTimeMs: s.finishTimeMs,
            })),
          );
          return prev;
        });
      }),

      socket.on("error", (payload) => {
        setError(payload);
      }),

      socket.on("left", () => {
        setRoom(null);
        setSelfId(null);
        setRace(null);
        setPlayers([]);
        setResults(null);
      }),
    ];

    return () => {
      for (const off of offs) off();
    };
    // `selfId` is read inside raceResults; re-subscribing on change is cheap and
    // keeps the closure correct.
  }, [socket, selfId]);

  /* ── Room → player list ───────────────────────────────────── */

  useEffect(() => {
    if (!room || !selfId) return;
    setPlayers(room.players.map((p) => toCarPlayer(p, selfId)));
  }, [room, selfId]);

  /* ── Clock ────────────────────────────────────────────────── */

  useEffect(() => {
    if (!race) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [race]);

  const countdownSec = useMemo(() => {
    if (!race || race.state !== "countdown") return 0;
    /*
     * The clock is read here rather than taken from `now`.
     *
     * `now` is a state that a timer ticks, and a browser throttles the timers
     * of a tab nobody is looking at — so a backgrounded client would show a
     * countdown that is several seconds out of date. Reading the clock at the
     * moment the value is computed keeps the figure honest however slowly the
     * tick arrives.
     */
    return Math.max(0, Math.ceil((race.startAt - Date.now()) / 1000));
  }, [race, now]);

  const elapsedMs = useMemo(() => {
    if (!race || race.state !== "running") return 0;
    return Math.max(0, now - race.startAt);
  }, [race, now]);

  const isHost = Boolean(room && selfId && room.hostId === selfId);

  /* ── Outgoing ─────────────────────────────────────────────── */

  const join = useCallback(
    (roomId: string, password?: string) => {
      setError(null);
      socket.send("carRace:join", { roomId, password, nickname });
    },
    [socket, nickname],
  );

  const quickMatch = useCallback(
    (payload: { language: "en" | "ur"; allowBots: boolean }) => {
      setError(null);
      socket.send("carRace:quickMatch", { ...payload, nickname });
    },
    [socket, nickname],
  );

  const create = useCallback(
    (payload: CreateCarRoomPayload) => {
      setError(null);
      socket.send("carRace:createRoom", { ...payload, nickname });
    },
    [socket, nickname],
  );

  const addBots = useCallback(
    (count: number, targetWpm: number, difficulty: string) => {
      socket.send("carRace:addBots", { count, targetWpm, difficulty });
    },
    [socket],
  );

  const startRace = useCallback(() => socket.send("carRace:startRace"), [socket]);
  const playAgain = useCallback(() => socket.send("carRace:playAgain"), [socket]);

  const leave = useCallback(() => {
    socket.send("leaveRoom");
    setRoom(null);
    setSelfId(null);
    setRace(null);
    setPlayers([]);
    setResults(null);
  }, [socket]);

  /**
   * Throttled progress report.
   *
   * The ref holds the latest figures and the interval sends whatever is current,
   * so a burst of keystrokes costs one message per 100ms rather than one per
   * character.
   */
  const latestRef = useRef({
    correctChars: 0,
    typedChars: 0,
    errors: 0,
    position: 0,
    finished: false,
  });

  const reportProgress = useCallback(
    (live: { correctChars: number; typedChars: number; errors: number; position: number }) => {
      latestRef.current = { ...latestRef.current, ...live };
    },
    [],
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      const live = latestRef.current;
      if (live.typedChars === 0) return; // nothing typed yet
      socket.send("carRace:progress", {
        typedChars: live.typedChars,
        correctChars: live.correctChars,
        position: live.position,
        errors: live.errors,
        backspaces: 0,
        finished: false,
      });
    }, CAR_PROGRESS_BATCH_MS);

    return () => window.clearInterval(id);
  }, [socket]);

  const clearError = useCallback(() => setError(null), []);

  return {
    online,
    room,
    race,
    players,
    selfId,
    isHost,
    countdownSec,
    elapsedMs,
    results,
    invitePath,
    hasPassword,
    error,
    join,
    quickMatch,
    create,
    addBots,
    startRace,
    playAgain,
    leave,
    reportProgress,
    clearError,
  };
}
