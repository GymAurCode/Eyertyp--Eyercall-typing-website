import { describe, expect, it } from "vitest";
import {
  accuracyFromCounts,
  clampPercent,
  coefficientOfVariation,
  consistencyFromSamples,
  formatClock,
  formatCountdown,
  formatSessionClock,
  movingAverage,
  rawWpmFromElapsed,
  wpmForSecond,
  wpmFromElapsed,
  type SecondSample,
} from "../metrics";

/**
 * These pin the formulas from the spec:
 *   WPM    = (correct characters / 5) / elapsed minutes
 *   Raw    = (all typed characters / 5) / elapsed minutes
 *   Acc    = correct keystrokes / total keystrokes x 100
 *   Consist= 100 - CV(per-second WPM) x 100
 */

function sample(second: number, correct: number, incorrect = 0): SecondSample {
  return { second, correct, incorrect, typed: correct + incorrect };
}

describe("wpmFromElapsed", () => {
  it("matches the spec formula for a known input", () => {
    // 250 correct chars over exactly 60s => (250/5) / 1 = 50 wpm.
    expect(wpmFromElapsed(250, 60_000)).toBeCloseTo(50, 6);
  });

  it("scales with elapsed time", () => {
    // Same chars in half the time is double the speed.
    expect(wpmFromElapsed(250, 30_000)).toBeCloseTo(100, 6);
  });

  it("returns 0 for no characters", () => {
    expect(wpmFromElapsed(0, 60_000)).toBe(0);
  });

  it("never divides by zero at t=0", () => {
    // Before the first keystroke elapsed is 0; must be 0, not Infinity/NaN.
    const wpm = wpmFromElapsed(0, 0);
    expect(wpm).toBe(0);
    expect(Number.isFinite(wpm)).toBe(true);
  });

  it("stays finite for a very short first keystroke", () => {
    const wpm = wpmFromElapsed(1, 1);
    expect(Number.isFinite(wpm)).toBe(true);
    expect(wpm).toBeGreaterThan(0);
  });
});

describe("rawWpmFromElapsed", () => {
  it("counts every typed character, not just correct ones", () => {
    // 7 typed of which 5 correct, over one minute:
    //   raw = 7/5 / 1min = 1.4 wpm
    //   corrected = 5/5 / 1min = 1.0 wpm
    expect(rawWpmFromElapsed(7, 60_000)).toBeCloseTo(1.4, 6);
    expect(wpmFromElapsed(5, 60_000)).toBeCloseTo(1.0, 6);
  });

  it("reaches ~60 wpm for 5 correct chars in one second", () => {
    expect(rawWpmFromElapsed(5, 1000)).toBeCloseTo(60, 6);
  });

  it("always exceeds or equals the corrected WPM", () => {
    const correct = 120;
    const typed = 137;
    expect(rawWpmFromElapsed(typed, 45_000)).toBeGreaterThan(
      wpmFromElapsed(correct, 45_000),
    );
  });
});

describe("accuracyFromCounts", () => {
  it("is 100 for a perfect run", () => {
    expect(accuracyFromCounts(50, 50)).toBe(100);
  });

  it("computes correct / total x 100", () => {
    expect(accuracyFromCounts(9, 10)).toBeCloseTo(90, 6);
    expect(accuracyFromCounts(2, 3)).toBeCloseTo(66.666, 2);
  });

  it("is 0 rather than NaN before the first keystroke", () => {
    const acc = accuracyFromCounts(0, 0);
    expect(acc).toBe(0);
    expect(Number.isNaN(acc)).toBe(false);
  });

  it("is bounded to 0-100 even if counts are inconsistent", () => {
    expect(accuracyFromCounts(10, 5)).toBe(200);
    expect(clampPercent(accuracyFromCounts(10, 5))).toBe(100);
    expect(clampPercent(accuracyFromCounts(-5, 5))).toBe(0);
  });
});

describe("wpmForSecond", () => {
  it("computes a one-second window", () => {
    // 5 chars in one second = 60 wpm.
    expect(wpmForSecond(5)).toBeCloseTo(60, 6);
    expect(wpmForSecond(0)).toBe(0);
  });
});

