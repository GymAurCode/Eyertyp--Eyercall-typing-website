/**
 * Test lifecycle reducer.
 *
 * Kept separate from the engine so that (a) the keystroke log stays byte-identical
 * to what the server replays, and (b) the React-facing state machine is a pure,
 * testable function with no timers or DOM access.
 *
 * Timers live in the hook that owns the reducer; this file only describes what
 * changes.
 */

export type TestPhase =
  | "idle"
  | "loading"
  | "ready"
  | "running"
  | "saving"
  | "finished"
  | "save-failed"
  | "error";

/**
 * One per-second datapoint for the results chart.
 *
 * `wpm` and `rawWpm` are *per-second* values, not cumulative: the chart shows
 * instantaneous speed so the line shape is meaningful.
 */
export interface PerfSample {
  /** Seconds since the first keystroke, 1-based. */
  time: number;
  /** Correct chars in this second / 5 / 1 minute. */
  wpm: number;
  /** All typed chars in this second / 5 / 1 minute, including errors. */
  rawWpm: number;
  /** Errors committed during this second (used for the right-axis markers). */
  errors: number;
  /** Correct chars in this second. */
  correct: number;
  /** Incorrect chars in this second. */
  incorrect: number;
}

/**
 * The numbers the live area and the results page render.
 *
 * Kept in one shape so the results screen reads exactly the same values the
 * user watched tick up, rather than recomputing them a second time.
 */
export interface LiveStats {
  /** (correct / 5) / elapsed minutes. */
  wpm: number;
  /** (all typed / 5) / elapsed minutes. */
  rawWpm: number;
  /** (correct keystrokes / total keystrokes) * 100. */
  accuracy: number;
  /** 100 - coefficient of variation of the per-second WPM samples. */
  consistency: number;
  correct: number;
  incorrect: number;
  extra: number;
  missed: number;
  backspaces: number;
  errors: number;
  completedWords: number;
  totalWords: number;
  /** Seconds elapsed since the first keystroke. */
  elapsedSec: number;
  /** Seconds left in a time-based test, or null for word/quote tests. */
  timeRemaining: number | null;
  /**
   * True when the test has no time limit and ends when the user presses
   * Escape / Enter. Rendered as an "infinite" hint rather than a countdown.
   */
  infinite: boolean;
}

export const EMPTY_LIVE_STATS: LiveStats = {
  wpm: 0,
  rawWpm: 0,
  accuracy: 0,
  consistency: 100,
  correct: 0,
  incorrect: 0,
  extra: 0,
  missed: 0,
  backspaces: 0,
  errors: 0,
  completedWords: 0,
  totalWords: 0,
  elapsedSec: 0,
  timeRemaining: null,
  infinite: false,
};

export interface TestState {
  phase: TestPhase;
  /** Session id from the API, or null while loading / on fallback. */
  sessionId: string | null;
  /** Expected text for the current test. */
  text: string;
  /** Config the current test was started with, echoed into the results view. */
  testType: TestType | null;
  durationSeconds: number | null;
  /** True when the text came from the local generator instead of the API. */
  offline: boolean;
  live: LiveStats;
  samples: PerfSample[];
  error: string | null;
  /** True when the last submit failed with 401 and the user can log in. */
  needsAuth: boolean;
}

export interface TestType {
  mode: TestMode;
  /** Null for modes without a time limit (quote, custom-text, infinite). */
  durationSeconds: number | null;
  /** Null when the mode has no word target. */
  wordCount: number | null;
  punctuation: boolean;
  numbers: boolean;
  stopOnError: boolean;
  /** Human-readable word list, e.g. "English 1k" or "Quote · long". */
  wordListLabel: string;
  /** Quote length band, when mode is "quote". */
  quoteLength?: QuoteLength;
  /** True when the text came from user input rather than a generator. */
  customText?: boolean;
}

export type TestMode = "time" | "words" | "quote" | "custom";

export type QuoteLength = "all" | "short" | "medium" | "long";

export const INITIAL_TEST_STATE: TestState = {
  phase: "idle",
  sessionId: null,
  text: "",
  testType: null,
  durationSeconds: null,
  offline: false,
  live: EMPTY_LIVE_STATS,
  samples: [],
  error: null,
  needsAuth: false,
};

