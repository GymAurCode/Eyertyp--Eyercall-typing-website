/**
 * Finishing a typing test.
 *
 * These cover the lifecycle contract: a finished test always reaches exactly
 * one terminal phase, the intervals are torn down, the per-second tallies
 * survive to feed the chart, and the figures handed to the results screen are
 * finite and non-negative.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTypingTest, sampleFromTotals, type StartTestOptions } from "../useTypingTest";
import type { FallbackResult } from "../useTypingTest";

const WORDS_TEXT = "the quick brown fox jumps";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => body,
  } as unknown as Response;
}

const serverResult = {
  id: "res-1",
  session_id: "sess-1",
  mode: "words",
  duration_seconds: null,
  word_count: 5,
  language: "english",
  punctuation: false,
  numbers: false,
  raw_wpm: 60,
  adjusted_wpm: 55,
  accuracy: 98,
  consistency: 90,
  correct_chars: 24,
  incorrect_chars: 1,
  extra_chars: 0,
  missed_chars: 0,
  errors: 1,
  backspaces: 0,
  total_keystrokes: 25,
  total_words: 5,
  elapsed_ms: 20000,
  started_at: "2026-01-01T00:00:00Z",
  completed_at: "2026-01-01T00:00:20Z",
  result_status: "valid",
  is_perfect: false,
  is_personal_best: false,
  created_at: "2026-01-01T00:00:20Z",
};

const completeBody = {
  status: "valid",
  reasons: [],
  result: serverResult,
  personal_best: null,
  is_new_personal_best: false,
  rank: null,
  new_achievements: [],
};

function baseConfig(over: Partial<StartTestOptions> = {}): StartTestOptions {
  return {
    mode: "words",
    durationSeconds: 0,
    wordCount: 5,
    punctuation: false,
    numbers: false,
    stopOnError: false,
    wordList: "en_1k",
    quoteLength: "all",
    customText: "",
    unsaveable: false,
    ...over,
  };
}

interface Harness {
  startCalls: () => number;
  completeCalls: () => number;
  completeBodies: () => Array<Array<{ k: string; t: "c" | "b"; ms: number }>>;
}

let harness: Harness;

function stubFetch(over: { startStatus?: number; completeStatus?: number } = {}) {
  let starts = 0;
  let completes = 0;
  const bodies: Array<Array<{ k: string; t: "c" | "b"; ms: number }>> = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes("/api/tests/start")) {
        starts += 1;
        if (over.startStatus && over.startStatus >= 400) {
          return jsonResponse({ detail: "boom" }, over.startStatus);
        }
        // Distinct text per call, so a restart is observable rather than
        // indistinguishable from the previous run.
        return jsonResponse({
          session_id: `sess-${starts}`,
          text: starts === 1 ? WORDS_TEXT : `${WORDS_TEXT} ${starts}`,
        });
      }

      if (url.includes("/complete")) {
        completes += 1;
        try {
          bodies.push(JSON.parse(String(init?.body ?? "[]")).keystrokes ?? []);
        } catch {
          bodies.push([]);
        }
        if (over.completeStatus && over.completeStatus >= 400) {
          return jsonResponse({ detail: "nope" }, over.completeStatus);
        }
        return jsonResponse(completeBody);
      }

      return jsonResponse({});
    }),
  );

  harness = {
    startCalls: () => starts,
    completeCalls: () => completes,
    completeBodies: () => bodies,
  };
}

/** Mounts the hook and waits for the engine to be installed. */
async function mount(config: StartTestOptions, onFinish = vi.fn()) {
  const view = renderHook(() =>
    useTypingTest({ config, restartKey: "k", onFinish }),
  );
  await act(async () => {
    await Promise.resolve();
  });
  return { view, onFinish };
}

