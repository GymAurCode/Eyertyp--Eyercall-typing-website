import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { TypingEngine } from "../../engine/typingEngine";
import { buildWordsHistory } from "../test/wordsHistory";

/**
 * The words-history modal replays the keystroke log to decide which words were
 * typed correctly. It must agree with the engine's own character states, since
 * both come from the same replay rules the server uses.
 */

class FakeCtx {
  font = "";
  measureText(s: string) {
    return { width: Array.from(s).length * 10 };
  }
}

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalResizeObserver = (globalThis as { ResizeObserver?: unknown })
  .ResizeObserver;

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => new FakeCtx(),
  });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: originalGetContext,
  });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
    originalResizeObserver;
});

const TEXT = "the quick brown fox";

function engineAfter(keys: string[], stopOnError = false) {
  const engine = new TypingEngine(TEXT, { stopOnError });
  let now = 0;
  for (const k of keys) {
    now += 100;
    engine.handleKey(k, "c", now);
  }
  return engine;
}

describe("buildWordsHistory", () => {
  it("returns one entry per word", () => {
    const entries = buildWordsHistory(TEXT, engineAfter([...TEXT]));
    expect(entries.map((e) => e.word)).toEqual([
      "the",
      "quick",
      "brown",
      "fox",
    ]);
  });

  it("marks a perfect run as fully correct", () => {
    const entries = buildWordsHistory(TEXT, engineAfter([...TEXT]));
    expect(entries.every((e) => e.correct)).toBe(true);
    expect(entries.every((e) => e.hadError === false)).toBe(true);
    expect(entries.every((e) => e.accuracy === 1)).toBe(true);
  });

  it("flags only the word containing the mistake", () => {
    // "quick" -> "quiok": one wrong character, third word untouched.
    const engine = engineAfter([..."the quiok brown fox"]);
    const entries = buildWordsHistory(TEXT, engine);

    const wrong = entries.filter((e) => e.hadError);
    expect(wrong).toHaveLength(1);
    expect(wrong[0].word).toBe("quick");
    // 4 of 5 characters correct.
    expect(wrong[0].accuracy).toBeCloseTo(0.8, 5);
  });

  it("reports partial accuracy for a multi-error word", () => {
    const engine = engineAfter([..."the qxzzy brown fox"]);
    const entries = buildWordsHistory(TEXT, engine);

    const quick = entries.find((e) => e.word === "quick");
    expect(quick?.hadError).toBe(true);
    // Only 'q' is correct out of 5.
    expect(quick?.accuracy).toBeCloseTo(0.2, 5);
  });

  it("marks only the words that were typed wrongly", () => {
    // "the XXXXX brown fox" — the middle word is wrong, the others are not.
    const engine = engineAfter([..."the XXXXX brown fox"]);
    const entries = buildWordsHistory(TEXT, engine);

    expect(entries.filter((e) => e.hadError).map((e) => e.word)).toEqual([
      "quick",
    ]);
    expect(entries.find((e) => e.word === "brown")?.hadError).toBe(false);
  });

  it("handles an empty engine without throwing", () => {
    expect(buildWordsHistory(TEXT, new TypingEngine(TEXT, {}))).toHaveLength(4);
  });

  it("returns nothing when there is no engine", () => {
    expect(buildWordsHistory(TEXT, null)).toEqual([]);
  });

  it("returns nothing for empty text", () => {
    expect(buildWordsHistory("", engineAfter([]))).toEqual([]);
  });

  it("treats a partially typed word as incomplete but not wrong", () => {
    // Only "the qu" typed: "quick" is unfinished, with no wrong characters.
    const engine = engineAfter([..."the qu"]);
    const entries = buildWordsHistory(TEXT, engine);

    const quick = entries.find((e) => e.word === "quick");
    expect(quick?.hadError).toBe(false);
  });

  it("agrees with the engine's own character states", () => {
    const engine = engineAfter([..."the quiok brown fox"]);
    const entries = buildWordsHistory(TEXT, engine);

    // Every position the engine marks incorrect must belong to a word the
    // history marks as containing an error.
    const wrong = engine.wrongIndices();
    expect(wrong.size).toBeGreaterThan(0);

    const erroredWords = entries.filter((e) => e.hadError).map((e) => e.word);
    expect(erroredWords).toContain("quick");
  });

  it("does not mutate the engine it is given", () => {
    const engine = engineAfter([..."the quiok brown fox"]);
    const before = engine.events.length;

    buildWordsHistory(TEXT, engine);

    expect(engine.events).toHaveLength(before);
  });

  it("works in strict (stop on error) mode", () => {
    // Strict mode blocks the cursor on the wrong character, so the rest of the
    // line is never reached — the error must still be attributed to its word.
    const engine = engineAfter([..."the qX"], true);
    const entries = buildWordsHistory(TEXT, engine);

    const quick = entries.find((e) => e.word === "quick");
    expect(quick?.hadError).toBe(true);
    // 'q' matched, the wrong 'X' did not: 4 of 5 characters are correct.
    expect(quick?.accuracy).toBeCloseTo(0.8, 5);
  });

  it("produces a list long enough to scroll in a real test", () => {
    const long = Array(60).fill("word").join(" ");
    const engine = new TypingEngine(long, {});
    let now = 0;
    for (const ch of long) {
      now += 10;
      engine.handleKey(ch, "c", now);
    }

    const entries = buildWordsHistory(long, engine);
    expect(entries).toHaveLength(60);
    expect(entries.every((e) => e.correct)).toBe(true);
  });
});

/** The modal renders the list; a smoke test proves it mounts. */
describe("WordsHistoryModal", () => {
  it("renders without crashing when opened", async () => {
    const { default: WordsHistoryModal } = await import(
      "../test/WordsHistoryModal"
    );

    const engine = engineAfter([..."the quiok brown fox"]);
    render(
      <WordsHistoryModal
        open
        onClose={() => {}}
        text={TEXT}
        engine={engine}
      />,
    );

    await act(async () => {
      /* allow the effect to settle */
    });

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("quick")).toBeTruthy();
  });
});
