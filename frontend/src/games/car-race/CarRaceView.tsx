/**
 * The race screen.
 *
 * ## The shape of it
 *
 * Three bands, top to bottom, and nothing else on the page:
 *
 *   1. a slim HUD — the live figures, the clock, and the controls;
 *   2. the track, with every car on it;
 *   3. the typing panel, which is the biggest thing on the screen because it is
 *      the thing the player is actually doing.
 *
 * The old screen had six bands, four of them chrome, and the typing panel at
 * the bottom below a fold. The figures that matter during a race — the speed,
 * the accuracy, the position — are now in one row at the top where the eye
 * lands first, and the words are big.
 *
 * ## One source of truth
 *
 * Everything below is a renderer. The speed comes from the typing engine, the
 * cars come from each racer's `progress` (the fraction of the passage they have
 * typed *correctly*), and the clock comes from the race. Nothing here decides
 * anything, so nothing here can disagree with the score.
 *
 * ## The sound
 *
 * The view owns the soundscape, because it is the only thing that knows when
 * the race opens, when it ends and how fast the player is going. The engine
 * follows the player's speed, the stadium runs underneath it, and everything
 * stops when the race is over.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pause, Play, Volume2, VolumeX } from "lucide-react";
import WordsViewport from "../../components/test/WordsViewport";
import { Button } from "../../components/ui";
import RaceTrack from "./RaceTrack";
import { useCarTyping } from "./useCarTyping";
import { useSettingsStore } from "../../stores/settingsStore";
import { useCarRaceStore } from "./carRaceStore";
import { carRaceSound } from "./carRaceSound";
import { getLayout, type KeyEventLike } from "../../layouts";
import {
  CAR_PROGRESS_BATCH_MS,
  CAR_RESULTS_DELAY_MS,
  CAR_TEXT_MIN_FONT_SIZE,
  CAR_TEXT_VISIBLE_LINES,
} from "./raceConfig";
import { useRaceCountdown, type CountdownSource } from "./useRaceCountdown";
import type { CarPlayer, CarStopOnError } from "./types";

export interface CarRaceViewProps {
  text: string;
  players: CarPlayer[];
  selfId: string;
  language: "en" | "ur";
  durationSeconds: number;
  /** "waiting" | "countdown" | "running" | "finished". */
  state: "waiting" | "countdown" | "running" | "finished";
  /** Seconds left before the race opens. Only read by the server countdown. */
  countdownSec: number;
  /**
   * Who owns the countdown.
   *
   * `local` is a solo race, where the browser counts down and says when the
   * race opens. `server` is a room, where the race server owns the clock.
   */
  countdownSource?: CountdownSource;
  /** Called once, when the countdown reaches GO. */
  onCountdownGo?: () => void;
  /** Race-relative elapsed ms. */
  elapsedMs: number;
  /** Host-only: start before the room fills. */
  isHost?: boolean;
  onStart?: () => void;
  onBack: () => void;
  onFinished: () => void;
  /** Reports the local player's keystrokes. Absent in the room path, which
   *  sends them over the socket instead. */
  onProgress?: (live: {
    correctChars: number;
    typedChars: number;
    errors: number;
    position: number;
  }) => void;
  title: string;
  modeLabel: string;
  maxPlayers: number;
  /** The host's mistake rule (letter/word/off). Defaults to "letter". */
  stopOnError?: CarStopOnError;
  /** True while the race is paused. */
  paused?: boolean;
  /** Toggles the pause. Absent when the mode cannot pause. */
  onPause?: () => void;
  /**
   * Why the pause is unavailable.
   *
   * A multiplayer race is paused by the server, or not at all — there is no
   * pause event on the wire — so the control is shown disabled and says why,
   * rather than being missing and leaving the player wondering.
   */
  pauseUnavailable?: string;
  /** Pre-rendered results, shown instead of the race once the race is over. */
  children?: React.ReactNode;
}

