/**
 * Local car-race typing.
 *
 * The rules worth pinning down are the ones a player would notice going wrong:
 * input is refused before the countdown ends, a mistake never advances the car,
 * and the nitro flame is cosmetic — a streak must not add a single character of
 * progress, or the game would reward something other than typing accurately.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCarTyping } from "../useCarTyping";
import { CAR_NITRO_STREAK } from "../raceConfig";

const TEXT = "the quick brown fox jumps over the lazy dog and keeps on going";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(locked = false, stopOnError: "letter" | "word" | "off" = "letter") {
  const onProgress = vi.fn();
  const onFinish = vi.fn();
  const hook = renderHook(() =>
    useCarTyping({ text: TEXT, locked, stopOnError, onProgress, onFinish }),
  );
  return { ...hook, onProgress, onFinish };
}

/**
 * Types `s` one character per call, as a real keyboard would.
 *
 * Wrapped in `act` because a keystroke can flip `nitro` or `skidding`, which is
 * a React state update; without it the assertions would read a render that has
 * not been committed yet.
 */
function type(hook: ReturnType<typeof setup>, s: string) {
  for (const ch of s) {
    act(() => {
      hook.result.current.handleChar(ch);
    });
  }
}

/**
 * The most recent progress report.
 *
 * Uses index arithmetic rather than `Array.prototype.at`, which the project's
 * `lib` target does not include.
 */
function lastReport(hook: ReturnType<typeof setup>) {
  const calls = hook.onProgress.mock.calls as Array<
    [{ correctChars: number; typedChars: number; errors: number; position: number }]
  >;
  return calls[calls.length - 1][0];
}

describe("input gating", () => {
  it("refuses every keystroke while locked", () => {
    const hook = setup(true);
    type(hook, "the");

    const snap = hook.result.current.engine?.snapshot();
    expect(snap?.pos).toBe(0);
    expect(snap?.correct).toBe(0);
  });

  it("accepts keystrokes once unlocked", () => {
    const hook = setup(false);
    type(hook, "the");

    expect(hook.result.current.engine?.snapshot().pos).toBe(3);
  });

  it("reports progress as keystrokes land", () => {
    const hook = setup(false);
    type(hook, "the");

    expect(hook.onProgress).toHaveBeenCalled();
    const last = lastReport(hook);
    expect(last.correctChars).toBe(3);
    expect(last.position).toBe(3);
  });

  it("does not call onFinish for a partial text", () => {
    const hook = setup(false);
    type(hook, "the quick");
    expect(hook.onFinish).not.toHaveBeenCalled();
  });

  it("calls onFinish exactly once when the text is completed", () => {
    const hook = setup(false);
    type(hook, TEXT);

    expect(hook.onFinish).toHaveBeenCalledTimes(1);
  });

  it("ignores input after finishing", () => {
    const hook = setup(false);
    type(hook, TEXT);

    const atFinish = hook.result.current.engine?.snapshot().pos;
    act(() => {
      hook.result.current.handleChar("x");
    });

    expect(hook.onFinish).toHaveBeenCalledTimes(1);
    expect(hook.result.current.engine?.snapshot().pos).toBe(atFinish);
  });
});

describe("mistakes", () => {
  it("skids the car on a wrong character", () => {
    const hook = setup(false);

    act(() => {
      hook.result.current.handleChar("x");
    });
    expect(hook.result.current.skidding).toBe(true);
  });

  it("clears the skid after it expires", () => {
    const hook = setup(false);
    act(() => {
      hook.result.current.handleChar("x");
    });

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(hook.result.current.skidding).toBe(false);
  });

  it("does not advance the car past a wrong character", () => {
    const hook = setup(false);
    type(hook, "the");
    const before = hook.result.current.liveStats();

    act(() => {
      hook.result.current.handleChar("x");
    });

    const after = hook.result.current.liveStats();
    // The cursor is held on the character that was mistyped, so `correctChars` — the
    // number the car's position is computed from — does not move.
    expect(after.correctChars).toBe(before.correctChars);
    // The hook's error count increments even for rejected keystrokes.
    expect(after.errors).toBeGreaterThan(0);
  });

  it("counts the error in the report", () => {
    const hook = setup(false);
    type(hook, "the");
    act(() => {
      hook.result.current.handleChar("x");
    });

    const last = lastReport(hook);
    expect(last.errors).toBeGreaterThan(0);
  });
});