export type TestAction =
  | { type: "START_LOADING" }
  | {
      type: "READY";
      sessionId: string | null;
      text: string;
      testType: TestType;
      durationSeconds: number | null;
      offline: boolean;
    }
  | { type: "STARTED" }
  | { type: "LIVE"; live: LiveStats }
  | { type: "SAMPLE"; sample: PerfSample }
  | { type: "SUBMITTING" }
  | { type: "SAVED" }
  | { type: "SAVE_FAILED"; error: string; needsAuth: boolean }
  | { type: "ERROR"; error: string };

export function testReducer(state: TestState, action: TestAction): TestState {
  switch (action.type) {
    case "START_LOADING":
      return {
        ...INITIAL_TEST_STATE,
        phase: "loading",
      };

    case "READY":
      return {
        ...INITIAL_TEST_STATE,
        phase: "ready",
        sessionId: action.sessionId,
        text: action.text,
        testType: action.testType,
        durationSeconds: action.durationSeconds,
        offline: action.offline,
        // Pre-fill the word total so "0 / 50" shows before the first key.
        live: {
          ...EMPTY_LIVE_STATS,
          totalWords: action.testType.wordCount ?? 0,
          timeRemaining: action.durationSeconds,
        },
      };

    case "STARTED":
      // Guard against a second STARTED from a racing keystroke.
      return state.phase === "running" ? state : { ...state, phase: "running" };

    case "LIVE":
      return { ...state, live: action.live };

    case "SAMPLE":
      return { ...state, samples: [...state.samples, action.sample] };

    case "SUBMITTING":
      return { ...state, phase: "saving", error: null };

    case "SAVED":
      return { ...state, phase: "finished", error: null, needsAuth: false };

    case "SAVE_FAILED":
      return {
        ...state,
        phase: "save-failed",
        error: action.error,
        needsAuth: action.needsAuth,
      };

    case "ERROR":
      return { ...state, phase: "error", error: action.error };
  }
}

/** True while the user can still be typing into the test. */
export function isTypingPhase(phase: TestPhase): boolean {
  return phase === "ready" || phase === "running";
}

/**
 * True once the user has actually started typing.
 *
 * Deliberately narrower than `isTypingPhase`: that one includes "ready" so the
 * first keystroke is still accepted, but the config toolbar must stay editable
 * right up until that keystroke. Using `isTypingPhase` to lock the toolbar
 * disabled every option before the user could touch it.
 */
export function hasStartedTyping(phase: TestPhase): boolean {
  return phase === "running";
}

/** True once the test is over, whether or not it saved successfully. */
export function isFinishedPhase(phase: TestPhase): boolean {
  return phase === "saving" || phase === "finished" || phase === "save-failed";
}

/**
 * Human-readable test summary.
 *
 * Kept as discrete parts rather than one joined string, because the results
 * screen renders "words 10" and "english" as separate lines.
 */
export interface TestTypeParts {
  mode: string;
  detail: string;
  language: string;
  modifiers: string[];
}

export function describeTestType(t: TestType): TestTypeParts {
  let mode: string;
  let detail: string;

  switch (t.mode) {
    case "time":
      mode = "time";
      detail = t.durationSeconds === null ? "∞" : `${t.durationSeconds}s`;
      break;
    case "words":
      mode = "words";
      detail = String(t.wordCount ?? 0);
      break;
    case "quote":
      mode = "quote";
      detail = t.quoteLength && t.quoteLength !== "all" ? t.quoteLength : "";
      break;
    default:
      mode = "custom";
      detail = t.customText ? "text" : `${t.wordCount ?? 0} words`;
      break;
  }

  const modifiers: string[] = [];
  if (t.punctuation) modifiers.push("punctuation");
  if (t.numbers) modifiers.push("numbers");

  // "English 1k" -> "english"
  const language = t.wordListLabel.split(" ")[0].toLowerCase();

  return { mode, detail, language, modifiers };
}

/** Single-line form, e.g. "time 30s · punctuation". Used in compact rows. */
export function describeTestTypeInline(t: TestType): string {
  const { mode, detail, modifiers } = describeTestType(t);
  const base = detail ? `${mode} ${detail}` : mode;
  return modifiers.length > 0 ? `${base} · ${modifiers.join(" · ")}` : base;
}
