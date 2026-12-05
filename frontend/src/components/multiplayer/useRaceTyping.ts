/**
 * Drives the local player's typing in a race.
 *
 * Owns the `TypingEngine` (the same one the solo test uses), reports progress
 * to the server on a throttle, and exposes caret marks for the other players.
 *
 * The engine lives in a ref, not state: it mutates on every keystroke and must
 * not trigger a React render. Consumers read live figures through the imperative
 * snapshot, or through the throttled state below.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TypingEngine } from "../../engine/typingEngine";
import {
  accuracyFromCounts,
  rawWpmFromElapsed,
  roundTo,
  safeCount,
  wpmFromElapsed,
} from "../../engine/metrics";
import { getRaceSocket, type RacePlayer } from "../../lib/raceSocket";
import { colorFor } from "./PlayerAvatar";

/** Matches the server's batch cadence; faster just costs bandwidth. */
export const PROGRESS_INTERVAL_MS = 100;

export interface CursorMark {
  playerId: string;
  position: number;
  color: string;
}

export interface UseRaceTypingOptions {
  /** Shared text from the server. */
  text: string;
  /** Locks input until the countdown ends. */
  locked: boolean;
  /** Host setting: a committed word cannot be taken back. */
  lockWords: boolean;
  onFinish: () => void;
}

export interface UseRaceTypingResult {
  /** Null until the engine exists. */
  engine: TypingEngine | null;
  handleChar: (char: string) => void;
  handleBackspace: () => void;
  handleDeleteWord: () => void;
  /** Other players' carets, excluding the local player. */
  cursors: CursorMark[];
  /** Local figures, for the "you" row and the live readout. */
  local: {
    wpm: number;
    accuracy: number;
    progress: number;
    errors: number;
  };
  /** True once every word has been typed. */
  done: boolean;
  /** Publishes the other players' caret positions, for `cursors`. */
  setPlayerPositions: (players: RacePlayer[]) => void;
}

export function useRaceTyping({
  text,
  locked,
  lockWords,
  onFinish,
}: UseRaceTypingOptions): UseRaceTypingResult {
  const engineRef = useRef<TypingEngine | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [local, setLocal] = useState({
    wpm: 0,
    accuracy: 100,
    progress: 0,
    errors: 0,
  });
  const [done, setDone] = useState(false);
  const [positions, setPositions] = useState<Map<string, number>>(new Map());

  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  // A fresh engine per text: the server generates new text for every race, so a
  // changed text means a new round rather than an edit to the current one.
  useEffect(() => {
    if (!text) {
      engineRef.current = null;
      setEngineReady(false);
      return;
    }

    const eng = new TypingEngine(text, { stopOnError: false });
    engineRef.current = eng;
    finishedRef.current = false;
    setDone(false);
    setLocal({ wpm: 0, accuracy: 100, progress: 0, errors: 0 });
    setEngineReady(true);

    return () => {
      engineRef.current = null;
    };
  }, [text]);

  /* ── Throttled progress reporting ────────────────────────── */

  useEffect(() => {
    if (!engineReady || locked) return;

    const socket = getRaceSocket();
    const totalChars = text.length || 1;

    const timer = window.setInterval(() => {
      const eng = engineRef.current;
      if (!eng) return;

      const snap = eng.snapshot();
      const typed = snap.correct + snap.incorrect + snap.extra;

      setLocal({
        wpm: roundTo(wpmFromElapsed(snap.correct, snap.elapsedMs)),
        accuracy: roundTo(accuracyFromCounts(snap.correct, typed)),
        progress: Math.max(0, Math.min(1, snap.pos / totalChars)),
        errors: safeCount(snap.errors),
      });

      socket.send("progress", {
        typedChars: safeCount(typed),
        correctChars: safeCount(snap.correct),
        position: safeCount(snap.pos),
        errors: safeCount(snap.errors),
        backspaces: safeCount(snap.backspaces),
        finished: snap.finished,
      });
    }, PROGRESS_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [engineReady, locked, text.length]);

  /* ── Final report ────────────────────────────────────────── */

  const reportFinish = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || finishedRef.current) return;

    finishedRef.current = true;
    const snap = eng.snapshot();
    const typed = snap.correct + snap.incorrect + snap.extra;

    // Sent immediately rather than waiting for the next tick, so the server
    // closes the race as soon as possible.
    getRaceSocket().send("progress", {
      typedChars: safeCount(typed),
      correctChars: safeCount(snap.correct),
      position: safeCount(snap.pos),
      errors: safeCount(snap.errors),
      backspaces: safeCount(snap.backspaces),
      finished: true,
    });

    setDone(true);
    onFinishRef.current();
  }, []);

  /* ── Input ───────────────────────────────────────────────── */

  const handleChar = useCallback(
    (char: string) => {
      const eng = engineRef.current;
      if (!eng || locked || finishedRef.current) return;

      eng.handleKey(char, "c");

      if (eng.finished) reportFinish();
    },
    [locked, reportFinish],
  );

  const handleBackspace = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || locked || finishedRef.current) return;
    if (!eng.started) return;

    /*
     * `lockWords`: once a word is committed the host does not allow it to be
     * taken back. Implemented by refusing a backspace at a word boundary, which
     * is the same rule the solo test's `stopOnError` uses for errors.
     */
    if (lockWords) {
      const pos = eng.snapshot().pos;
      if (pos > 0 && eng.text[pos - 1] === " ") return;
    }

    eng.handleKey("", "b");
  }, [locked, lockWords]);

  const handleDeleteWord = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || locked || finishedRef.current || !eng.started) return;

    const t = eng.text;
    let pos = eng.snapshot().pos;

    // A committed word is never deleted wholesale either.
    if (lockWords && pos > 0 && t[pos - 1] === " ") pos -= 1;

    while (pos > 0 && t[pos - 1] !== " ") pos -= 1;

    const end = eng.snapshot().pos;
    const steps = end - pos;
    for (let i = 0; i < steps; i += 1) eng.handleKey("", "b");
  }, [locked, lockWords]);

  /* ── Other players' carets ───────────────────────────────── */

  const setPlayerPositions = useCallback((players: RacePlayer[]) => {
    setPositions((prev) => {
      let changed = false;
      const next = new Map<string, number>();

      for (const p of players) {
        next.set(p.id, p.progress.position);
        if (prev.get(p.id) !== p.progress.position) changed = true;
      }
      if (prev.size !== next.size) changed = true;

      // A new Map every time would re-render every cursor, so only replace on a
      // real change.
      return changed ? next : prev;
    });
  }, []);

  const cursors = useMemo(() => {
    const out: CursorMark[] = [];
    for (const [playerId, position] of positions) {
      out.push({ playerId, position, color: colorFor(playerId) });
    }
    return out;
  }, [positions]);

  return {
    engine: engineReady ? engineRef.current : null,
    handleChar,
    handleBackspace,
    handleDeleteWord,
    cursors,
    local,
    done,
    /** Publishes the other players' caret positions. */
    setPlayerPositions,
  };
}

/** Raw WPM helper kept exported for the results comparison. */
export function rawWpmFor(engine: TypingEngine | null): number {
  if (!engine) return 0;
  const snap = engine.snapshot();
  const typed = snap.correct + snap.incorrect + snap.extra;
  return roundTo(rawWpmFromElapsed(typed, snap.elapsedMs));
}
