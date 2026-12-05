/**
 * Metric helpers shared by the live area, the results screen and the tests.
 *
 * These are pure functions over plain samples so they can be verified against
 * hand-computed values — the bug this module replaces computed WPM from
 * cumulative state, which made the live number disagree with the final one.
 */

/** One second of typing. */
export interface SecondSample {
  /** Seconds since the first keystroke, 1-based. */
  second: number;
  /** Correct characters typed during this second. */
  correct: number;
  /** Incorrect characters typed during this second. */
  incorrect: number;
  /** All printable keystrokes during this second (correct + incorrect). */
  typed: number;
}

const WPM_WORD_LENGTH = 5;
const SECONDS_PER_MINUTE = 60;

/** (chars / 5) / 1 minute, for a single one-second window. */
export function wpmForSecond(chars: number): number {
  return chars / WPM_WORD_LENGTH / (1 / SECONDS_PER_MINUTE);
}

/** (correct / 5) / elapsed minutes. */
export function wpmFromElapsed(correctChars: number, elapsedMs: number): number {
  const minutes = Math.max(elapsedMs, 1) / 60000;
  return correctChars / WPM_WORD_LENGTH / minutes;
}

/** (all typed / 5) / elapsed minutes. */
export function rawWpmFromElapsed(typedChars: number, elapsedMs: number): number {
  const minutes = Math.max(elapsedMs, 1) / 60000;
  return typedChars / WPM_WORD_LENGTH / minutes;
}

/** correct keystrokes / total keystrokes * 100. */
export function accuracyFromCounts(correct: number, typed: number): number {
  if (typed <= 0) return 0;
  return (correct / typed) * 100;
}

/** Coefficient of variation: standard deviation / mean. */
export function coefficientOfVariation(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean === 0) return 0;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance) / mean;
}

/**
 * Consistency = 100 - (coefficient of variation of per-second WPM * 100).
 *
 * Per the spec this uses per-second WPM values. Fewer than two seconds of data
 * has no variance to measure, so it returns 100.
 */
export function consistencyFromSamples(samples: SecondSample[]): number {
  if (samples.length < 2) return 100;
  const values = samples.map((s) => wpmForSecond(s.correct));
  return clampPercent(100 - coefficientOfVariation(values) * 100);
}

/**
 * A centred moving average, used for the dashed trend line.
 *
 * `window` is clamped to the sample count so short tests degrade to a flat
 * line rather than dividing by zero.
 */
export function movingAverage(values: number[], window: number): number[] {
  if (values.length === 0) return [];
  const w = Math.max(1, Math.min(Math.floor(window), values.length));
  const half = Math.floor(w / 2);

  return values.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j >= 0 && j < values.length) {
        sum += values[j];
        count += 1;
      }
    }
    return sum / count;
  });
}

export function clampPercent(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

/**
 * Collapses NaN and ±Infinity to 0.
 *
 * Result figures reach the results screen and the Recharts axes from three
 * independent places (the server response, the local snapshot and the
 * per-second tallies). A single Infinity anywhere in that chain makes Recharts
 * compute a degenerate domain and render no axes at all, which reads as a
 * frozen screen rather than as bad data. Nothing non-finite should ever reach
 * the chart, so every value is funnelled through this.
 */
export function finiteOrZero(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

/** Rounds to `dp` decimals, collapsing non-finite values to 0. */
export function roundTo(n: number, dp = 2): number {
  const safe = finiteOrZero(n);
  const factor = 10 ** dp;
  return Math.round(safe * factor) / factor;
}

/** A finite, non-negative whole number. Counts can never be negative or NaN. */
export function safeCount(n: number): number {
  return Math.max(0, Math.round(finiteOrZero(n)));
}

/** Formats milliseconds as "MM:SS" or "HH:MM:SS". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Formats a duration in seconds the way a countdown should read: "12". */
export function formatCountdown(seconds: number): string {
  return String(Math.max(0, Math.ceil(seconds)));
}

/**
 * Total session time as HH:MM:SS, always three parts.
 *
 * Distinct from `formatClock`, which drops the hour group under an hour so a
 * short countdown reads "00:09" rather than "00:00:09".
 */
export function formatSessionClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
