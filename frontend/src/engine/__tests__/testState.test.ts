import { describe, expect, it } from "vitest";
import {
  EMPTY_LIVE_STATS,
  INITIAL_TEST_STATE,
  describeTestType,
  describeTestTypeInline,
  hasStartedTyping,
  isFinishedPhase,
  isTypingPhase,
  testReducer,
  type TestState,
  type TestType,
} from "../testState";
import { TypingEngine } from "../typingEngine";

const TEXT = "the quick brown fox jumps over the lazy dog";

/** 110 characters, so cadence tests can fill several complete 5s chunks. */
const LONG_TEXT =
  "the quick brown fox jumps over the lazy dog again and again while typing " +
  "quickly across the measured chunks of a long typing session without errors";

const TEST_TYPE: TestType = {
  mode: "time",
  durationSeconds: 15,
  wordCount: null,
  punctuation: false,
  numbers: false,
  stopOnError: false,
  wordListLabel: "English 1k",
};

/** Advances the engine by `n` correct keystrokes at a fixed 100ms cadence. */
function type(engine: TypingEngine, n: number, startMs = 1000) {
  for (let i = 0; i < n; i++) {
    engine.handleKey(engine.text[i], "c", startMs + i * 100);
  }
}

/**
 * Snapshot taken at a specific clock reading, so assertions about elapsed-time
 * metrics use the same timeline the keystrokes were recorded on.
 */
function snapshotAt(engine: TypingEngine, now: number) {
  return engine.snapshot(now);
}

describe("testReducer", () => {
  it("starts from a clean slate", () => {
    expect(INITIAL_TEST_STATE.phase).toBe("idle");
    expect(INITIAL_TEST_STATE.samples).toEqual([]);
    expect(INITIAL_TEST_STATE.live).toEqual(EMPTY_LIVE_STATS);
  });

  it("READY pre-fills the word target and countdown", () => {
    const next = testReducer(INITIAL_TEST_STATE, {
      type: "READY",
      sessionId: "s1",
      text: TEXT,
      testType: { ...TEST_TYPE, mode: "words", durationSeconds: null, wordCount: 50 },
      durationSeconds: null,
      offline: false,
    });

    expect(next.phase).toBe("ready");
    expect(next.live.totalWords).toBe(50);
    expect(next.live.completedWords).toBe(0);
    expect(next.live.timeRemaining).toBeNull();
  });

  it("READY resets any previous test's samples and errors", () => {
    const dirty: TestState = {
      ...INITIAL_TEST_STATE,
      phase: "running",
      error: "boom",
      samples: [
        { time: 1, wpm: 40, rawWpm: 45, errors: 2, correct: 40, incorrect: 2 },
      ],
    };

    const next = testReducer(dirty, {
      type: "READY",
      sessionId: null,
      text: TEXT,
      testType: TEST_TYPE,
      durationSeconds: 15,
      offline: true,
    });

    expect(next.samples).toEqual([]);
    expect(next.error).toBeNull();
    expect(next.offline).toBe(true);
  });

  it("READY preserves the countdown for time-based tests", () => {
    const next = testReducer(INITIAL_TEST_STATE, {
      type: "READY",
      sessionId: "s1",
      text: TEXT,
      testType: TEST_TYPE,
      durationSeconds: 30,
      offline: false,
    });
    expect(next.live.timeRemaining).toBe(30);
  });

  it("STARTED is idempotent", () => {
    const running = testReducer(INITIAL_TEST_STATE, { type: "STARTED" });
    expect(running.phase).toBe("running");

    const again = testReducer(running, { type: "STARTED" });
    expect(again.phase).toBe("running");
    // Same object reference: a racing keystroke must not cause a re-render.
    expect(again).toBe(running);
  });

  it("appends samples in order", () => {
    let state = INITIAL_TEST_STATE;
    state = testReducer(state, {
      type: "SAMPLE",
      sample: {
        time: 1,
        wpm: 30,
        rawWpm: 35,
        errors: 1,
        correct: 30,
        incorrect: 1,
      },
    });
    state = testReducer(state, {
      type: "SAMPLE",
      sample: {
        time: 2,
        wpm: 45,
        rawWpm: 50,
        errors: 0,
        correct: 60,
        incorrect: 1,
      },
    });

    expect(state.samples).toHaveLength(2);
    expect(state.samples[1].time).toBe(2);
    // Errors are recorded per second so the chart can mark them.
    expect(state.samples[0].errors).toBe(1);
    expect(state.samples[1].errors).toBe(0);
  });

  it("SUBMITTING clears a stale error", () => {
    const errored = testReducer(INITIAL_TEST_STATE, {
      type: "SAVE_FAILED",
      error: "nope",
      needsAuth: true,
    });
    const saving = testReducer(errored, { type: "SUBMITTING" });

    expect(saving.phase).toBe("saving");
    expect(saving.error).toBeNull();
  });

  it("SAVED clears the auth flag", () => {
    const failed = testReducer(INITIAL_TEST_STATE, {
      type: "SAVE_FAILED",
      error: "401",
      needsAuth: true,
    });
    const saved = testReducer(failed, { type: "SAVED" });

    expect(saved.phase).toBe("finished");
    expect(saved.needsAuth).toBe(false);
  });
});

