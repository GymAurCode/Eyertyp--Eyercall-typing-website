/**
 * Typing for a car race.
 *
 * A thin layer over `usePhaseTyping`, which owns the engine, the three mistake
 * rules and the cumulative counters shared with every timed-phase game. What
 * stays here is the part that is only a car's: the nitro streak and the skid on
 * a mistake.
 *
 * ## Nitro is cosmetic
 *
 * Ten correct words in a row lights a flame. It never touches `position` or the
 * reported progress — a racer who unlocks a flame has not earned a single extra
 * character. The streak is tracked here and rendered as a flame, and the shared
 * hook is told about word boundaries purely so it can call back.
 */

import { useCallback, useRef, useState } from "react";
import { usePhaseTyping, type PhaseProgress, type PhaseTypingStats, type KeyError, type StopOnError } from "../../engine/usePhaseTyping";
import { CAR_ERROR_FLASH_MS, CAR_NITRO_STREAK, CAR_SKID_MS } from "./raceConfig";

export type CarStopOnError = StopOnError;

/** Re-exported so car-race callers keep importing from one place. */
export { CAR_NITRO_STREAK } from "./raceConfig";

export interface UseCarTypingOptions {
  text: string;
  /** No input until the countdown reaches zero. */
  locked: boolean;
  /** Host-set rule: reject a wrong key, gate the word, or accept everything. */
  stopOnError: CarStopOnError;
  /** Reports the player's figures to whichever path is running the race. */
  onProgress: (live: PhaseProgress) => void;
  /** Called once, when the text is fully typed. */
  onFinish: () => void;
}

/** Cumulative mistake figures, as the race lanes and HUD expect them. */
export type CarTypingStats = PhaseTypingStats;

export type { KeyError };

export interface UseCarTypingResult {
  engine: ReturnType<typeof usePhaseTyping>["engine"];
  handleChar: (char: string) => void;
  handleBackspace: () => void;
  handleDeleteWord: () => void;
  /** Visual only. */
  nitro: boolean;
  /** Visual only. */
  skidding: boolean;
  /**
   * Position of a just-rejected key, so the text can flash it red. Null when
   * the last keystroke was fine.
   */
  flashIndex: number | null;
  /** The character actually typed at a wrong position, for `"word"`/`"off"`. */
  getTypedChar: (index: number) => string | null;
  /** Live figures, read on demand rather than held in state. */
  liveStats: () => CarTypingStats;
  /** Most-missed expected characters, for the results screen. */
  topProblemKeys: (limit?: number) => KeyError[];
}

export function useCarTyping({
  text,
  locked,
  stopOnError,
  onProgress,
  onFinish,
}: UseCarTypingOptions): UseCarTypingResult {
  const [nitro, setNitro] = useState(false);
  const [skidding, setSkidding] = useState(false);
  const skidTimerRef = useRef<number | null>(null);

  /**
   * Consecutive correct words.
   *
   * A ref rather than state: the streak is read on every word boundary, eight
   * times a second across a grid, and it must never cause a render on its own —
   * only `setNitro` does, and only on the ball that crosses the threshold.
   */
  const streakRef = useRef(0);

  const skid = useCallback(() => {
    setSkidding(true);
    if (skidTimerRef.current !== null) {
      window.clearTimeout(skidTimerRef.current);
    }
    skidTimerRef.current = window.setTimeout(() => {
      skidTimerRef.current = null;
      setSkidding(false);
    }, CAR_SKID_MS);
  }, []);

  const onWordComplete = useCallback((wasClean: boolean) => {
    /*
     * Nitro counts whole correct words, and the streak resets on any error, so
     * the flame tracks a genuine run of clean words rather than a slow grind with
     * typos sprinkled through it.
     */
    if (wasClean) {
      streakRef.current += 1;
      if (streakRef.current >= CAR_NITRO_STREAK) setNitro(true);
    }
  }, []);

  const onError = useCallback(() => {
    streakRef.current = 0;
    setNitro(false);
    skid();
  }, [skid]);

  const phase = usePhaseTyping({
    text,
    locked,
    stopOnError,
    onProgress,
    onFinish,
    onError,
    onWordComplete,
    flashMs: CAR_ERROR_FLASH_MS,
  });

  /*
   * A new race resets the streak. Keyed on `text` rather than on a mount effect,
   * because that is exactly when the engine is rebuilt and the counters cleared.
   */
  const lastTextRef = useRef(text);
  if (lastTextRef.current !== text) {
    lastTextRef.current = text;
    streakRef.current = 0;
  }

  return {
    ...phase,
    nitro,
    skidding,
  };
}