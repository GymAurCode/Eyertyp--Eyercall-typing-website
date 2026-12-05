import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { testApi } from "../api/endpoints";
import type { TestCompleteResponse } from "../lib/types";
import {
  DEFAULT_WORD_LIST,
  WORD_LIST_META,
  generateWords,
  type TestLanguage,
  type WordListKey,
} from "../lib/wordlists";
import { pickQuote, type QuoteLength } from "../lib/quotes";
import { pickUrduQuote } from "../lib/urduQuotes";
import { TypingEngine } from "./typingEngine";
import {
  accuracyFromCounts,
  consistencyFromSamples,
  rawWpmFromElapsed,
  roundTo,
  safeCount,
  wpmFromElapsed,
  type SecondSample,
} from "./metrics";
import {
  EMPTY_LIVE_STATS,
  INITIAL_TEST_STATE,
  isTypingPhase,
  testReducer,
  type LiveStats,
  type PerfSample,
  type TestType,
} from "./testState";

export interface StartTestOptions {
  mode: TestType["mode"];
  /** Seconds, or 0 for unlimited. */
  durationSeconds: number;
  /** Words, or 0 for unlimited. */
  wordCount: number;
  punctuation: boolean;
  numbers: boolean;
  stopOnError: boolean;
  wordList: WordListKey;
  /** Script of the test text. Defaults to English. */
  language?: TestLanguage;
  quoteLength: QuoteLength;
  /** User-supplied text; forces a local-only test. */
  customText: string;
  /** True when the configuration cannot be saved to the server. */
  unsaveable: boolean;
}

/** Metrics captured client-side, used when the API is unreachable. */
export interface FallbackResult {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  correct: number;
  incorrect: number;
  extra: number;
  missed: number;
  backspaces: number;
  errors: number;
  completedWords: number;
  elapsedMs: number;
}

export interface UseTypingTestOptions {
  config: StartTestOptions;
  /** Re-create the test whenever any part of this string changes. */
  restartKey: string;
  onFinish?: (result: TestCompleteResponse | null, fallback: FallbackResult) => void;
}

/** Long enough that no reasonable user clears it by accident. */
const MAX_CUSTOM_TEXT = 2000;

export interface FinishOptions {
  /**
   * Restart instead of reporting when the test was never started. True for an
   * explicit Esc/Enter (there is no run to report); false for the countdown,
   * which must produce a zeroed result instead of restarting forever.
   */
  restartIfIdle?: boolean;
}

/**
 * One synthetic chart sample built from a finished test's totals.
 *
 * A run shorter than a second can leave the per-second tallies empty, and an
 * empty series makes Recharts compute a degenerate domain and draw no axes at
 * all — the results page then reads as broken rather than as "very short". One
 * point keeps the chart populated while staying honest about the run.
 */
export function sampleFromTotals(local: FallbackResult): PerfSample {
  return {
    time: 1,
    wpm: safeCount(local.wpm),
    rawWpm: safeCount(local.rawWpm),
    errors: safeCount(local.errors),
    correct: safeCount(local.correct),
    incorrect: safeCount(local.incorrect),
  };
}

/**
 * Owns the test lifecycle: engine, reducer state, countdown and the
 * per-second sampler.
 *
 * Timers and the engine are held in refs. React state holds only
 * serialisable snapshots, so a keystroke can never read a stale closure.
 */