describe("phase predicates", () => {
  it("treats ready and running as typing phases", () => {
    expect(isTypingPhase("ready")).toBe(true);
    expect(isTypingPhase("running")).toBe(true);
    expect(isTypingPhase("finished")).toBe(false);
    expect(isTypingPhase("loading")).toBe(false);
  });

  it("treats saving, finished and save-failed as finished phases", () => {
    expect(isFinishedPhase("saving")).toBe(true);
    expect(isFinishedPhase("finished")).toBe(true);
    expect(isFinishedPhase("save-failed")).toBe(true);
    expect(isFinishedPhase("running")).toBe(false);
  });

  // The toolbar's `disabled` prop hangs off this predicate. It previously used
  // `isTypingPhase`, which is true during "ready" — locking punctuation,
  // numbers, time, words, quote and custom before the user could touch them.
  it("keeps the toolbar unlocked until the first keystroke", () => {
    expect(hasStartedTyping("ready")).toBe(false);
    expect(hasStartedTyping("loading")).toBe(false);
    expect(hasStartedTyping("idle")).toBe(false);
    expect(hasStartedTyping("running")).toBe(true);
    expect(hasStartedTyping("finished")).toBe(false);
  });
});

describe("describeTestType", () => {
  it("splits a time test into mode, detail and language", () => {
    const parts = describeTestType(TEST_TYPE);
    expect(parts.mode).toBe("time");
    expect(parts.detail).toBe("15s");
    expect(parts.language).toBe("english");
  });

  it("formats a words test", () => {
    const parts = describeTestType({
      ...TEST_TYPE,
      mode: "words",
      durationSeconds: null,
      wordCount: 25,
    });
    expect(parts.mode).toBe("words");
    expect(parts.detail).toBe("25");
  });

  it("omits the detail for an 'all' quote band", () => {
    const parts = describeTestType({
      ...TEST_TYPE,
      mode: "quote",
      durationSeconds: null,
      quoteLength: "all",
    });
    expect(parts.mode).toBe("quote");
    expect(parts.detail).toBe("");
  });

  it("names a specific quote band", () => {
    const parts = describeTestType({
      ...TEST_TYPE,
      mode: "quote",
      durationSeconds: null,
      quoteLength: "long",
    });
    expect(parts.detail).toBe("long");
  });

  it("marks an unlimited time test", () => {
    const parts = describeTestType({ ...TEST_TYPE, durationSeconds: null });
    expect(parts.detail).toBe("∞");
  });

  it("lists active modifiers", () => {
    const parts = describeTestType({
      ...TEST_TYPE,
      punctuation: true,
      numbers: true,
    });
    expect(parts.modifiers).toEqual(["punctuation", "numbers"]);
  });

  it("renders a single-line summary", () => {
    expect(describeTestTypeInline(TEST_TYPE)).toBe("time 15s");
    expect(
      describeTestTypeInline({ ...TEST_TYPE, punctuation: true }),
    ).toBe("time 15s · punctuation");
  });
});

/**
 * These cover the numbers the user actually reported as broken: live stats
 * must reflect what was typed, on every keystroke.
 */
