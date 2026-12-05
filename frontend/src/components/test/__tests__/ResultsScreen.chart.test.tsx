/**
 * The results chart must render for any finished test.
 *
 * Regression cover for a crash that blanked the whole results screen:
 * `XAxis` was declared `xAxisId="seconds"` while the `Line`s left `xAxisId` at
 * Recharts' default of `0`. Recharts builds its axis map keyed by id, so the
 * Lines looked up `0`, found nothing, and threw
 *
 *   Invariant failed: Specifying a(n) xAxisId requires a corresponding
 *   xAxisId on the targeted graphical component Line
 *
 * which the results error boundary caught and showed instead of the chart.
 *
 * jsdom reports a 0x0 ResponsiveContainer, so Recharts renders nothing and the
 * crash never happens on its own. `offsetWidth`/`offsetHeight` are therefore
 * stubbed to give the chart real dimensions.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ResultsScreen from "../ResultsScreen";
import type { FallbackResult } from "../../../engine/useTypingTest";
import type { PerfSample, TestType } from "../../../engine/testState";

/* ── Give the chart a real size ──────────────────────────────── */

function stubChartSize(width = 800, height = 400) {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => height,
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => height,
  });

  // ResponsiveContainer observes its box; feed it a size on every callback.
  window.ResizeObserver = class {
    constructor(private cb: ResizeObserverCallback) {}
    observe(target: Element) {
      this.cb(
        [
          {
            target,
            contentRect: {
              width: width,
              height: height,
              top: 0,
              left: 0,
              bottom: height,
              right: width,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            },
          } as unknown as ResizeObserverEntry,
        ],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

function restoreSize() {
  for (const prop of [
    "offsetWidth",
    "offsetHeight",
    "clientWidth",
    "clientHeight",
  ] as const) {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop];
  }
}

/* ── Fixtures ────────────────────────────────────────────────── */

const local: FallbackResult = {
  wpm: 55.5,
  rawWpm: 60.25,
  accuracy: 98,
  consistency: 87.5,
  correct: 240,
  incorrect: 4,
  extra: 0,
  missed: 0,
  backspaces: 2,
  errors: 4,
  completedWords: 48,
  elapsedMs: 20000,
};

const testType: TestType = {
  mode: "time",
  durationSeconds: 15,
  wordCount: null,
  punctuation: false,
  numbers: false,
  stopOnError: false,
  wordListLabel: "English",
};

function samples(count: number, withErrors: boolean): PerfSample[] {
  return Array.from({ length: count }, (_, i) => ({
    time: i + 1,
    wpm: 50 + i * 2,
    rawWpm: 55 + i * 2,
    errors: withErrors && i === 1 ? 2 : 0,
    correct: 8,
    incorrect: withErrors && i === 1 ? 2 : 0,
  }));
}

interface RenderOptions {
  samples?: PerfSample[];
  result?: unknown;
}

function renderResults(opts: RenderOptions = {}) {
  const props = {
    result: null,
    local,
    samples: samples(10, true),
    text: "the quick brown fox jumps over",
    engine: null,
    testType,
    onNextTest: vi.fn(),
    onRestartTest: vi.fn(),
    ...opts,
  };

  return render(
    <MemoryRouter>
      <ResultsScreen {...(props as React.ComponentProps<typeof ResultsScreen>)} />
    </MemoryRouter>,
  );
}

let consoleErrors: unknown[][];
let realError: typeof console.error;
let realWarn: typeof console.warn;

beforeEach(() => {
  stubChartSize();
  localStorage.clear();
  consoleErrors = [];
  realError = console.error;
  realWarn = console.warn;
  // The invariant is reported through console.error in dev and console.warn in
  // production, so both are captured — otherwise the guard only bites in dev.
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };
  console.warn = (...args: unknown[]) => {
    consoleErrors.push(args);
  };
});

afterEach(() => {
  console.error = realError;
  console.warn = realWarn;
  restoreSize();
});

/** All captured axis-matching complaints, whatever channel reported them. */
function axisIdErrors(): unknown[][] {
  return consoleErrors.filter((args) =>
    args.some((a) => String(a).includes("requires a corresponding")),
  );
}

/* ── The crash ───────────────────────────────────────────────── */

describe("results chart", () => {
  it("renders the chart without throwing for a multi-second test", async () => {
    // A thrown render is the failure this file guards: the error boundary
    // replaced the whole results screen with a message.
    expect(() => renderResults()).not.toThrow();

    await act(async () => {
      await Promise.resolve();
    });

    // The screen itself rendered: headline figures and chart are present.
    const results = document.querySelector(".results");
    expect(results).not.toBeNull();
    expect(document.querySelector(".results-chart")).not.toBeNull();
  });

  it("does not raise the xAxisId invariant", async () => {
    renderResults();

    await act(async () => {
      await Promise.resolve();
    });

    expect(
      axisIdErrors(),
      "Recharts could not match a Line to the declared XAxis",
    ).toHaveLength(0);
  });

  it("renders a chart for a long run with error markers", async () => {
    renderResults({ samples: samples(15, true) });

    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector(".results-chart")).not.toBeNull();
    expect(axisIdErrors()).toHaveLength(0);
    // The legend reports the seconds that contained errors.
    expect(
      screen.getByText(/second.*with errors|seconds with errors/i),
    ).toBeInTheDocument();
  });

  it("renders a chart for a single-sample run", async () => {
    // The synthetic sample path: one point, no curve, dots only.
    renderResults({ samples: samples(1, false) });

    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector(".results-chart")).not.toBeNull();
    expect(axisIdErrors()).toHaveLength(0);
    expect(screen.queryByText(/too short to chart/i)).not.toBeInTheDocument();
  });

  it("renders a chart when the server supplies the result", async () => {
    renderResults({
      result: {
        status: "valid",
        reasons: [],
        result: {
          id: "r1",
          session_id: "s1",
          mode: "time",
          duration_seconds: 15,
          word_count: null,
          language: "english",
          punctuation: false,
          numbers: false,
          raw_wpm: 61,
          adjusted_wpm: 56,
          accuracy: 97,
          consistency: 85,
          correct_chars: 240,
          incorrect_chars: 4,
          extra_chars: 0,
          missed_chars: 0,
          errors: 4,
          backspaces: 2,
          total_keystrokes: 244,
          total_words: 48,
          elapsed_ms: 20000,
          started_at: "2026-01-01T00:00:00Z",
          completed_at: "2026-01-01T00:00:20Z",
          result_status: "valid",
          is_perfect: false,
          is_personal_best: false,
          created_at: "2026-01-01T00:00:20Z",
        },
        personal_best: null,
        is_new_personal_best: false,
        rank: null,
        new_achievements: [],
      },
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector(".results-chart")).not.toBeNull();
    expect(axisIdErrors()).toHaveLength(0);
  });
});