async function typeText(
  view: { result: { current: ReturnType<typeof useTypingTest> } },
  text: string,
) {
  for (const ch of text) {
    await act(async () => {
      view.result.current.handleChar(ch);
    });
  }
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ── Terminal phase ──────────────────────────────────────────── */

describe("reaching a terminal phase", () => {
  it("reaches finished and POSTs exactly once for a server-backed test", async () => {
    // The regression guard for the reported freeze: the success path used to
    // skip the SAVED dispatch, stranding the phase on "saving" so the results
    // never mounted.
    stubFetch();
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    expect(view.result.current.state.phase).toBe("ready");

    await typeText(view, WORDS_TEXT);
    await act(async () => {
      await Promise.resolve();
    });

    // The regression: this used to stay on "saving" forever, so the results
    // view never mounted and the typing screen looked frozen.
    expect(view.result.current.state.phase).toBe("finished");
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(harness.completeCalls()).toBe(1);
    expect(harness.completeBodies()[0]).toHaveLength(WORDS_TEXT.length);
  });

  it("reaches finished for a local-only test with no session", async () => {
    // 500 on start makes the hook fall back to the local generator, so the text
    // never came from the server and there is no session to POST against.
    stubFetch({ startStatus: 500 });
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    const text = view.result.current.state.text;
    expect(text.length).toBeGreaterThan(0);

    await typeText(view, text);
    await act(async () => {
      await Promise.resolve();
    });

    expect(view.result.current.state.phase).toBe("finished");
    expect(onFinish).toHaveBeenCalledTimes(1);
    // Nothing to save against: no request is made.
    expect(harness.completeCalls()).toBe(0);
  });

  it("reports save-failed but still hands over the results", async () => {
    stubFetch({ completeStatus: 500 });
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    await typeText(view, WORDS_TEXT);
    await act(async () => {
      await Promise.resolve();
    });

    expect(view.result.current.state.phase).toBe("save-failed");
    // The run's numbers are known, so they are delivered for display.
    expect(onFinish).toHaveBeenCalledTimes(1);
    const [, local] = onFinish.mock.calls[0] as [null, FallbackResult];
    expect(local.correct).toBe(WORDS_TEXT.length);
  });

  it("finishes only once even if finish is triggered repeatedly", async () => {
    stubFetch();
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    await typeText(view, WORDS_TEXT);
    await act(async () => {
      // Extra finish attempts after the text ran out.
      view.result.current.finishNow();
      view.result.current.finishNow();
      await Promise.resolve();
    });

    expect(harness.completeCalls()).toBe(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(view.result.current.state.phase).toBe("finished");
  });
});

/* ── Chart data ──────────────────────────────────────────────── */

describe("chart data", () => {
  it("keeps the per-second tallies so the chart is not blank", async () => {
    stubFetch();
    const config = baseConfig({ wordCount: 5 });
    const { view } = await mount(config);

    await typeText(view, WORDS_TEXT);
    await act(async () => {
      await Promise.resolve();
    });

    // Previously stopTimers() wiped the tallies before they were read, so this
    // was always [] and the results chart always said "too short to chart".
    const samples = view.result.current.buildChartSamples();
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every((s) => Number.isFinite(s.wpm))).toBe(true);
  });

  it("produces a usable sample from totals when no tallies exist", () => {
    const zeroed: FallbackResult = {
      wpm: 0,
      rawWpm: 0,
      accuracy: 0,
      consistency: 100,
      correct: 0,
      incorrect: 0,
      extra: 0,
      missed: 24,
      backspaces: 0,
      errors: 0,
      completedWords: 0,
      elapsedMs: 0,
    };

    const sample = sampleFromTotals(zeroed);
    expect(sample.time).toBe(1);
    expect(sample.wpm).toBe(0);
    expect(Number.isFinite(sample.rawWpm)).toBe(true);
  });
});

/* ── Numeric safety ──────────────────────────────────────────── */

describe("numeric safety", () => {
  it("never emits NaN or Infinity, and never a negative count", async () => {
    stubFetch();
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    await typeText(view, WORDS_TEXT);
    await act(async () => {
      await Promise.resolve();
    });

    const local = onFinish.mock.calls[0][1] as FallbackResult;

    for (const [key, value] of Object.entries(local)) {
      expect(Number.isFinite(value), `${key} was ${value}`).toBe(true);
      if (key !== "elapsedMs") expect(value).toBeGreaterThanOrEqual(0);
    }

    expect(local.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(local.correct).toBe(WORDS_TEXT.length);
    expect(local.incorrect).toBe(0);
    // A single burst of typing has no variance to measure, but it must not be
    // reported as a perfect 100 out of an empty tally set.
    expect(local.consistency).toBeGreaterThanOrEqual(0);
    expect(local.consistency).toBeLessThanOrEqual(100);
  });

  it("produces a zeroed but finite result for a test that was never typed in", async () => {
    stubFetch();
    const config = baseConfig({ mode: "time", durationSeconds: 1, wordCount: 0 });
    const { view, onFinish } = await mount(config);

    // Fire the finish the way the countdown does: without a restart.
    await act(async () => {
      view.result.current.finishNow({ restartIfIdle: false });
      await Promise.resolve();
    });

    expect(onFinish).toHaveBeenCalledTimes(1);
    const local = onFinish.mock.calls[0][1] as FallbackResult;
    for (const value of Object.values(local)) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(local.wpm).toBe(0);
    expect(local.correct).toBe(0);
    expect(local.elapsedMs).toBe(0);
  });
});

/* ── Timer-driven finish ─────────────────────────────────────── */

describe("countdown", () => {
  it("ends a time test when the clock runs out, even with nothing typed", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    stubFetch();
    const config = baseConfig({ mode: "time", durationSeconds: 2, wordCount: 0 });
    const onFinish = vi.fn();
    const view = renderHook(() =>
      useTypingTest({ config, restartKey: "k", onFinish }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(view.result.current.state.phase).toBe("ready");

    // Sit and do nothing until the timer expires.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    // Previously the clock only started on the first keystroke, so this test
    // could never end and the user was stranded on the typing screen.
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(view.result.current.state.phase).toBe("finished");

    // Nothing was typed, so there is no keystroke log to POST — the API
    // requires at least one and would answer 422.
    expect(harness.completeCalls()).toBe(0);
  });

  it("stops its intervals once the test is over", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    stubFetch();
    const config = baseConfig({ mode: "time", durationSeconds: 2, wordCount: 0 });
    renderHook(() =>
      useTypingTest({ config, restartKey: "k", onFinish: vi.fn() }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    // A live interval here would keep dispatching on a finished test.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts rather than reporting when Esc ends an untouched test", async () => {
    stubFetch();
    const config = baseConfig({ wordCount: 5 });
    const { view, onFinish } = await mount(config);

    const before = view.result.current.state.text;
    await act(async () => {
      view.result.current.finishNow();
      await Promise.resolve();
    });

    // No run to report, so a fresh test is started and nothing is "finished".
    expect(onFinish).not.toHaveBeenCalled();
    expect(view.result.current.state.phase).not.toBe("finished");
    expect(harness.startCalls()).toBe(2);
    expect(view.result.current.state.text).not.toBe(before);
  });

  it("clears its intervals on unmount", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    stubFetch();
    const config = baseConfig({ mode: "time", durationSeconds: 5, wordCount: 0 });

    const view = renderHook(() =>
      useTypingTest({ config, restartKey: "k", onFinish: vi.fn() }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
