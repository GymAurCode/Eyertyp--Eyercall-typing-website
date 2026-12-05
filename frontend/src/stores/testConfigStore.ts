import { create } from "zustand";
import type { QuoteLength } from "../lib/quotes";

export type TestMode = "time" | "words" | "quote" | "custom";

export const TIME_PRESETS = [15, 30, 60, 120] as const;
export const WORD_PRESETS = [10, 25, 50, 100] as const;
export const CUSTOM = "custom" as const;

/**
 * UI limits, per the spec.
 *
 * The backend only accepts up to 600s / 500 words
 * (`backend/app/schemas/test.py`), so anything beyond that runs locally and is
 * reported as unsaveable. See `isSaveableTest` below.
 */
export const TIME_MIN = 1;
export const TIME_MAX = 3600;
export const WORDS_MIN = 1;
export const WORDS_MAX = 1000;

export const BACKEND_TIME_MAX = 600;
export const BACKEND_WORDS_MAX = 500;

/** True when the API will accept these parameters. */
export function isSaveableTest(mode: TestMode, time: number, words: number): boolean {
  if (mode === "time") return time >= 1 && time <= BACKEND_TIME_MAX;
  if (mode === "words") return words >= 1 && words <= BACKEND_WORDS_MAX;
  if (mode === "quote") return false; // text comes from the client
  return false; // custom
}

export interface TestConfig {
  mode: TestMode;
  punctuation: boolean;
  numbers: boolean;
  stopOnError: boolean;

  /** Committed preset, or CUSTOM once the user has saved a value. */
  timePreset: number | typeof CUSTOM;
  customTime: string;
  wordPreset: number | typeof CUSTOM;
  customWords: string;

  quoteLength: QuoteLength;
  /** Raw text from the custom-text modal. */
  customText: string;
  /** True when the user chose "custom text" over a generated word list. */
  useCustomText: boolean;
}

export const DEFAULT_CONFIG: TestConfig = {
  mode: "time",
  punctuation: false,
  numbers: false,
  stopOnError: false,
  timePreset: 60,
  customTime: "",
  wordPreset: 25,
  customWords: "",
  quoteLength: "all",
  customText: "",
  useCustomText: false,
};

const LS_KEY = "typeforge.testConfig";

/* ── Persistence ────────────────────────────────────────────── */

function sanitize(raw: Partial<TestConfig>): Partial<TestConfig> {
  const out: Partial<TestConfig> = {};

  if (["time", "words", "quote", "custom"].includes(raw.mode ?? "")) {
    out.mode = raw.mode as TestMode;
  }
  if (typeof raw.punctuation === "boolean") out.punctuation = raw.punctuation;
  if (typeof raw.numbers === "boolean") out.numbers = raw.numbers;
  if (typeof raw.stopOnError === "boolean") out.stopOnError = raw.stopOnError;

  if (
    raw.timePreset === CUSTOM ||
    (typeof raw.timePreset === "number" &&
      (TIME_PRESETS as readonly number[]).includes(raw.timePreset))
  ) {
    out.timePreset = raw.timePreset;
  }
  if (
    raw.wordPreset === CUSTOM ||
    (typeof raw.wordPreset === "number" &&
      (WORD_PRESETS as readonly number[]).includes(raw.wordPreset))
  ) {
    out.wordPreset = raw.wordPreset;
  }
  if (typeof raw.customTime === "string") out.customTime = raw.customTime;
  if (typeof raw.customWords === "string") out.customWords = raw.customWords;
  if (typeof raw.customText === "string") out.customText = raw.customText;
  if (typeof raw.useCustomText === "boolean") {
    out.useCustomText = raw.useCustomText;
  }
  if (["all", "short", "medium", "long"].includes(raw.quoteLength ?? "")) {
    out.quoteLength = raw.quoteLength as QuoteLength;
  }

  return out;
}

function readLocal(): Partial<TestConfig> {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? sanitize(JSON.parse(raw) as Partial<TestConfig>) : {};
  } catch {
    return {};
  }
}

function writeLocal(state: TestConfig): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — settings stay in memory for this session */
  }
}

/* ── Value resolution ───────────────────────────────────────── */

/**
 * Parses a custom value, returning null when it is not a usable number.
 *
 * Returning `null` rather than 0 matters: 0 is a legitimate value meaning
 * "unlimited", so collapsing parse failures onto 0 would turn a typo in the
 * dialog into an infinite test.
 */
