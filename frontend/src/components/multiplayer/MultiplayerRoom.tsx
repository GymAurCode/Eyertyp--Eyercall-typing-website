/**
 * Race view: `/multiplayer/room/:id`.
 *
 * One screen covering the pre-race room, the countdown, the race itself and the
 * results, so a player never loses their place mid-round. Follows the reference
 * layout: a race box on top (status row, lanes, controls), a divider, then the
 * shared multiline typing text.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Copy, Eye, Loader2, Play, Users } from "lucide-react";
import { Button, Input, Segmented } from "../ui";
import PlayerAvatar, { colorFor } from "./PlayerAvatar";
import RaceLanes from "./RaceLanes";
import RaceTextArea from "./RaceTextArea";
import MultiplayerResults from "./MultiplayerResults";
import { useRaceTyping, type CursorMark } from "./useRaceTyping";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useAuthStore } from "../../stores/authStore";
import { TitleBadge } from "../title-visuals";
import { getRaceSocket } from "../../lib/raceSocket";
import { getLayout, type KeyEventLike } from "../../layouts";
import { NICK_MAX } from "../../lib/raceNickname";
import { fontStack } from "../../lib/fonts";
import { accuracyFromCounts, roundTo, safeCount, wpmFromElapsed } from "../../engine/metrics";
import { TypingEngine } from "../../engine/typingEngine";
import type { RacePlayer } from "../../lib/raceSocket";

/** Must match the server's COUNTDOWN_MS so the bar reads as one clean fill. */
const COUNTDOWN_MS = 10_000;