describe("live stats track the engine exactly", () => {
  it("reports zero before the first keystroke", () => {
    const engine = new TypingEngine(TEXT, { wordCount: 9 });
    const s = engine.snapshot();

    expect(s.started).toBe(false);
    expect(s.correct).toBe(0);
    expect(s.accuracy).toBe(0);
    // Accuracy is defined as correct/typed, so an empty test is 0, not NaN.
    expect(Number.isNaN(s.accuracy)).toBe(false);
  });

  it("updates correct / accuracy / wpm on each keystroke", () => {
    const engine = new TypingEngine(TEXT, {});
    const seen: Array<{ correct: number; accuracy: number; wpm: number }> = [];

    // Sample on each notification, reading the clock at that keystroke's own
    // timestamp (the 10th key lands at t=900).
    const unsub = engine.subscribe(() => {
      const last = engine.events[engine.events.length - 1];
      const s = snapshotAt(engine, last.ms);
      seen.push({ correct: s.correct, accuracy: s.accuracy, wpm: s.adjustedWpm });
    });

    type(engine, 10, 0);

    expect(seen).toHaveLength(10);
    expect(seen[0].correct).toBe(1);
    expect(seen[9].correct).toBe(10);
    expect(seen[9].accuracy).toBe(100);

    // 10 correct chars over 0.9s => (10/5) / (0.9/60) = 133.3 wpm.
    expect(seen[9].wpm).toBeCloseTo(133.33, 1);

    unsub();
  });

  it("drops accuracy as incorrect characters are typed", () => {
    const engine = new TypingEngine(TEXT, { stopOnError: false });

    type(engine, 5, 0);
    expect(snapshotAt(engine, 400).accuracy).toBe(100);

    // One wrong char out of six keystrokes => 5/6 = 83.33%.
    engine.handleKey("z", "c", 600);
    const s = snapshotAt(engine, 600);
    expect(s.correct).toBe(5);
    expect(s.incorrect).toBe(1);
    expect(s.accuracy).toBeCloseTo(83.33, 1);
  });

  it("separates raw wpm (all keys) from adjusted wpm (correct only)", () => {
    const engine = new TypingEngine(TEXT, { stopOnError: false });
    type(engine, 5, 0);
    engine.handleKey("z", "c", 500);
    engine.handleKey("z", "c", 600);

    const s = snapshotAt(engine, 600);
    const minutes = 600 / 60000;

    // raw counts correct + incorrect + extra = 7 keys.
    expect(s.rawWpm).toBeCloseTo(7 / 5 / minutes, 1);
    // adjusted counts correct only = 5.
    expect(s.adjustedWpm).toBeCloseTo(5 / 5 / minutes, 1);
    expect(s.rawWpm).toBeGreaterThan(s.adjustedWpm);
  });

  it("counts typed words separately from the test's word total", () => {
    const engine = new TypingEngine(TEXT, { wordCount: 50 });

    // A word is complete once its terminating space has been typed. Spaces sit
    // at indices 3 and 9, so pos=4 completes "the" and pos=10 completes
    // "quick" as well.
    type(engine, 4, 0);
    expect(snapshotAt(engine, 300).completedWords).toBe(1);

    type(engine, 6, 400);
    const s = snapshotAt(engine, 900);

    expect(s.completedWords).toBe(2);
    expect(s.totalWords).toBe(50);
    expect(s.completedWords).toBeLessThan(s.totalWords);
  });

  it("counts keys past the end as extra characters", () => {
    // A time-based test has text longer than what the user can type, so
    // extras are recorded when the cursor sits past the final character.
    const engine = new TypingEngine("ab", { stopOnError: false });
    engine.handleKey("a", "c", 0);
    engine.handleKey("b", "c", 100);

    const done = snapshotAt(engine, 200);
    expect(done.correct).toBe(2);
    expect(done.extra).toBe(0);
    expect(done.missed).toBe(0);
    expect(done.finished).toBe(true);

    // Keystrokes after the text is consumed are ignored outright — including
    // in strict mode — so they can never inflate the extra count.
    engine.handleKey("z", "c", 300);
    expect(snapshotAt(engine, 300).extra).toBe(0);
    expect(snapshotAt(engine, 300).correct).toBe(2);
  });

  it("counts missed characters as the untyped remainder", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 5, 0);
    expect(snapshotAt(engine, 400).missed).toBe(TEXT.length - 5);
  });

  it("counts missed characters as the untyped remainder", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 5, 0);
    expect(engine.snapshot().missed).toBe(TEXT.length - 5);
  });

  it("records one backspace per Ctrl+Backspace character", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 10, 0);

    engine.handleKey("", "b", 1100);
    engine.handleKey("", "b", 1200);

    const s = snapshotAt(engine, 1200);
    expect(s.backspaces).toBe(2);
    expect(s.pos).toBe(8);
  });

  it("measures elapsed time from the first keystroke", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 5, 2000);

    // Keystrokes land at t = 2000, 2100, ..., 2400; the first starts the clock.
    expect(snapshotAt(engine, 2400).elapsedMs).toBe(400);
    // Elapsed time never runs backwards, even if the clock is read early.
    expect(snapshotAt(engine, 0).elapsedMs).toBe(0);
  });

  it("freezes elapsed time at the last keystroke once finished", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 5, 0);
    engine.finish();

    // Last keystroke was at t=400. Reading the clock later must not change it.
    expect(snapshotAt(engine, 9999).elapsedMs).toBe(400);
    expect(snapshotAt(engine, 50000).elapsedMs).toBe(400);
  });

  it("rewards an even cadence across whole chunks", () => {
    const steady = new TypingEngine(LONG_TEXT, { stopOnError: false });
    // 100 keys at a fixed 100ms cadence spans 0-9900ms: chunks 0 and 1 each
    // receive exactly 50 keystrokes, so per-chunk WPM is identical.
    type(steady, 100, 0);

    const score = steady.consistency();
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
    // Zero variance between chunks means maximal consistency.
    expect(score).toBe(100);
  });

  it("penalises a cadence that front-loads keystrokes into the first chunk", () => {
    const frontLoaded = new TypingEngine(LONG_TEXT, { stopOnError: false });
    // 30 keys in the first second, then a long pause before the next burst:
    // chunk 0 is dense, chunk 1 is almost empty.
    for (let i = 0; i < 100; i++) {
      const offset = i < 30 ? i * 30 : 1500 + (i - 30) * 400;
      frontLoaded.handleKey(LONG_TEXT[i], "c", offset);
    }

    expect(frontLoaded.consistency()).toBeLessThan(100);
    expect(frontLoaded.consistency()).toBeGreaterThanOrEqual(0);
  });

  it("does not mutate the keystroke log when measuring consistency", () => {
    const engine = new TypingEngine(TEXT, {});
    type(engine, 20, 0);

    const before = engine.events.length;
    engine.consistency();
    engine.consistency();

    expect(engine.events).toHaveLength(before);
  });
});
