/**
 * Typing inside a timed phase.
 *
 * Wraps the same `TypingEngine` the solo test and the multiplayer race use, so
 * every game measures WPM and accuracy through the identical metrics path. What
 * it adds on top of the raw engine is everything a *phase* needs and the plain
 * test does not:
 *
 *   - the three mistake rules (`letter` / `word` / `off`),
 *   - cumulative mistake counters that survive a backspace,
 *   - a throttled-free progress report for whoever is arbitrating the phase.
 *
 * Games add their own flavour on top through the `onError`, `onWordComplete` and
 * `onCommit` callbacks - Type Racer Cars raises a nitro flame and skids on
 * these; 3D Combat flashes a red character. No game's logic lives here.
 *
 * ## Why the counters live here and not in the engine
 *
 * `TypingEngine` counts *characters currently committed* (`_incorrect` goes back
 * down when a wrong character is backspaced away). That is the right model for
 * the typing test, which shows what is on screen right now, but it is the wrong
 * model for a mistake statistic: pressing "x" then "t" at the same position is
 * two keystrokes and one error, forever, even though nothing is left on screen.
 *
 * So this hook keeps its own cumulative counters in a ref — never in state, so
 * a keystroke cannot trigger a render — and the engine is left alone:
 *
 *   totalKeystrokes   every printable keystroke accepted into the phase
 *   correctKeystrokes keystrokes that matched the expected character
 *   errorCount        every wrong keystroke, even one later corrected
 *   keyErrors         which *expected* characters were missed, and how often
 *
 * Accuracy is `correctKeystrokes / totalKeystrokes`, and raw WPM is
 * `totalKeystrokes / 5 / minutes`. Both are monotonic, which is what the
 * server's anti-cheat requires of a progress report.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { TypingEngine } from "./typingEngine";
import {
  accuracyFromCounts,
  rawWpmFromElapsed,
  roundTo,
  safeCount,
  wpmFromElapsed,
} from "./metrics";

/** What a wrong key does. Shared by every game that has a mistake rule. */
export type StopOnError = "letter" | "word" | "off";

export const STOP_ON_ERROR_OPTIONS: ReadonlyArray<{
  value: StopOnError;
  label: string;
  hint: string;
}> = [
  { value: "letter", label: "Letter", hint: "A wrong key is not accepted" },
  { value: "word", label: "Word", hint: "Space waits until the word is right" },
  { value: "off", label: "Off", hint: "Type through your mistakes" },
];

/** Default flash length for a rejected key. Games may override. */
export const DEFAULT_ERROR_FLASH_MS = 320;

export interface PhaseProgress {
  /** Cumulative correct keystrokes. Drives the WPM. */
  correctChars: number;
  /** Cumulative keystrokes, right and wrong. Drives server-side accuracy. */
  typedChars: number;
  errors: number;
  /** Correct characters in place — where the player is in the text. */
  position: number;
  backspaces: number;
}

/**
 * Cumulative mistake figures. Read through `liveStats`, never rendered raw.
 *
 * Extends `PhaseProgress` so the live readout and the report sent to a server
 * are the same shape — a game can hand one straight to the other without
 * renaming anything.
 */
export interface PhaseTypingStats extends PhaseProgress {
  /** (correctKeystrokes / 5) / minutes. */
  wpm: number;
  /** (totalKeystrokes / 5) / minutes. */
  rawWpm: number;
  /** correctKeystrokes / totalKeystrokes * 100. */
  accuracy: number;
}

/** One missed expected character. */
export interface KeyError {
  key: string;
  count: number;
}

export interface UsePhaseTypingOptions {
  /** The phase's passage. A new value rebuilds the engine and resets the counters. */
  text: string;
  /** No input until the phase opens. */
  locked: boolean;
  /** Host-set rule: reject a wrong key, gate the word, or accept everything. */
  stopOnError: StopOnError;
  /** Reports the player's figures to whichever path is running the phase. */
  onProgress: (live: PhaseProgress) => void;
  /** Called once, when the passage is fully typed. */
  onFinish: () => void;
  /** Any wrong keystroke, including one later corrected. */
  onError?: (expectedKey: string) => void;
  /** The player typed a whole word: the caret crossed a space boundary. */
  onWordComplete?: (wasClean: boolean) => void;
  /** Every committed keystroke, right or wrong. */
  onCommit?: (position: number, isCorrect: boolean) => void;
  /** How long a rejected key flashes its character red. */
  flashMs?: number;
}