export default function MultiplayerRoom() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const settings = useSettingsStore((s) => s.settings);
  const authUser = useAuthStore((s) => s.user);

  const status = useMultiplayerStore((s) => s.status);
  const view = useMultiplayerStore((s) => s.view);
  const room = useMultiplayerStore((s) => s.room);
  const race = useMultiplayerStore((s) => s.race);
  const text = useMultiplayerStore((s) => s.text);
  const selfId = useMultiplayerStore((s) => s.selfId);
  const isHost = useMultiplayerStore((s) => s.isHost);
  const nickname = useMultiplayerStore((s) => s.nickname);
  const isGuest = useMultiplayerStore((s) => s.isGuest);
  const showCursors = useMultiplayerStore((s) => s.showCursors);
  const viewMode = useMultiplayerStore((s) => s.viewMode);
  const setShowCursors = useMultiplayerStore((s) => s.setShowCursors);
  const setViewMode = useMultiplayerStore((s) => s.setViewMode);
  const startRace = useMultiplayerStore((s) => s.startRace);
  const leaveRoom = useMultiplayerStore((s) => s.leaveRoom);
  const setNickname = useMultiplayerStore((s) => s.setNickname);
  const joinRoomFromPath = useMultiplayerStore((s) => s.joinRoomFromPath);
  const error = useMultiplayerStore((s) => s.error);

  /* ── Clock, derived from the server's timestamps ─────────── */

  const [now, setNow] = useState(() => Date.now());
  // Used only by the first-visit invite gate below, before a stored nickname
  // exists. Once the store has one, the gate disappears for good.
  const [draftNick, setDraftNick] = useState(nickname);

  useEffect(() => {
    if (view === "results") return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [view]);

  /*
   * Everything about the race clock is computed from the server's own
   * timestamps, not from a local timer that started when we clicked. A client
   * whose tab was backgrounded, or whose clock is a second off, still shows the
   * same numbers as everyone else.
   */
  const phase = race?.state ?? room?.state ?? "waiting";

  const countdownMs = useMemo(() => {
    if (phase !== "countdown" || !race) return 0;
    return Math.max(0, race.startAt - now);
  }, [phase, race, now]);

  const remainingMs = useMemo(() => {
    if (phase !== "running" || !race) return 0;
    return Math.max(0, race.endAt - now);
  }, [phase, race, now]);

  const countdownSec = Math.ceil(countdownMs / 1000);
  const remainingSec = Math.ceil(remainingMs / 1000);

  // Typing opens only once the server's start time has passed.
  const locked = phase === "countdown" || phase === "waiting" || phase === "finished";

  /* ── Local typing ────────────────────────────────────────── */

  /*
   * Created before the lane merge below, because the local player's own figures
   * come from this engine rather than from the server's echo.
   */
  const typing = useRaceTyping({
    text,
    locked,
    lockWords: race?.lockWords ?? true,
    onFinish: () => {
      /* The server closes the race and sends the results; nothing to do here. */
    },
  });

  const {
    engine,
    handleChar,
    handleBackspace,
    handleDeleteWord,
    setPlayerPositions,
  } = typing;

  /* ── Progress and lanes ──────────────────────────────────── */

  /*
   * Figures for each lane.
   *
   * Identity (nickname, avatar, host) comes from the room record; the live
   * numbers come from the server's batched updates, kept in component state
   * rather than the global store so a 100ms batch does not re-render every
   * subscriber of the store.
   */
  const [liveById, setLiveById] = useState<Map<string, LivePlayer>>(new Map());

  // A new race resets every lane.
  useEffect(() => {
    if (!race) return;
    setLiveById(
      new Map(
        race.players.map((p) => [
          p.id,
          {
            progress: p.progress.progress,
            position: p.progress.position,
            wpm: p.progress.wpm,
            accuracy: p.progress.accuracy,
            errors: p.progress.errors,
            finished: p.progress.finished,
            connected: p.connected,
          },
        ]),
      ),
    );
  }, [race]);

  // Also tracks presence: a player who drops is greyed out.
  useEffect(() => {
    if (!room) return;
    setLiveById((prev) => {
      const next = new Map(prev);
      let changed = false;
      for (const p of room.players) {
        const existing = next.get(p.id);
        if (existing && existing.connected === p.connected) continue;
        next.set(p.id, {
          progress: existing?.progress ?? 0,
          position: existing?.position ?? 0,
          wpm: existing?.wpm ?? 0,
          accuracy: existing?.accuracy ?? 100,
          errors: existing?.errors ?? 0,
          finished: existing?.finished ?? false,
          connected: p.connected,
        });
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [room]);

  // Server progress batches.
  useProgressFanIn((update) => {
    setLiveById((prev) => {
      const existing = prev.get(update.id);
      if (
        existing &&
        existing.progress === update.progress &&
        existing.wpm === update.wpm &&
        existing.finished === update.finished &&
        existing.connected === update.connected &&
        existing.errors === update.errors
      ) {
        return prev; // nothing moved for this lane
      }

      const next = new Map(prev);
      next.set(update.id, {
        progress: update.progress,
        position: existing?.position ?? 0,
        wpm: update.wpm,
        accuracy: update.accuracy,
        errors: update.errors,
        finished: update.finished,
        connected: update.connected,
      });
      return next;
    });
  });

  /** The local player's own figures, read off the engine rather than the server. */
  const local = useRaceProgress(engine, text.length);

  const players = useMemo<RacePlayer[]>(() => {
    if (!room) return [];
    return room.players.map((p) => {
      if (p.id === selfId && local) {
        // The engine is authoritative for our own row: no network latency.
        return {
          ...p,
          progress: {
            ...p.progress,
            progress: local.progress,
            wpm: local.wpm,
            accuracy: local.accuracy,
            errors: local.errors,
          },
        };
      }

      const live = liveById.get(p.id);
      if (!live) return p;
      return {
        ...p,
        connected: live.connected,
        progress: {
          ...p.progress,
          progress: live.progress,
          wpm: live.wpm,
          accuracy: live.accuracy,
          errors: live.errors,
          finished: live.finished,
        },
      };
    });
  }, [room, liveById, selfId, local]);

  const ranks = useMemo(() => {
    const map = new Map<string, number>();
    if (phase !== "running" && phase !== "countdown") return map;
    const sorted = [...players].sort(
      (a, b) => b.progress.progress - a.progress.progress,
    );
    sorted.forEach((p, i) => map.set(p.id, i + 1));
    return map;
  }, [players, phase]);

  // Publish the other players' caret positions for the text overlay. Declared
  // after `players` because it depends on the merged list.
  useEffect(() => {
    if (!showCursors) {
      // Clear rather than leave stale carets on screen.
      setPlayerPositions([]);
      return;
    }
    setPlayerPositions(players.filter((p) => p.id !== selfId));
  }, [showCursors, players, selfId, setPlayerPositions]);

  /* ── Layout resolution ───────────────────────────────────── */

  const isRtl = (race?.language ?? room?.language ?? "en") === "ur";

  /**
   * Urdu needs a key map: the OS keyboard reports Latin keys, so the engine must
   * be fed Urdu characters. Falls back to the raw key when the layout has no
   * mapping, which is the correct English behaviour.
   */
  const resolveKey = useMemo(() => {
    if (!isRtl) return undefined;
    // The same layout registry the settings page and on-screen keyboard use, so
    // an Urdu race types identically to an Urdu drill.
    const layout = getLayout(settings.keyboard_layout, { urduDigits: true });
    return (event: KeyEventLike): string | null => {
      const resolved = layout.resolve(event);
      return resolved.char || null;
    };
  }, [isRtl, settings.keyboard_layout]);

  const typingFont = isRtl
    ? `var(--font-urdu), ${fontStack(settings.font_family)}`
    : fontStack(settings.font_family);

  /* ── Navigation ──────────────────────────────────────────── */

  const goBack = useCallback(() => {
    leaveRoom();
    navigate("/multiplayer");
  }, [leaveRoom, navigate]);

  // Deep link: /multiplayer/room/ABC123 joins that room.
  useEffect(() => {
    if (!roomId || !nickname.trim()) return;
    if (room?.id === roomId) return;
    joinRoomFromPath(roomId.toUpperCase());
  }, [roomId, room?.id, nickname, joinRoomFromPath]);

  // Enter or Escape leaves the results for another race.
  useEffect(() => {
    if (view !== "results") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key !== "Enter" && e.key !== "Escape") return;

      e.preventDefault();
      if (isHost) useMultiplayerStore.getState().playAgain();
      else useMultiplayerStore.getState().backToLobby();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, isHost]);

  /* ── Share ───────────────────────────────────────────────── */

  const [copied, setCopied] = useState(false);
  const copyInvite = useCallback(async () => {
    const url = `${window.location.origin}/multiplayer/room/${room?.id ?? ""}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked */
    }
  }, [room?.id]);

  /* ── Derived display ─────────────────────────────────────── */

  const connectedCount = players.filter((p) => p.connected).length;

  const statusLabel = (() => {
    if (phase === "waiting") return "Waiting for players";
    if (phase === "countdown") return "Get ready";
    if (phase === "running") return "Go!";
    return "Finished";
  })();

  // The bar fills across the countdown, then drains across the race.
  const barRatio = useMemo(() => {
    if (phase === "countdown" && race) {
      // Fills to full over the 10s countdown.
      return Math.max(0, Math.min(1, 1 - countdownMs / COUNTDOWN_MS));
    }
    if (phase === "running" && race) {
      const total = Math.max(1, race.endAt - race.startAt);
      return Math.max(0, Math.min(1, (now - race.startAt) / total));
    }
    return 0;
  }, [phase, race, now, countdownMs]);

  const clockLabel = (() => {
    if (phase === "countdown") return `Starts in ${countdownSec}`;
    if (phase === "running") return `${remainingSec}s`;
    if (phase === "finished") return "Done";
    return "Waiting";
  })();

  const clockPhase = (() => {
    if (phase === "countdown") return "countdown" as const;
    if (phase === "running") return remainingSec <= 10 ? ("low" as const) : ("running" as const);
    if (phase === "finished") return "finished" as const;
    return "waiting" as const;
  })();

  // "Auto" hides the lanes on a narrow viewport so the text keeps its two lines.
  const showLanes = viewMode === "lanes" || (viewMode === "auto" && !isNarrow());

  if (status === "disconnected" && !room) {
    return (
      <div className="mp-page">
        <div className="mp-error" role="alert">
          Not connected to the race server. Start it with{" "}
          <code>npm run server</code> in <code>/server</code>.
        </div>
        <Button variant="secondary" onClick={() => navigate("/multiplayer")}>
          Back to lobby
        </Button>
      </div>
    );
  }

  if (error && !room) {
    return (
      <div className="mp-page">
        <div className="mp-error" role="alert">
          {error.message}
        </div>
        <Button variant="secondary" onClick={() => navigate("/multiplayer")}>
          Back to lobby
        </Button>
      </div>
    );
  }

  /*
   * A first-time visitor can arrive straight from an invite link, with no
   * nickname in local storage. Without this gate the room never joins: the
   * invite effect deliberately waits for a nickname, but the room screen had no
   * way to collect one.
   */
  if (!room && nickname.trim().length === 0) {
    return (
      <div className="mp-page">
        <form
          className="mp-empty"
          aria-label={`Join room ${roomId ?? ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            const next = draftNick.trim();
            if (next) setNickname(next);
          }}
        >
          <Users size={22} aria-hidden="true" />
          <h1 className="mp-empty-title">Join room {roomId}</h1>
          <p className="mp-empty-body">
            Pick a nickname so the other racers know who you are.
          </p>
          <div style={{ width: "min(320px, 100%)", textAlign: "left" }}>
            <Input
              label="Your nickname"
              value={draftNick}
              onChange={(e) => setDraftNick(e.target.value.slice(0, NICK_MAX))}
              maxLength={NICK_MAX}
              autoComplete="off"
              autoFocus
            />
          </div>
          <Button type="submit" variant="primary" disabled={!draftNick.trim()}>
            Join room
          </Button>
        </form>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="mp-page">
        <div className="mp-empty">
          <Loader2 size={20} className="animate-spin" />
          <p className="mp-empty-title">
            {roomId ? `Joining room ${roomId}…` : "Loading room…"}
          </p>
        </div>
      </div>
    );
  }

  /* ── Results take over the whole page ────────────────────── */

  if (view === "results") {
    return <MultiplayerResults />;
  }

  return (
    <div className="mp-page">
      <div className="mp-race">
        {/* ── The race box ── */}
        <section className="mp-race-box" aria-label="Race">
          <div className="mp-race-head">
            <h1 className="mp-race-title">
              {room.name}
              <span style={{ color: "var(--text-subtle)", fontWeight: 400 }}>
                {" · "}
                {room.language === "ur" ? "اردو" : "English"}
              </span>
            </h1>

            <div className="mp-race-head-pills">
              <span className="mp-pill">{room.wordCount} words</span>
              <span className="mp-pill">up to {room.maxPlayers} players</span>
              {room.privacy !== "public" && (
                <span className="mp-pill" data-tone="accent">
                  {room.privacy === "id" ? "Room ID" : "Link only"}
                </span>
              )}
            </div>

            <button type="button" className="mp-race-back" onClick={goBack}>
              <ArrowLeft size={12} aria-hidden="true" style={{ verticalAlign: "-2px" }} />{" "}
              Back to lobby
            </button>
          </div>

          <div className="mp-status">
            <div className="mp-status-left">
              <span className="mp-status-label">{statusLabel}</span>
              <span className="mp-status-count">
                {connectedCount} / {room.maxPlayers} players
              </span>
            </div>

            <div className="mp-status-right">
              {/* aria-live so the countdown is announced, not just shown. */}
              <span
                className="mp-clock"
                data-phase={clockPhase}
                role="timer"
                aria-live="polite"
                aria-atomic="true"
              >
                {clockLabel}
              </span>

              {isHost && phase === "waiting" && (
                <Button size="sm" variant="primary" onClick={startRace}>
                  <Play size={13} />
                  Start now
                </Button>
              )}
            </div>
          </div>

          <div className="mp-progress-track">
            <div
              className="mp-progress-fill"
              style={{
                transform: `scaleX(${barRatio})`,
                transition: reduced ? "none" : "transform 120ms linear",
              }}
            />
          </div>

          <AnimatePresence initial={false}>
            {showLanes && (
              <motion.div
                key="lanes"
                initial={reduced ? false : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }}
                style={{ overflow: "hidden" }}
              >
                <RaceLanes
                  players={players}
                  selfId={selfId}
                  totalChars={text.length}
                  ranks={ranks}
                  isGuest={isGuest}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mp-controls">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowCursors(!showCursors)}
              aria-pressed={showCursors}
            >
              <Eye size={13} />
              Cursors
            </Button>

            <div style={{ width: 170 }}>
              <Segmented
                ariaLabel="View mode"
                size="sm"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "lanes", label: "Lanes" },
                  { value: "text", label: "Text" },
                ]}
              />
            </div>

            <div className="mp-controls-spacer" />

            <button
              type="button"
              className="mp-icon-btn"
              onClick={copyInvite}
              aria-label="Copy invite link"
              title="Copy invite link"
            >
              <Copy size={13} />
            </button>

            {copied && <span className="mp-copy-note">Copied</span>}

            {authUser && (
              <span className="mp-pill" data-tone="accent">
                <span className="mp-pill__name">{authUser.username}</span>
                {authUser.title && <TitleBadge title={authUser.title} size="xs" />}
              </span>
            )}
            {!authUser && <span className="mp-guest">Guest</span>}

            <span className="mp-room-code" title="Room ID">
              {room.id}
            </span>
          </div>
        </section>

        <hr className="mp-divider" />

        {/* ── The shared text ── */}
        {/*
          The text area is the one component that cannot render without an
          engine. Before the server's text arrives there is nothing to type, so
          the area is simply absent rather than mounted with a placeholder engine
          that would flash empty text at the player.
        */}
        {engine && (
        <RaceTextArea
          engine={engine}
          locked={locked}
          onChar={handleChar}
          onBackspace={handleBackspace}
          onDeleteWord={handleDeleteWord}
          language={room.language}
          resolveKey={resolveKey}
          cursors={showCursors ? cursorsFrom(players, selfId, colorFor) : []}
          fontSize={settings.font_size}
          lineHeight={settings.line_height}
          fontFamily={typingFont}
          layout="wrap"
        />
        )}

        {/* Pre-race invite panel, so the host has something to share. */}
        {phase === "waiting" && (
          <section className="mp-card">
            <div className="mp-card-head">
              <div>
                <h2 className="mp-card-title">
                  <Users size={14} style={{ verticalAlign: "-2px" }} /> Share this room
                </h2>
                <p className="mp-card-desc">
                  {room.players.length} of {room.maxPlayers} players here. The race
                  starts when it fills, or when you press Start now.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={copyInvite}>
                <Copy size={13} />
                {copied ? "Copied" : "Copy invite link"}
              </Button>
            </div>

            <div className="mp-rooms">
              {players.map((p) => (
                <div key={p.id} className="mp-room-row">
                  <div className="mp-room-name">
                    <PlayerAvatar nickname={p.nickname} avatarUrl={p.avatarUrl} size="sm" />
                    <span>{p.nickname}</span>
                    {p.id === selfId && (
                      <span style={{ color: "var(--accent)" }}>You</span>
                    )}
                    {p.isHost && (
                      <span className="mp-pill" data-tone="warning">
                        host
                      </span>
                    )}
                    {!p.connected && (
                      <span style={{ color: "var(--text-subtle)" }}>disconnected</span>
                    )}
                  </div>
                  <span />
                  <span className="mp-room-count">
                    {isGuest && p.id === selfId ? "guest" : "player"}
                  </span>
                  <span />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/* ── Helpers ─────────────────────────────────────────────────── */

/** The figures a lane needs, kept small so the comparator stays cheap. */
interface LivePlayer {
  progress: number;
  position: number;
  wpm: number;
  accuracy: number;
  errors: number;
  finished: boolean;
  connected: boolean;
}

/**
 * Local player's live figures, read straight off the engine.
 *
 * Throttled to 10Hz to match the network: repainting the "you" lane faster than
 * the server can report it would only show a number no one else agrees with.
 */
function useRaceProgress(
  engine: TypingEngine | null,
  totalChars: number,
): LivePlayer | null {
  const [value, setValue] = useState<LivePlayer | null>(null);

  useEffect(() => {
    if (!engine) {
      setValue(null);
      return;
    }

    const read = () => {
      const snap = engine.snapshot();
      const typed = snap.correct + snap.incorrect + snap.extra;
      setValue((prev) => {
        const next: LivePlayer = {
          progress: totalChars > 0 ? Math.min(1, snap.pos / totalChars) : 0,
          position: snap.pos,
          wpm: roundTo(wpmFromElapsed(snap.correct, snap.elapsedMs)),
          accuracy: roundTo(accuracyFromCounts(snap.correct, typed)),
          errors: safeCount(snap.errors),
          finished: snap.finished,
          connected: true,
        };
        if (
          prev &&
          prev.progress === next.progress &&
          prev.wpm === next.wpm &&
          prev.errors === next.errors &&
          prev.finished === next.finished
        ) {
          return prev;
        }
        return next;
      });
    };

    read();
    const id = window.setInterval(read, 100);
    return () => window.clearInterval(id);
  }, [engine, totalChars]);

  return value;
}

function cursorsFrom(
  players: RacePlayer[],
  selfId: string | null,
  colorFor: (id: string) => string,
): CursorMark[] {
  return players
    .filter((p) => p.id !== selfId && p.connected)
    .map((p) => ({
      playerId: p.id,
      position: p.progress.position,
      color: colorFor(p.id),
    }));
}

/** Viewport width check for the "auto" view mode. */
function isNarrow(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 720;
}

/**
 * Subscribes to the socket's progress batches.
 *
 * Kept as a tiny hook rather than putting raw socket payloads in the store: the
 * lanes only need the figures, and routing every 100ms batch through global
 * state would re-render every subscriber.
 */
function useProgressFanIn(
  onUpdate: (update: {
    id: string;
    nickname: string;
    progress: number;
    wpm: number;
    accuracy: number;
    errors: number;
    finished: boolean;
    connected: boolean;
  }) => void,
): void {
  const handlerRef = useRef(onUpdate);
  handlerRef.current = onUpdate;

  useEffect(() => {
    const unsub = getRaceSocket().on("progress", (payload) => {
      for (const p of payload.players) handlerRef.current(p);
    });
    return unsub;
  }, []);
}
