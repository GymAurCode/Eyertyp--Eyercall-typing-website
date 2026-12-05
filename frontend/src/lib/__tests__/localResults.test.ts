import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLocalResults,
  readLocalResults,
  saveLocalResult,
  type LocalResult,
} from "../localResults";

function result(overrides: Partial<LocalResult> = {}): LocalResult {
  return {
    createdAt: new Date().toISOString(),
    wpm: 80,
    rawWpm: 95,
    accuracy: 96.5,
    consistency: 88,
    mode: "time",
    durationSeconds: 30,
    wordCount: null,
    punctuation: false,
    numbers: false,
    elapsedMs: 30000,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  clearLocalResults();
});

describe("saveLocalResult", () => {
  it("stores a result", () => {
    saveLocalResult(result());
    expect(readLocalResults()).toHaveLength(1);
  });

  it("stores the newest first", () => {
    saveLocalResult(result({ wpm: 10 }));
    saveLocalResult(result({ wpm: 20 }));
    saveLocalResult(result({ wpm: 30 }));

    expect(readLocalResults().map((r) => r.wpm)).toEqual([30, 20, 10]);
  });

  it("keeps every field needed by the Statistics page", () => {
    const r = result({ mode: "words", wordCount: 25, durationSeconds: null });
    saveLocalResult(r);

    const stored = readLocalResults()[0];
    expect(stored.wpm).toBe(80);
    expect(stored.rawWpm).toBe(95);
    expect(stored.accuracy).toBe(96.5);
    expect(stored.consistency).toBe(88);
    expect(stored.mode).toBe("words");
    expect(stored.wordCount).toBe(25);
    expect(stored.createdAt).toBeTruthy();
  });

  it("caps the stored history so storage cannot grow without bound", () => {
    // 250 writes is above the 200 cap.
    for (let i = 0; i < 250; i++) saveLocalResult(result({ wpm: i }));

    const stored = readLocalResults();
    expect(stored.length).toBeLessThanOrEqual(200);
    // The cap drops the oldest, so the highest wpm survives.
    expect(stored[0].wpm).toBe(249);
  });
});

describe("readLocalResults", () => {
  it("returns an empty array when nothing is stored", () => {
    expect(readLocalResults()).toEqual([]);
  });

  it("survives corrupt JSON", () => {
    localStorage.setItem("typeforge.local_results", "{not json");
    expect(readLocalResults()).toEqual([]);
  });

  it("ignores a non-array payload", () => {
    localStorage.setItem("typeforge.local_results", '{"a":1}');
    expect(readLocalResults()).toEqual([]);
  });

  it("drops entries that are missing required fields", () => {
    localStorage.setItem(
      "typeforge.local_results",
      JSON.stringify([{ wpm: 10 }, result()]),
    );

    const stored = readLocalResults();
    expect(stored).toHaveLength(1);
    expect(stored[0].wpm).toBe(80);
  });
});

describe("clearLocalResults", () => {
  it("removes everything", () => {
    saveLocalResult(result());
    clearLocalResults();
    expect(readLocalResults()).toEqual([]);
  });

  it("is safe to call when empty", () => {
    expect(() => clearLocalResults()).not.toThrow();
  });
});