describe("coefficientOfVariation", () => {
  it("is 0 for identical values", () => {
    expect(coefficientOfVariation([60, 60, 60, 60])).toBeCloseTo(0, 6);
  });

  it("is 1 for values with equal spread and mean", () => {
    // [0, 2]: mean 1, sd 1 => CV 1.
    expect(coefficientOfVariation([0, 2])).toBeCloseTo(1, 6);
  });

  it("grows as values spread out", () => {
    const steady = coefficientOfVariation([60, 61, 59, 60]);
    const erratic = coefficientOfVariation([10, 90, 20, 110]);
    expect(erratic).toBeGreaterThan(steady);
  });

  it("returns 0 for empty input and for a zero mean", () => {
    expect(coefficientOfVariation([])).toBe(0);
    expect(coefficientOfVariation([0, 0, 0])).toBe(0);
  });
});

describe("consistencyFromSamples", () => {
  it("returns 100 when there is not enough data to measure variance", () => {
    expect(consistencyFromSamples([])).toBe(100);
    expect(consistencyFromSamples([sample(1, 60)])).toBe(100);
  });

  it("returns 100 for a perfectly steady cadence", () => {
    const samples = [sample(1, 60), sample(2, 60), sample(3, 60), sample(4, 60)];
    expect(consistencyFromSamples(samples)).toBeCloseTo(100, 6);
  });

  it("drops as the cadence gets more uneven", () => {
    const steady = [sample(1, 60), sample(2, 60), sample(3, 60), sample(4, 60)];
    const uneven = [sample(1, 20), sample(2, 100), sample(3, 30), sample(4, 90)];
    expect(consistencyFromSamples(uneven)).toBeLessThan(
      consistencyFromSamples(steady),
    );
  });

  it("matches 100 - CV x 100 exactly", () => {
    const samples = [sample(1, 30), sample(2, 60), sample(3, 90)];
    const values = samples.map((s) => wpmForSecond(s.correct));
    const expected = 100 - coefficientOfVariation(values) * 100;
    expect(consistencyFromSamples(samples)).toBeCloseTo(expected, 6);
  });

  it("is always within 0-100", () => {
    const wild = [
      sample(1, 1),
      sample(2, 200),
      sample(3, 3),
      sample(4, 150),
    ];
    const value = consistencyFromSamples(wild);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(100);
  });

  it("ignores errors when measuring speed", () => {
    // Consistency is about rhythm, not correctness: the same characters typed
    // with extra errors should score the same.
    const clean = [sample(1, 60), sample(2, 60)];
    const noisy = [sample(1, 60, 5), sample(2, 60, 3)];
    expect(consistencyFromSamples(noisy)).toBeCloseTo(
      consistencyFromSamples(clean),
      6,
    );
  });
});

describe("movingAverage", () => {
  it("returns an empty array for no input", () => {
    expect(movingAverage([], 3)).toEqual([]);
  });

  it("leaves a constant series unchanged", () => {
    expect(movingAverage([10, 10, 10, 10], 3)).toEqual([10, 10, 10, 10]);
  });

  it("smooths a spike", () => {
    const smoothed = movingAverage([10, 100, 10], 3);
    expect(smoothed[1]).toBeLessThan(100);
    expect(smoothed[1]).toBeGreaterThan(10);
  });

  it("clamps the window to the sample count", () => {
    // A window larger than the data must not divide by zero.
    const result = movingAverage([10, 20], 99);
    expect(result).toHaveLength(2);
    expect(result.every(Number.isFinite)).toBe(true);
  });

  it("always returns the same length as the input", () => {
    for (const n of [1, 2, 5, 17]) {
      const input = Array.from({ length: n }, (_, i) => i * 3);
      expect(movingAverage(input, 5)).toHaveLength(n);
    }
  });
});

describe("formatters", () => {
  it("formats a countdown as whole seconds, rounded up", () => {
    expect(formatCountdown(30)).toBe("30");
    expect(formatCountdown(29.1)).toBe("30");
    expect(formatCountdown(0)).toBe("0");
    expect(formatCountdown(-5)).toBe("0");
  });

  it("formats a short clock as MM:SS", () => {
    expect(formatClock(9_000)).toBe("00:09");
    expect(formatClock(65_000)).toBe("01:05");
  });

  it("adds an hours group past a full hour", () => {
    expect(formatClock(3_725_000)).toBe("1:02:05");
  });

  it("never renders a negative clock", () => {
    expect(formatClock(-1000)).toBe("00:00");
    expect(formatSessionClock(-1000)).toBe("00:00:00");
  });

  it("formats the session total as a padded HH:MM:SS", () => {
    // The spec calls for "00:00:09" under the time figure.
    expect(formatSessionClock(9_000)).toBe("00:00:09");
    expect(formatSessionClock(0)).toBe("00:00:00");
    expect(formatSessionClock(65_000)).toBe("00:01:05");
    expect(formatSessionClock(3_725_000)).toBe("01:02:05");
  });
});
