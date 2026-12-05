import { describe, expect, it } from "vitest";
import { TypingEngine } from "../typingEngine";

function run(engine: TypingEngine, keys: Array<string | { key: string; backspace: true }>) {
  let now = 0;
  for (const k of keys) {
    now += 100;
    if (typeof k === "string") engine.handleKey(k, "c", now);
    else engine.handleKey("", "b", now);
  }
}

describe("TypingEngine", () => {
  it("counts a perfect run correctly", () => {
    const text = "the quick brown fox";
    const engine = new TypingEngine(text, { stopOnError: true });
    run(engine, [...text]);
    engine.finish();
    // 19 chars at 2280ms => (19/5) / (2280/60000) = 100 wpm
    const m = engine.metrics(2280);
    expect(m.correct).toBe(text.length);
    expect(m.incorrect).toBe(0);
    expect(m.accuracy).toBe(100);
    expect(m.errors).toBe(0);
    expect(m.rawWpm).toBeCloseTo(100, 0);
  });

  it("starts timer on first printable keystroke", () => {
    const engine = new TypingEngine("abc", {});
    expect(engine.started).toBe(false);
    engine.handleKey("a", "c", 1000);
    expect(engine.started).toBe(true);
    expect(engine.events[0].ms).toBe(0);
  });

  it("ignores backspace before start", () => {
    const engine = new TypingEngine("abc", {});
    engine.handleKey("", "b", 500);
    expect(engine.events.length).toBe(0);
  });

  it("strict mode: repeated wrong presses count once", () => {
    const engine = new TypingEngine("aaa", { stopOnError: true });
    run(engine, ["z", "z", "z"]);
    const m = engine.metrics(1000);
    expect(m.errors).toBe(1);
    expect(m.incorrect).toBe(1);
    expect(m.correct).toBe(0);
    expect(m.accuracy).toBe(0);
  });

  it("strict mode: multiple errors at distinct positions", () => {
    const engine = new TypingEngine("abc", { stopOnError: true });
    run(engine, ["x", "a", "y", "b", "z"]);
    const m = engine.metrics(1000);
    expect(m.errors).toBe(3);
    expect(m.incorrect).toBe(3);
    expect(m.correct).toBe(2);
  });

  it("strict mode: backspace removes an error", () => {
    const engine = new TypingEngine("ab", { stopOnError: true });
    run(engine, ["x", { key: "", backspace: true }, "a"]);
    const m = engine.metrics(500);
    expect(m.incorrect).toBe(0);
    expect(m.backspaces).toBe(1);
    expect(m.correct).toBe(1);
  });

  it("strict mode: typing correct char fixes error", () => {
    const engine = new TypingEngine("ab", { stopOnError: true });
    run(engine, ["x", "a"]);
    const m = engine.metrics(300);
    expect(m.correct).toBe(1);
    expect(m.incorrect).toBe(1);
    expect(m.errors).toBe(1);
  });

  it("permissive mode: cursor advances through errors", () => {
    const engine = new TypingEngine("abc", { stopOnError: false });
    run(engine, ["x", "y", "z"]);
    const m = engine.metrics(1000);
    expect(m.errors).toBe(3);
    expect(m.incorrect).toBe(3);
    expect(m.pos).toBe(3);
    expect(engine.finished).toBe(true);
  });

  it("permissive mode: backspace moves cursor back", () => {
    const engine = new TypingEngine("ab", { stopOnError: false });
    run(engine, ["x", { key: "", backspace: true }, "a"]);
    const m = engine.metrics(500);
    expect(m.backspaces).toBe(1);
    expect(m.incorrect).toBe(1);
    expect(m.correct).toBe(1);
  });

  it("ignores keystrokes after the test finishes", () => {
    const engine = new TypingEngine("ab", {});
    run(engine, ["a", "b", "c", "d"]);
    const m = engine.metrics(500);
    expect(m.extra).toBe(0);
    expect(m.correct).toBe(2);
    expect(engine.events.length).toBe(2);
    expect(engine.finished).toBe(true);
  });

  it("charState reflects errors in strict mode", () => {
    const engine = new TypingEngine("ab", { stopOnError: true });
    run(engine, ["x"]);
    // cursor is blocked on the error, which renders as incorrect
    expect(engine.charState(0)).toBe("incorrect");
    expect(engine.charState(1)).toBe("pending");
    expect(engine.snapshot().pos).toBe(0);
  });

  it("permissive mode: wrong characters render incorrect immediately", () => {
    const engine = new TypingEngine("ab", { stopOnError: false });
    run(engine, ["x"]);
    expect(engine.charState(0)).toBe("incorrect");
    expect(engine.charState(1)).toBe("current");
    run(engine, ["y"]);
    expect(engine.charState(0)).toBe("incorrect");
    expect(engine.charState(1)).toBe("incorrect");
  });

  it("permissive mode: multiple consecutive errors all render red", () => {
    const engine = new TypingEngine("the quick", { stopOnError: false });
    run(engine, [..."the q"]);
    expect(engine.charState(0)).toBe("correct");
    expect(engine.charState(1)).toBe("correct");
    expect(engine.charState(4)).toBe("correct");
    expect(engine.charState(5)).toBe("current");
    run(engine, ["x", "x"]);
    expect(engine.charState(5)).toBe("incorrect");
    expect(engine.charState(6)).toBe("incorrect");
    expect(engine.charState(7)).toBe("current");
    expect(engine.charState(8)).toBe("pending");
  });

  it("permissive mode: backspace reverts the character state", () => {
    const engine = new TypingEngine("ab", { stopOnError: false });
    run(engine, ["x"]);
    expect(engine.charState(0)).toBe("incorrect");
    run(engine, [{ key: "", backspace: true }]);
    // reverts to the current (editable) position, no longer incorrect
    expect(engine.charState(0)).toBe("current");
    run(engine, ["a"]);
    expect(engine.charState(0)).toBe("correct");
    expect(engine.charState(1)).toBe("current");
  });

  it("permissive mode: correcting a wrong char turns it green", () => {
    const engine = new TypingEngine("the quick brown", { stopOnError: false });
    run(engine, [..."thq"]); // q is wrong for 'e'
    expect(engine.charState(2)).toBe("incorrect");
    run(engine, [{ key: "", backspace: true }]);
    run(engine, ["e"]);
    expect(engine.charState(2)).toBe("correct");
  });

  it("strict mode: typing the correct char turns the error green", () => {
    const engine = new TypingEngine("ab", { stopOnError: true });
    run(engine, ["x"]);
    expect(engine.charState(0)).toBe("incorrect");
    run(engine, ["a"]);
    expect(engine.charState(0)).toBe("correct");
    expect(engine.charState(1)).toBe("current");
  });

  it("marks finished when text fully typed", () => {
    const engine = new TypingEngine("hi", {});
    run(engine, ["h", "i"]);
    expect(engine.finished).toBe(true);
  });

  it("subscribers are notified on keystrokes", () => {
    const engine = new TypingEngine("hi", {});
    let calls = 0;
    const unsub = engine.subscribe(() => calls++);
    engine.handleKey("h", "c", 100);
    expect(calls).toBe(1);
    unsub();
    engine.handleKey("i", "c", 200);
    expect(calls).toBe(1);
  });

  it("counts completed words like the server", () => {
    const engine = new TypingEngine("one two three", { stopOnError: true });
    run(engine, [..."one"]);
    expect(engine.metrics(3000).totalWords).toBe(1);
    run(engine, [..." "]);
    run(engine, [..."two"]);
    run(engine, [..." "]);
    run(engine, [..."three"]);
    expect(engine.metrics(3000).totalWords).toBe(3);
  });
});