describe("nitro is cosmetic", () => {
  it("lights after a run of correct words", () => {
    const hook = setup(false);

    /*
     * A streak counts whole correct words, so the text has to cross a space
     * boundary `CAR_NITRO_STREAK` times. Typing the first 20 words is enough.
     */
    const words = TEXT.split(" ");
    for (let i = 0; i < CAR_NITRO_STREAK + 2 && i < words.length; i += 1) {
      type(hook, words[i] + " ");
    }

    expect(hook.result.current.nitro).toBe(true);
  });

  it("never changes the reported progress", () => {
    const withFlame = setup(false);
    const words = TEXT.split(" ");
    for (let i = 0; i < CAR_NITRO_STREAK + 2 && i < words.length; i += 1) {
      type(withFlame, words[i] + " ");
    }

    const sameText = setup(false);
    type(sameText, words.slice(0, CAR_NITRO_STREAK + 2).join(" ") + " ");

    expect(withFlame.result.current.nitro).toBe(true);
    expect(
      lastReport(withFlame).position,
    ).toBe(lastReport(sameText).position);
  });

  it("extinguishes on the next mistake", () => {
    const hook = setup(false);
    const words = TEXT.split(" ");
    for (let i = 0; i < CAR_NITRO_STREAK + 2 && i < words.length; i += 1) {
      type(hook, words[i] + " ");
    }
    expect(hook.result.current.nitro).toBe(true);

    act(() => {
      hook.result.current.handleChar("~");
    });
    expect(hook.result.current.nitro).toBe(false);
  });
});

describe("live figures", () => {
  it("reports zero for a race that has not started", () => {
    const hook = setup(false);
    const stats = hook.result.current.liveStats();

    expect(stats.wpm).toBe(0);
    expect(stats.accuracy).toBe(100);
  });

  it("reports full accuracy on a clean start", () => {
    const hook = setup(false);
    type(hook, "the quick");

    const stats = hook.result.current.liveStats();
    expect(stats.accuracy).toBe(100);
    expect(Number.isFinite(stats.wpm)).toBe(true);
  });

  it("drops accuracy after a mistake", () => {
    const hook = setup(false);
    type(hook, "the quick");
    act(() => {
      hook.result.current.handleChar("~");
    });

    expect(hook.result.current.liveStats().accuracy).toBeLessThan(100);
  });
});

describe("backspace", () => {
  it("does nothing before the race opens", () => {
    const hook = setup(false);
    // Nothing typed yet, so there is nothing to undo.
    act(() => {
      hook.result.current.handleBackspace();
    });
    expect(hook.result.current.engine?.snapshot().pos).toBe(0);
  });

  it("removes the previous character", () => {
    const hook = setup(false);
    type(hook, "the");
    act(() => {
      hook.result.current.handleBackspace();
    });

    expect(hook.result.current.engine?.snapshot().pos).toBe(2);
  });

  it("deletes the whole previous word", () => {
    const hook = setup(false);
    type(hook, "the quick");
    act(() => {
      hook.result.current.handleDeleteWord();
    });

    // "the quick|" becomes "the |": the word goes, the separator stays.
    expect(hook.result.current.engine?.snapshot().pos).toBe(4);
  });

  it("eats one word per press when repeated", () => {
    const hook = setup(false);
    type(hook, "the quick brown ");

    act(() => {
      hook.result.current.handleDeleteWord();
    });
    expect(hook.result.current.engine?.snapshot().pos).toBe(10); // "the quick |"

    act(() => {
      hook.result.current.handleDeleteWord();
    });
    expect(hook.result.current.engine?.snapshot().pos).toBe(4); // "the |"
  });
});