export interface UsePhaseTypingResult {
  engine: TypingEngine | null;
  handleChar: (char: string) => void;
  handleBackspace: () => void;
  handleDeleteWord: () => void;
  /** Position of a just-rejected key, so the text can flash it red. */
  flashIndex: number | null;
  /** The character actually typed at a wrong position, for `"word"`/`"off"`. */
  getTypedChar: (index: number) => string | null;
  /** Live figures, read on demand rather than held in state. */
  liveStats: () => PhaseTypingStats;
  /** Most-missed expected characters, for the results screen. */
  topProblemKeys: (limit?: number) => KeyError[];
}

interface Counters {
  totalKeystrokes: number;
  correctKeystrokes: number;
  errorCount: number;
  backspaces: number;
  /** expected character -> times missed. */
  keyErrors: Map<string, number>;
}

function emptyCounters(): Counters {
  return {
    totalKeystrokes: 0,
    correctKeystrokes: 0,
    errorCount: 0,
    backspaces: 0,
    keyErrors: new Map(),
  };
}

/**
 * True when the word the caret sits in still holds a wrong character.
 *
 * Only `"word"` mode consults this. The window is the word containing the
 * caret, extended backwards to swallow a *wrongly typed* trailing space — in
 * that rule a mistyped space is committed and pushes the caret into the next
 * word, so without the extension the mistake would silently fall outside the
 * word it belongs to and the gate would let the player through.
 */
function currentWordIsIncomplete(
  text: string,
  pos: number,
  wrong: ReadonlySet<number>,
): boolean {
  let start = pos;
  // A wrongly typed space immediately behind the caret belongs to this word.
  if (pos > 0 && wrong.has(pos - 1)) start = pos - 1;
  while (start > 0 && text[start - 1] !== " ") start -= 1;

  let end = start;
  while (end < text.length && text[end] !== " ") end += 1;

  // `pos + 1` so a wrong character just committed at the caret still counts.
  for (let i = start; i < Math.max(end, pos + 1); i += 1) {
    if (wrong.has(i)) return true;
  }
  return false;
}