export function useTypingTest({ config, restartKey, onFinish }: UseTypingTestOptions) {
  const [state, dispatch] = useReducer(testReducer, INITIAL_TEST_STATE);

  /**
   * The engine lives in both a ref (for handlers that must not be recreated
   * per keystroke) and state (so the render tree updates when a new engine is
   * created). Consumers render `engine` from state, never from the ref.
   */
  const [engine, setEngine] = useState<TypingEngine | null>(null);

  const engineRef = useRef<TypingEngine | null>(null);
  const configRef = useRef(config);
  const startTestRef = useRef<(c: StartTestOptions) => void>(() => {});
  const finishRef = useRef<(options?: FinishOptions) => void>(() => {});
  const countdownRef = useRef<number | null>(null);
  const samplerRef = useRef<number | null>(null);
  /** Wall-clock instant the countdown expires at, in ms. */
  const deadlineRef = useRef(0);
  const onFinishRef = useRef(onFinish);
  const requestIdRef = useRef(0);
  /** Prevents finishTest running twice for the same test. */
  const finishedRef = useRef(false);

  /**
   * Per-second tallies, keyed by second index. Kept in a ref and only pushed
   * into reducer state once per second, so a keystroke does not grow an array.
   */
  const secondsRef = useRef<Map<number, SecondSample>>(new Map());

  /** Per-second chart samples, built from `secondsRef` on demand. */
  const buildChartSamples = useCallback((): PerfSample[] => {
    const seconds = [...secondsRef.current.values()].sort(
      (a, b) => a.second - b.second,
    );

    return seconds.map((s) => ({
      time: s.second,
      wpm: Math.round(wpmForSecondLocal(s.correct)),
      rawWpm: Math.round(wpmForSecondLocal(s.typed)),
      errors: s.incorrect,
      correct: s.correct,
      incorrect: s.incorrect,
    }));
  }, []);

  configRef.current = config;
  onFinishRef.current = onFinish;

  const clearCountdown = useCallback(() => {
    if (countdownRef.current !== null) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
  }, []);

  const clearSampler = useCallback(() => {
    if (samplerRef.current !== null) {
      window.clearInterval(samplerRef.current);
      samplerRef.current = null;
    }
  }, []);

  /**
   * Stops the intervals but keeps the per-second tallies.
   *
   * This is what finishing a test uses: the chart and the consistency figure
   * are both derived from those tallies, so they must outlive the timer.
   */
  const clearIntervals = useCallback(() => {
    clearCountdown();
    clearSampler();
  }, [clearCountdown, clearSampler]);

  /**
   * Stops the intervals *and* discards the tallies.
   *
   * Only correct when throwing the run away (restart / unmount). Calling this
   * on finish silently emptied the tallies before they were read, which left
   * the chart blank and pinned consistency to exactly 100 on every run.
   */
  const stopTimers = useCallback(() => {
    clearIntervals();
    secondsRef.current.clear();
  }, [clearIntervals]);

  /* ── Live metrics ─────────────────────────────────────────── */

  const buildLiveStats = useCallback(
    (
      eng: TypingEngine,
      durationSeconds: number,
      samples: SecondSample[],
    ): LiveStats => {
      const snap = eng.snapshot();
      const infinite = durationSeconds === 0;

      if (!snap.started) {
        return {
          ...EMPTY_LIVE_STATS,
          totalWords: snap.totalWords,
          timeRemaining: infinite ? null : durationSeconds,
          infinite,
        };
      }

      const elapsedMs = snap.elapsedMs;
      const typedChars = snap.correct + snap.incorrect + snap.extra;

      return {
        // Recomputed from counts rather than read off the engine snapshot, so
        // the live value uses exactly the formula in the spec.
        wpm: wpmFromElapsed(snap.correct, elapsedMs),
        rawWpm: rawWpmFromElapsed(typedChars, elapsedMs),
        accuracy: accuracyFromCounts(snap.correct, typedChars),
        consistency: consistencyFromSamples(samples),
        correct: snap.correct,
        incorrect: snap.incorrect,
        extra: snap.extra,
        missed: snap.missed,
        backspaces: snap.backspaces,
        errors: snap.errors,
        completedWords: snap.completedWords,
        totalWords: snap.totalWords,
        elapsedSec: elapsedMs / 1000,
        timeRemaining: infinite
          ? null
          : Math.max(0, durationSeconds - elapsedMs / 1000),
        infinite,
      };
    },
    [],
  );

  /** Records this keystroke into its per-second bucket. */
  const tallyKeystroke = useCallback((eng: TypingEngine) => {
    const snap = eng.snapshot();
    if (!snap.started) return;

    const second = Math.floor(snap.elapsedMs / 1000) + 1;
    const events = eng.events;
    const last = events[events.length - 1];
    if (!last) return;

    let bucket = secondsRef.current.get(second);
    if (!bucket) {
      bucket = { second, correct: 0, incorrect: 0, typed: 0 };
      secondsRef.current.set(second, bucket);
    }

    if (last.t === "c") {
      bucket.typed += 1;
      // Attribute to correct/incorrect using the cursor position the keystroke
      // resolved to, matching how the engine counts it.
      const idx = Math.min(snap.pos - 1, eng.text.length - 1);
      const expected = eng.text[idx];
      if (idx >= 0 && last.k === expected) bucket.correct += 1;
      else bucket.incorrect += 1;
    }
  }, []);

  /**
   * Pushes live stats to React. Called on every keystroke (so WPM and accuracy
   * are frame-accurate) and on a 1s interval (so the countdown ticks even when
   * the user is idle).
   */
  const syncFromEngine = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const opts = configRef.current;
    const durationSeconds =
      opts.mode === "time" ? opts.durationSeconds : 0;

    const samples = [...secondsRef.current.values()].sort(
      (a, b) => a.second - b.second,
    );

    dispatch({ type: "LIVE", live: buildLiveStats(eng, durationSeconds, samples) });
  }, [buildLiveStats]);

  /* ── Countdown ────────────────────────────────────────────── */

  /**
   * Arms the countdown for a time-based test, the moment the test is ready.
   *
   * Deliberately not tied to the first keystroke. The countdown is the only
   * visible sign that a timed test is progressing, and a user who watches
   * without typing still expects "15" to reach "0" — previously the clock only
   * started on the first keypress, so such a test could never end.
   *
   * The engine's own clock still starts at the first keystroke, so WPM keeps
   * measuring typing rather than waiting. The countdown therefore runs on wall
   * time, which also matches how elapsed time already advanced for a paused or
   * blurred tab.
   *
   * Declared above `startTest` (which calls it) because it must exist by the
   * time that runs; it only touches refs, so it has no dependencies.
   */
  const armCountdown = useCallback((opts: StartTestOptions) => {
    if (opts.mode !== "time" || opts.durationSeconds <= 0) return;
    if (countdownRef.current !== null) return;

    deadlineRef.current = performance.now() + opts.durationSeconds * 1000;

    countdownRef.current = window.setInterval(() => {
      const current = engineRef.current;
      if (!current || finishedRef.current) return;
      if (performance.now() >= deadlineRef.current) {
        // `restartIfIdle: false` — running out of time on a test nobody typed
        // in must report a zeroed result, not silently start another test.
        finishRef.current({ restartIfIdle: false });
      }
    }, 100);
  }, []);

  /* ── Start ────────────────────────────────────────────────── */

  const startTest = useCallback(
    (opts: StartTestOptions) => {
      const requestId = ++requestIdRef.current;
      const language = opts.language ?? "en";
      stopTimers();
      finishedRef.current = false;
      engineRef.current = null;
      setEngine(null);

      dispatch({ type: "START_LOADING" });

      const wordListLabel =
        opts.mode === "quote"
          ? `Quote · ${opts.quoteLength}`
          : (WORD_LIST_META.find((w) => w.key === opts.wordList)?.label ??
            "English");

      const testType: TestType = {
        mode: opts.mode,
        durationSeconds: opts.mode === "time" ? opts.durationSeconds : null,
        wordCount: opts.mode === "words" ? opts.wordCount : null,
        punctuation: opts.punctuation,
        numbers: opts.numbers,
        stopOnError: opts.stopOnError,
        wordListLabel,
        quoteLength: opts.mode === "quote" ? opts.quoteLength : undefined,
        customText: opts.customText.trim().length > 0,
      };

      const install = (text: string, sessionId: string | null) => {
        const eng = new TypingEngine(text, {
          stopOnError: opts.stopOnError,
          wordCount:
            opts.mode === "words" && opts.wordCount > 0
              ? opts.wordCount
              : undefined,
        });
        engineRef.current = eng;
        eng.subscribe(() => {
          tallyKeystroke(eng);
          syncFromEngine();
        });
        setEngine(eng);

        dispatch({
          type: "READY",
          sessionId,
          text,
          testType,
          durationSeconds: testType.durationSeconds,
          offline: sessionId === null,
        });

        // Armed here, not on the first keystroke: see armCountdown.
        armCountdown(opts);
      };

      void (async () => {
        // 1. User-supplied text always runs locally: the API cannot accept it.
        const customText = opts.customText.trim();
        if (customText) {
          if (requestId !== requestIdRef.current) return;
          install(customText.slice(0, MAX_CUSTOM_TEXT), null);
          return;
        }

        // 2. Quote mode picks from the client-side bank.
        if (opts.mode === "quote") {
          if (requestId !== requestIdRef.current) return;
          install(
            language === "ur"
              ? pickUrduQuote(opts.quoteLength).text
              : pickQuote(opts.quoteLength).text,
            null,
          );
          return;
        }

        // 3. Anything the API cannot store runs locally by design.
        if (opts.unsaveable) {
          if (requestId !== requestIdRef.current) return;
          install(
            generateWords({
              wordList: opts.wordList || DEFAULT_WORD_LIST[language],
              count: opts.mode === "words" ? opts.wordCount || 50 : undefined,
              seconds: opts.durationSeconds || 60,
              punctuation: opts.punctuation,
              numbers: opts.numbers,
              language,
            }),
            null,
          );
          return;
        }

        // 4. Otherwise ask the server so the result can be saved.
        try {
          const s = await testApi.start({
            mode: opts.mode === "custom" ? "words" : opts.mode,
            duration_seconds:
              opts.mode === "time" ? opts.durationSeconds : undefined,
            word_count:
              opts.mode === "words" ? opts.wordCount : undefined,
            language,
            punctuation: opts.punctuation,
            numbers: opts.numbers,
            stop_on_error: opts.stopOnError,
          });
          if (requestId !== requestIdRef.current) return;
          install(s.text, s.session_id);
        } catch {
          // Backend unreachable: fall back to the local generator so the test
          // stays playable. The result simply will not sync.
          if (requestId !== requestIdRef.current) return;
          install(
            generateWords({
              wordList: opts.wordList || DEFAULT_WORD_LIST[language],
              count: opts.mode === "words" ? opts.wordCount || 50 : undefined,
              seconds: opts.durationSeconds || 60,
              punctuation: opts.punctuation,
              numbers: opts.numbers,
              language,
            }),
            null,
          );
        }
      })();
    },
    [stopTimers, syncFromEngine, tallyKeystroke, armCountdown],
  );

  startTestRef.current = startTest;

  /* ── Finish ───────────────────────────────────────────────── */

  const finishTest = useCallback(
    (options?: FinishOptions) => {
      const eng = engineRef.current;
      if (!eng || finishedRef.current) return;

      // Set before any await or side effect so a second caller — the countdown
      // interval firing while a keystroke already finished the test — can never
      // start a parallel submit.
      finishedRef.current = true;

      const restartIfIdle = options?.restartIfIdle ?? true;
      const idle = !eng.started && eng.events.length === 0;

      // A user who pressed Esc on an untouched test gets a fresh one; there is
      // no run to report. The countdown passes restartIfIdle: false so running
      // out of time reports a zeroed result instead of restarting forever.
      if (idle && restartIfIdle) {
        stopTimers();
        startTestRef.current(configRef.current);
        return;
      }

      /*
       * Snapshot the per-second tallies BEFORE the timers are cleared. These
       * feed both the chart and the consistency figure, and clearing them first
       * left the chart permanently blank and pinned consistency to exactly 100.
       */
      const tallies = [...secondsRef.current.values()].sort(
        (a, b) => a.second - b.second,
      );
      clearIntervals();

      eng.finish();
      syncFromEngine();

      const snap = eng.snapshot();
      const sessionId = stateRef.current.sessionId;
      const typedChars = snap.correct + snap.incorrect + snap.extra;

      // Every figure is finite and rounded here, once, so neither the results
      // screen nor the chart has to defend itself against NaN or Infinity.
      const fallback: FallbackResult = {
        wpm: roundTo(wpmFromElapsed(snap.correct, snap.elapsedMs)),
        rawWpm: roundTo(rawWpmFromElapsed(typedChars, snap.elapsedMs)),
        accuracy: roundTo(accuracyFromCounts(snap.correct, typedChars)),
        consistency: roundTo(consistencyFromSamples(tallies)),
        correct: safeCount(snap.correct),
        incorrect: safeCount(snap.incorrect),
        extra: safeCount(snap.extra),
        missed: safeCount(snap.missed),
        backspaces: safeCount(snap.backspaces),
        errors: safeCount(snap.errors),
        completedWords: safeCount(snap.completedWords),
        elapsedMs: safeCount(snap.elapsedMs),
      };

      const reportLocal = () => {
        dispatch({ type: "SAVED" });
        onFinishRef.current?.(null, fallback);
      };

      const submit = async () => {
        /*
         * Two cases need no request at all:
         *   - no session: the text never came from the server, so there is
         *     nothing to POST against;
         *   - no keystrokes: the API requires at least one keystroke
         *     (`Keystroke` list has min_length=1), so an idle test would come
         *     back as a 422 and be reported as a save failure rather than as
         *     the zeroed run it actually is.
         */
        if (!sessionId || eng.events.length === 0) {
          reportLocal();
          return;
        }

        dispatch({ type: "SUBMITTING" });
        try {
          // Deliberately no client_elapsed_ms: the server derives elapsed time
          // from the keystroke log and applies its own anti-cheat clamps.
          const res = await testApi.complete(sessionId, eng.events);

          // Required, and the whole bug: without this dispatch the reducer
          // stayed on "saving" forever. TestPage only mounts the results when
          // the phase reaches a finished phase, so the numbers existed but
          // were never shown and the typing screen looked frozen.
          dispatch({ type: "SAVED" });
          onFinishRef.current?.(res, fallback);
        } catch (e) {
          dispatch({
            type: "SAVE_FAILED",
            error: e instanceof Error ? e.message : "Could not save result",
            needsAuth: e instanceof ApiError && e.status === 401,
          });
          onFinishRef.current?.(null, fallback);
        }
      };

      void submit();
    },
    [clearIntervals, syncFromEngine, stopTimers],
  );

  finishRef.current = finishTest;

  // `state` is read inside finishTest (for the session id) but must not become
  // a dependency, or the callback would be recreated on every keystroke.
  const stateRef = useRef(state);
  stateRef.current = state;

  /* ── Typing entry point (called by the viewport) ──────────── */

  /**
   * Pushes live stats to React once a second.
   *
   * Started on the first keystroke: before that the engine has no clock, so
   * there is nothing to report.
   */
  const startSampler = useCallback(() => {
    if (samplerRef.current !== null) return;
    samplerRef.current = window.setInterval(() => {
      const current = engineRef.current;
      if (!current || finishedRef.current) return;
      if (!current.started) return;
      syncFromEngine();
    }, 1000);
  }, [syncFromEngine]);

  const handleChar = useCallback(
    (char: string) => {
      const eng = engineRef.current;
      if (!eng || !isTypingPhase(stateRef.current.phase)) return;

      if (!eng.started) {
        finishedRef.current = false;
        dispatch({ type: "STARTED" });
        startSampler();
      }

      eng.handleKey(char, "c");
      if (eng.finished) finishTest();
    },
    [finishTest, startSampler],
  );

  const handleBackspace = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !eng.started || !isTypingPhase(stateRef.current.phase)) return;
    eng.handleKey("", "b");
  }, []);

  /** Ctrl+Backspace: delete back to the start of the previous word. */
  const handleDeleteWord = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !eng.started || !isTypingPhase(stateRef.current.phase)) return;

    const text = eng.text;
    let pos = eng.snapshot().pos;
    while (pos > 0 && text[pos - 1] === " ") pos -= 1;
    let end = pos;
    while (end > 0 && text[end - 1] !== " ") end -= 1;

    const steps = pos - end;
    for (let i = 0; i < steps; i++) eng.handleKey("", "b");
  }, []);

  /* ── Lifecycle ────────────────────────────────────────────── */

  useEffect(() => {
    startTest(configRef.current);
    return () => {
      // Invalidate any in-flight request so a stale response cannot resurrect
      // an old engine after a restart.
      requestIdRef.current += 1;
      stopTimers();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey]);

  const restart = useCallback(() => {
    startTestRef.current(configRef.current);
  }, []);

  return {
    state,
    /** The engine for the current test, or null while loading. */
    engine,
    /** Chart samples, rebuilt on demand from the per-second tallies. */
    buildChartSamples,
    restart,
    /** Ends an unlimited test. */
    finishNow: finishTest,
    handleChar,
    handleBackspace,
    handleDeleteWord,
  };
}

/** Local copy to avoid importing the whole metrics module in a hot path. */
function wpmForSecondLocal(chars: number): number {
  return (chars / 5) * 60;
}