export default function CarRaceView({
  text,
  players,
  selfId,
  language,
  durationSeconds,
  state,
  countdownSec,
  countdownSource = "local",
  onCountdownGo,
  elapsedMs,
  isHost,
  onStart,
  onBack,
  onFinished,
  onProgress,
  title,
  modeLabel,
  maxPlayers,
  stopOnError = "letter",
  paused = false,
  onPause,
  pauseUnavailable,
  children,
}: CarRaceViewProps) {
  const settings = useSettingsStore((s) => s.settings);
  const soundEnabled = useCarRaceStore((s) => s.soundEnabled);
  const setSoundEnabled = useCarRaceStore((s) => s.setSoundEnabled);

  const isRtl = language === "ur";
  const totalChars = text.length;

  /* ── Typing ───────────────────────────────────────────────── */

  // No input until the countdown reaches zero, and none while paused.
  const locked =
    state === "waiting" || state === "countdown" || state === "finished" || paused;

  const typing = useCarTyping({
    text,
    locked,
    stopOnError,
    onProgress: onProgress ?? noop,
    onFinish: onFinished,
  });

  /* ── The countdown ────────────────────────────────────────── */

  const countdown = useRaceCountdown({
    source: countdownSource,
    serverSec: countdownSec,
    onGo: onCountdownGo,
  });

  /* ── The local player's figures ────────────────────────────── */

  /*
   * The local player's figures are read from the engine on a timer rather than
   * pushed into state per keystroke: the engine mutates on every keypress, and
   * routing that through React would re-render the whole track per character.
   *
   * The tick counter is the state that changes, which is what re-runs the memo
   * below.
   */
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!typing.engine) return;
    const id = window.setInterval(() => {
      setTick((n) => n + 1);
    }, CAR_PROGRESS_BATCH_MS);
    return () => window.clearInterval(id);
  }, [typing.engine]);

  const self = useMemo(
    () => players.find((p) => p.id === selfId) ?? null,
    [players, selfId],
  );

  const local = useMemo(() => {
    // `tick` is a dependency on purpose: it is the signal that the engine has
    // advanced since the last render.
    void tick;

    const snapshot = typing.liveStats();

    return {
      wpm: Math.round(snapshot.wpm) || (self?.wpm ?? 0),
      accuracy: Math.round(snapshot.accuracy),
      progress: self ? self.progress : 0,
      errors: snapshot.errors,
    };
    /* `self` is read through the memo on purpose: the server's copy of the local
       player is the fallback when the engine has nothing yet. */
  }, [self, typing, tick]);

  /* ── Position ──────────────────────────────────────────────── */

  const position = useMemo(() => {
    const sorted = [...players].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (b.progress !== a.progress) return b.progress - a.progress;
      return b.wpm - a.wpm;
    });
    const index = sorted.findIndex((p) => p.id === selfId);
    return index < 0 ? null : { place: index + 1, of: players.length };
  }, [players, selfId]);

  /* ── The clock ─────────────────────────────────────────────── */

  const remainingSec = Math.max(0, Math.ceil((durationSeconds * 1000 - elapsedMs) / 1000));
  const clockLabel =
    state === "countdown"
      ? (countdown.label ?? `${countdownSec}`)
      : state === "running"
        ? formatClock(remainingSec)
        : state === "finished"
          ? "Done"
          : "—";

  /* ── The soundscape ────────────────────────────────────────── */

  /*
   * The countdown beeps.
   *
   * The label is the state, so the sound follows the number on the screen
   * exactly — there is no second clock to drift.
   */
  const lastCueRef = useRef<string | null>(null);
  useEffect(() => {
    const label = countdown.label;
    if (!label || label === lastCueRef.current) return;
    lastCueRef.current = label;

    if (label === "GO") carRaceSound.play("go");
    else if (label === "3") carRaceSound.play("countdown-3");
    else if (label === "2") carRaceSound.play("countdown-2");
    else if (label === "1") carRaceSound.play("countdown-1");
  }, [countdown.label]);

  /* The engine and the stadium run for as long as the race does. */
  const prevStateRef = useRef<typeof state | null>(null);
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;

    /*
     * The first run counts too: the screen opens *on* the countdown, so the
     * grid has to start revving there and then, not on a later change.
     */
    if (prev === state) return;

    if (state === "countdown") {
      /*
       * The grid.
       *
       * The cars are on the start line and the engines are running, so the
       * wait has a sound to it. It is one set of oscillators for the whole
       * grid, so it cannot stack.
       */
      carRaceSound.startRevving();
      return;
    }

    if (state === "running") {
      /* GO: the revving gives way to the racing engine. */
      carRaceSound.stopRevving();
      carRaceSound.startEngine();
      carRaceSound.startCrowd();
      return;
    }

    if (state === "finished") {
      carRaceSound.stopRevving();
      carRaceSound.stopEngine();
      /* The stadium goes quiet, and then the cheer. */
      carRaceSound.stopCrowd();
      carRaceSound.play("finish");
      carRaceSound.playCheer();

      /*
       * The winner is the first racer to the end of the passage. The race is
       * decided by the finish line, not by the speed figures.
       */
      const winner = [...players].sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (b.progress !== a.progress) return b.progress - a.progress;
        return b.wpm - a.wpm;
      })[0];
      carRaceSound.play(winner && winner.id === selfId ? "win" : "loss");
    }
  }, [state, players, selfId]);

  /*
   * The engine's pitch follows the car's speed.
   *
   * The speed comes from the track's own animation — the same figure the
   * car is moved by — so the sound and the movement are the same fact. The
   * typing speed in the HUD is a different number, and stays honest.
   */
  const handleSpeed = useCallback((pxPerSecond: number) => {
    carRaceSound.setEngineSpeed(pxPerSecond);
  }, []);

  /* A racer has crossed the line: the drift, and the noise of the crowd. */
  const handleFinishCrossed = useCallback((_racerId: string, _isSelf: boolean) => {
    carRaceSound.play("drift");
  }, []);

  /*
   * The results wait a moment.
   *
   * The finish is a moment of its own — the car crossing the line, the
   * fireworks, the crowd — and cutting straight to the standings throws it
   * away. The race stays on the screen for a beat and the results take it
   * over after that.
   */
  const [resultsReady, setResultsReady] = useState(false);
  useEffect(() => {
    if (state !== "finished") {
      setResultsReady(false);
      return;
    }
    const timer = window.setTimeout(
      () => setResultsReady(true),
      CAR_RESULTS_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [state]);

  /* A wrong character skids the tyres. */
  const wasSkiddingRef = useRef(false);
  useEffect(() => {
    const skidding = Boolean(typing.skidding);
    if (skidding && !wasSkiddingRef.current) carRaceSound.play("skid");
    wasSkiddingRef.current = skidding;
  }, [typing.skidding]);

  /*
   * A paused race is a quiet race.
   *
   * The engine and the stadium are stopped outright rather than left running
   * under a paused race, and started again on the resume. Both are no-ops if
   * they are already in that state, so this cannot stack a second copy.
   */
  useEffect(() => {
    if (state !== "running") return;
    if (paused) {
      carRaceSound.stopEngine();
      carRaceSound.stopCrowd();
      return;
    }
    carRaceSound.startEngine();
    carRaceSound.startCrowd();
  }, [paused, state]);

  /* Mute, remembered between races. */
  useEffect(() => {
    carRaceSound.setMuted(!soundEnabled);
  }, [soundEnabled]);

  /* Nothing plays after the race screen goes away. */
  useEffect(() => {
    return () => {
      carRaceSound.stopRace();
    };
  }, []);

  /* ── Urdu key mapping ──────────────────────────────────────── */

  const resolveKey = useMemo(() => {
    if (!isRtl) return undefined;
    const layout = getLayout(settings.keyboard_layout, { urduDigits: true });
    return (event: KeyEventLike): string | null =>
      layout.resolve(event).char || null;
  }, [isRtl, settings.keyboard_layout]);

  /* ── Results take over ──────────────────────────────────────── */

  if (state === "finished" && children && resultsReady) {
    return <>{children}</>;
  }

  const statusLabel =
    state === "waiting"
      ? "Waiting for racers"
      : state === "countdown"
        ? "Get ready"
        : paused
          ? "Paused"
          : "Racing";

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    carRaceSound.setMuted(!next);
    if (next) carRaceSound.play("click");
  };

  return (
    <div className="crk-race" data-paused={paused ? "true" : undefined}>
      {/* ── The HUD ───────────────────────────────────────────── */}
      <header className="crk-race-hud">
        <div className="crk-race-id">
          <button type="button" className="crk-race-back" onClick={onBack}>
            <ArrowLeft size={13} aria-hidden="true" />
            Exit
          </button>
          <div className="crk-race-titles">
            <h1 className="crk-race-title">{title}</h1>
            <p className="crk-race-mode">{modeLabel}</p>
          </div>
        </div>

        <div className="crk-race-stats">
          <Stat label="Speed" value={`${local.wpm}`} unit="wpm" emphasis />
          <Stat label="Accuracy" value={`${local.accuracy}`} unit="%" />
          <Stat
            label="Position"
            value={position ? `${position.place}` : "—"}
            unit={position ? `of ${position.of}` : undefined}
          />
          <Stat label="Errors" value={`${local.errors}`} />
        </div>

        <div className="crk-race-right">
          <span className="crk-race-status" role="status" aria-live="polite">
            {statusLabel}
          </span>

          <RaceProgressStrip
            players={players}
            selfId={selfId}
            progress={local.progress}
          />

          <span
            className="crk-race-clock"
            data-low={state === "running" && remainingSec <= 10 ? "true" : undefined}
            role="timer"
            aria-label="Time remaining"
          >
            {clockLabel}
          </span>

          <button
            type="button"
            className="crk-race-icon"
            onClick={toggleSound}
            aria-pressed={!soundEnabled}
            aria-label={soundEnabled ? "Mute sound" : "Turn sound on"}
            title={soundEnabled ? "Mute sound" : "Turn sound on"}
          >
            {soundEnabled ? (
              <Volume2 size={14} aria-hidden="true" />
            ) : (
              <VolumeX size={14} aria-hidden="true" />
            )}
          </button>

          {state === "running" && (onPause || pauseUnavailable) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onPause}
              disabled={!onPause}
              aria-pressed={paused}
              title={
                onPause
                  ? paused
                    ? "Resume the race"
                    : "Pause the race"
                  : pauseUnavailable
              }
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              {paused ? "Resume" : "Pause"}
            </Button>
          )}

          {isHost && state === "waiting" && onStart && (
            <Button size="sm" variant="primary" onClick={onStart}>
              Start now
            </Button>
          )}
        </div>
      </header>

      {/* ── The track ─────────────────────────────────────────── */}
      <div className="crk-track-zone">
        <RaceTrack
          players={players}
          selfId={selfId}
          isRtl={isRtl}
          totalChars={totalChars}
          onSpeed={handleSpeed}
          onFinishCrossed={handleFinishCrossed}
        />

        {/*
          The countdown, over the track.

          The number is keyed on its own value, so each one is a fresh element
          and replays the scale animation.
        */}
        {countdown.label && (
          <div className="crk-countdown" role="status" aria-live="assertive">
            <span className="crk-countdown-num" key={countdown.label}>
              {countdown.label === "GO" ? "GO!" : countdown.label}
            </span>
          </div>
        )}
      </div>

      {/* ── The typing panel ───────────────────────────────────── */}
      <section className="crk-race-type" aria-label="Race text">
        {/*
          The instruction, and only before the player has started typing.

          It is the one line of copy on the screen, and it disappears on the
          first keystroke: a hint that is still on screen a second into a
          two-second window is a line of copy in the way.
        */}
        {typing.engine && !paused && state === "running" && typing.engine.snapshot().pos === 0 && (
          <p className="crk-race-hint">Start typing to drive.</p>
        )}

        {typing.engine ? (
          <WordsViewport
            engine={typing.engine}
            active={!locked}
            onChar={typing.handleChar}
            onBackspace={typing.handleBackspace}
            onDeleteWord={typing.handleDeleteWord}
            fontSize={Math.max(settings.font_size, CAR_TEXT_MIN_FONT_SIZE)}
            fontFamily={settings.font_family}
            fontWeight={settings.font_weight}
            lineHeight={settings.line_height}
            caretStyle={settings.caret_style}
            smoothCaret={settings.smooth_caret}
            cursorBlink={settings.cursor_blink}
            cursorBlinkSpeed={settings.cursor_blink_speed}
            cursorColorMode={settings.cursor_color_mode}
            cursorColor={settings.cursor_color}
            blindMode={false}
            direction={isRtl ? "rtl" : "ltr"}
            resolveKey={resolveKey}
            visibleLines={CAR_TEXT_VISIBLE_LINES}
            ariaLabel="Race text. Type it to move your car."
          />
        ) : (
          <div className="crk-race-waiting">
            {state === "waiting"
              ? `Waiting for ${maxPlayers} racers…`
              : state === "countdown"
                ? "Get ready…"
                : "The race is over."}
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * The race's own progress strip.
 *
 * A bar from the start line to the finish, with a mark for every racer. It is
 * the one place that shows the whole field at once, which matters when a car
 * has gone off the side of the screen.
 */
function RaceProgressStrip({
  players,
  selfId,
  progress,
}: {
  players: CarPlayer[];
  selfId: string;
  progress: number;
}) {
  return (
    <div
      className="crk-strip"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-label="Race progress"
      title="Start line on the left, finish on the right"
    >
      {players.map((p) => (
        <span
          key={p.id}
          className="crk-strip-mark"
          data-self={p.id === selfId ? "true" : undefined}
          data-bot={p.isBot ? "true" : undefined}
          style={{ left: `${Math.max(0, Math.min(100, p.progress * 100))}%` }}
        />
      ))}
      <span className="crk-strip-flag" />
    </div>
  );
}

/** One figure in the HUD. */
function Stat({
  label,
  value,
  unit,
  emphasis,
}: {
  label: string;
  value: string;
  unit?: string;
  /** The headline figure. */
  emphasis?: boolean;
}) {
  return (
    <div className="crk-stat" data-emphasis={emphasis ? "true" : undefined}>
      <span className="crk-stat-label">{label}</span>
      <span className="crk-stat-value">
        {value}
        {unit && <span className="crk-stat-unit">{unit}</span>}
      </span>
    </div>
  );
}

/** Seconds as m:ss. */
function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function noop(): void {
  /* the room path sends progress over the socket instead */
}