export function usePhaseTyping({
  text,
  locked,
  stopOnError,
  onProgress,
  onFinish,
  onError,
  onWordComplete,
  onCommit,
  flashMs = DEFAULT_ERROR_FLASH_MS,
}: UsePhaseTypingOptions): UsePhaseTypingResult {
  const engineRef = useRef<TypingEngine | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [flashIndex, setFlashIndex] = useState<number | null>(null);

  const finishedRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);

  /*
   * The mistake counters and the typed-but-wrong characters, in refs. A
   * keystroke must not re-render React: several players read from this state on a
   * 100ms tick and a render per character would be felt.
   */
  const countersRef = useRef<Counters>(emptyCounters());
  /** position -> the character the player actually pressed. */
  const wrongCharsRef = useRef(new Map<number, string>());

  // Refs so the input handlers never need rebuilding on a render.
  const onProgressRef = useRef(onProgress);
  const onFinishRef = useRef(onFinish);
  const onErrorRef = useRef(onError);
  const onWordCompleteRef = useRef(onWordComplete);
  const onCommitRef = useRef(onCommit);
  onProgressRef.current = onProgress;
  onFinishRef.current = onFinish;
  onErrorRef.current = onError;
  onWordCompleteRef.current = onWordComplete;
  onCommitRef.current = onCommit;
  const stopOnErrorRef = useRef(stopOnError);
  stopOnErrorRef.current = stopOnError;

  /* ── Engine ───────────────────────────────────────────────── */

  useEffect(() => {
    if (!text) {
      engineRef.current = null;
      setEngineReady(false);
      return;
    }

    /*
     * `"letter"` is the only rule the engine implements natively: a wrong key
     * occupies its position and the caret will not pass it.
     *
     * `"word"` and `"off"` both run permissive — a wrong character is committed
     * and shown — and differ only in the space gate below. Putting both on the
     * same engine path is what guarantees the two agree about which characters
     * are wrong.
     */
    const eng = new TypingEngine(text, { stopOnError: stopOnError === "letter" });
    engineRef.current = eng;
    finishedRef.current = false;
    countersRef.current = emptyCounters();
    wrongCharsRef.current.clear();
    setFlashIndex(null);
    setEngineReady(true);

    return () => {
      engineRef.current = null;
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
    // `stopOnError` is deliberately not a dependency: the rule is fixed for the
    // whole phase, and rebuilding the engine mid-phase would discard the player's
    // progress. The ref above keeps the handler reading the current value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  /* ── Progress reporting ───────────────────────────────────── */

  const report = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const snap = eng.snapshot();
    const counters = countersRef.current;

    onProgressRef.current({
      // Cumulative and monotonic, which is what the server's WPM ceiling and
      // no-going-backwards checks assume.
      correctChars: safeCount(counters.correctKeystrokes),
      typedChars: safeCount(counters.totalKeystrokes),
      errors: safeCount(counters.errorCount),
      // The caret may legitimately dip when a wrong character is backspaced, so
      // this is the only figure allowed to move backwards.
      position: safeCount(snap.pos - eng.wrongIndices().size),
      backspaces: safeCount(counters.backspaces),
    });
  }, []);

  /*
   * Watches for word boundaries.
   *
   * Subscribed to the engine rather than checked on every keystroke, so it runs
   * once per change instead of once per render.
   */
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !engineReady || !onWordCompleteRef.current) return;

    return eng.subscribe(() => {
      const snap = eng.snapshot();
      const before = eng.text[snap.pos - 1];
      const after = eng.text[snap.pos];

      if (snap.pos > 0 && before === " " && after && after !== " ") {
        onWordCompleteRef.current?.(eng.wrongIndices().size === 0);
      }
      report();
    });
  }, [engineReady, report]);

  /* ── Visuals ──────────────────────────────────────────────── */

  const flash = useCallback(
    (index: number) => {
      setFlashIndex(index);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        flashTimerRef.current = null;
        setFlashIndex(null);
      }, flashMs);
    },
    [flashMs],
  );

  /* ── Input ────────────────────────────────────────────────── */

  const handleChar = useCallback(
    (char: string) => {
      const eng = engineRef.current;
      if (!eng || locked || finishedRef.current) return;
      if (!char) return;

      const counters = countersRef.current;
      const mode = stopOnErrorRef.current;
      const pos = eng.snapshot().pos;

      // Past the end of the text there is nothing left to match against.
      const expected = eng.text[pos] ?? null;
      const isCorrect = expected !== null && char === expected;

      /*
       * The "word" gate. Pressing Space cannot commit the next word until the
       * current one is clean, which is what makes the rule mean anything: the
       * mistake is still on screen and still blocking. It is counted as an
       * error like any other wrong key — the player did press a key that should
       * not have been pressable yet.
       */
      if (mode === "word" && char === " " && expected === " ") {
        if (currentWordIsIncomplete(eng.text, pos, eng.wrongIndices())) {
          counters.totalKeystrokes += 1;
          counters.errorCount += 1;
          counters.keyErrors.set("␣", (counters.keyErrors.get("␣") ?? 0) + 1);
          onErrorRef.current?.("␣");
          flash(pos);
          report();
          return;
        }
      }

      counters.totalKeystrokes += 1;

      if (isCorrect) {
        counters.correctKeystrokes += 1;
        wrongCharsRef.current.delete(pos);
      } else {
        counters.errorCount += 1;
        const key = expected ?? "?";
        counters.keyErrors.set(key, (counters.keyErrors.get(key) ?? 0) + 1);

        onErrorRef.current?.(key);
        flash(pos);

        /*
         * `"letter"` refuses the keystroke outright: it never reaches the
         * engine, so the character stays put and the progress does not move. It
         * is still counted above, because the player did press a wrong key.
         */
        if (mode === "letter") {
          report();
          return;
        }
      }

      eng.handleKey(char, "c");

      // Remember what was actually pressed, so the text can show it.
      if (!isCorrect && expected !== null) {
        wrongCharsRef.current.set(pos, char);
      } else if (isCorrect) {
        wrongCharsRef.current.delete(pos);
      }

      onCommitRef.current?.(pos, isCorrect);

      if (eng.finished && !finishedRef.current) {
        finishedRef.current = true;
        report();
        onFinishRef.current();
      }
    },
    [flash, locked, report],
  );

  const handleBackspace = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || locked || finishedRef.current || !eng.started) return;

    const before = eng.snapshot().pos;
    eng.handleKey("", "b");
    const after = eng.snapshot().pos;

    // The engine stepped back off whatever was at `after`.
    wrongCharsRef.current.delete(after);
    if (after < before) countersRef.current.backspaces += 1;

    report();
  }, [locked, report]);

  const handleDeleteWord = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || locked || finishedRef.current || !eng.started) return;

    const t = eng.text;
    let pos = eng.snapshot().pos;

    /*
     * Swallow the separating space first, then the word itself, so
     * Ctrl+Backspace over "the quick|" lands on "the|" rather than "the |".
     * Matches `useRaceTyping`'s delete-word, so the shortcut behaves the same
     * everywhere.
     */
    if (pos > 0 && t[pos - 1] === " ") pos -= 1;
    while (pos > 0 && t[pos - 1] !== " ") pos -= 1;

    const steps = eng.snapshot().pos - pos;
    for (let i = 0; i < steps; i += 1) {
      eng.handleKey("", "b");
      countersRef.current.backspaces += 1;
    }
    // Everything from the caret back to `pos` is no longer on screen.
    wrongCharsRef.current.clear();
    report();
  }, [locked, report]);

  /* ── Readers ──────────────────────────────────────────────── */

  const getTypedChar = useCallback((index: number): string | null => {
    return wrongCharsRef.current.get(index) ?? null;
  }, []);

  /**
   * Current figures, for the live readout and whatever the game drives off it.
   *
   * A callback rather than state: the caller polls it on the same cadence as
   * everything else, so a keystroke updates the game without re-rendering a
   * player list.
   */
  const liveStats = useCallback((): PhaseTypingStats => {
    const eng = engineRef.current;
    const counters = countersRef.current;
    if (!eng) {
      return {
        wpm: 0,
        rawWpm: 0,
        accuracy: 100,
        errors: 0,
        correctChars: 0,
        typedChars: 0,
        position: 0,
        backspaces: 0,
      };
    }

    const snap = eng.snapshot();

    return {
      wpm: roundTo(wpmFromElapsed(counters.correctKeystrokes, snap.elapsedMs)),
      rawWpm: roundTo(rawWpmFromElapsed(counters.totalKeystrokes, snap.elapsedMs)),
      /*
       * A player who has not typed yet has made no errors, so the empty case
       * reads 100 rather than the arithmetically-correct 0.
       */
      accuracy:
        counters.totalKeystrokes === 0
          ? 100
          : roundTo(accuracyFromCounts(counters.correctKeystrokes, counters.totalKeystrokes)),
      errors: counters.errorCount,
      correctChars: safeCount(snap.pos - eng.wrongIndices().size),
      typedChars: counters.totalKeystrokes,
      position: safeCount(snap.pos - eng.wrongIndices().size),
      backspaces: counters.backspaces,
    };
  }, []);

  const topProblemKeys = useCallback((limit = 3): KeyError[] => {
    const entries = countersRef.current.keyErrors;
    if (entries.size === 0) return [];
    return [...entries.entries()]
      .map(([key, count]) => ({ key, count }))
      // Most missed first; alphabetical so equal counts do not reorder between
      // renders.
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .slice(0, limit);
  }, []);

  return {
    liveStats,
    topProblemKeys,
    engine: engineReady ? engineRef.current : null,
    handleChar,
    handleBackspace,
    handleDeleteWord,
    getTypedChar,
    flashIndex,
  };
}