function parseNumber(value: string): number | null {
  const raw = value.trim();
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

/**
 * The effective time limit in seconds, or 0 for unlimited.
 *
 * A blank or non-numeric custom field falls back to the default preset rather
 * than silently becoming 0.
 */
export function resolveTime(state: TestConfig): number {
  const preset = state.timePreset;
  if (preset !== CUSTOM) return preset as number;
  const n = parseNumber(state.customTime);
  if (n === null || n < 0) return DEFAULT_CONFIG.timePreset as number;
  return Math.min(TIME_MAX, n);
}

export function resolveWords(state: TestConfig): number {
  const preset = state.wordPreset;
  if (preset !== CUSTOM) return preset as number;
  const n = parseNumber(state.customWords);
  if (n === null || n < 0) return DEFAULT_CONFIG.wordPreset as number;
  return Math.min(WORDS_MAX, n);
}

/** The value shown on a custom button, e.g. "45s" or "75 words". */
export function customTimeLabel(state: TestConfig): string | null {
  if (state.timePreset !== CUSTOM) return null;
  const n = parseNumber(state.customTime);
  // Nothing usable saved yet: show the placeholder, not "∞".
  if (n === null || n < 0) return null;
  if (n === 0) return "∞";
  return `${Math.min(TIME_MAX, n)}s`;
}

export function customWordsLabel(state: TestConfig): string | null {
  if (state.wordPreset !== CUSTOM) return null;
  const n = parseNumber(state.customWords);
  if (n === null || n < 0) return null;
  if (n === 0) return "∞";
  return `${Math.min(WORDS_MAX, n)} words`;
}

/* ── Store ──────────────────────────────────────────────────── */

interface TestConfigState extends TestConfig {
  /** Seconds, or 0 when unlimited. Only meaningful in time mode. */
  resolvedTime: number;
  /** Words, or 0 when unlimited. Only meaningful in words mode. */
  resolvedWords: number;
  /** True when the current configuration cannot be saved to the server. */
  unsaveable: boolean;

  setMode: (mode: TestMode) => void;
  setTimePreset: (preset: number | typeof CUSTOM) => void;
  setCustomTime: (value: string) => void;
  setWordPreset: (preset: number | typeof CUSTOM) => void;
  setCustomWords: (value: string) => void;
  setQuoteLength: (length: QuoteLength) => void;
  setCustomText: (text: string) => void;
  setUseCustomText: (use: boolean) => void;
  setPunctuation: (p: boolean) => void;
  setNumbers: (n: boolean) => void;
  setStopOnError: (s: boolean) => void;
  reset: () => void;
}

function derive(state: TestConfig) {
  const resolvedTime = resolveTime(state);
  const resolvedWords = resolveWords(state);

  return {
    resolvedTime,
    resolvedWords,
    unsaveable:
      state.useCustomText ||
      !isSaveableTest(state.mode, resolvedTime, resolvedWords),
  };
}

export const useTestConfig = create<TestConfigState>((set, get) => {
  const initial: TestConfig = { ...DEFAULT_CONFIG, ...readLocal() };

  /** Applies a patch, re-derives, and persists. */
  const commit = (patch: Partial<TestConfig>) => {
    set((s) => {
      const next = { ...s, ...patch };

      // Turning custom text off must clear the text, otherwise the test keeps
      // running as a custom-text run while the toggle reads "off".
      if (patch.useCustomText === false) next.customText = "";

      // Leaving custom mode drops the stale text too.
      if (patch.mode && patch.mode !== "custom" && s.mode === "custom") {
        next.useCustomText = false;
        next.customText = "";
      }

      return { ...next, ...derive(next) };
    });
    writeLocal(get());
  };

  return {
    ...initial,
    ...derive(initial),

    setMode: (mode) => commit({ mode }),
    setTimePreset: (timePreset) => commit({ timePreset }),
    setCustomTime: (customTime) => commit({ customTime }),
    setWordPreset: (wordPreset) => commit({ wordPreset }),
    setCustomWords: (customWords) => commit({ customWords }),
    setQuoteLength: (quoteLength) => commit({ quoteLength }),
    setCustomText: (customText) => commit({ customText }),
    setUseCustomText: (useCustomText) => commit({ useCustomText }),
    setPunctuation: (punctuation) => commit({ punctuation }),
    setNumbers: (numbers) => commit({ numbers }),
    setStopOnError: (stopOnError) => commit({ stopOnError }),

    reset: () => {
      const fresh: TestConfig = { ...DEFAULT_CONFIG };
      set({ ...fresh, ...derive(fresh) });
      writeLocal(fresh);
    },
  };
});
