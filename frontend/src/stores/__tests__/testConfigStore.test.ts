import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  isSaveableTest,
  resolveTime,
  resolveWords,
  useTestConfig,
  customTimeLabel,
  customWordsLabel,
  CUSTOM,
} from "../testConfigStore";

/**
 * The toolbar depends on this store for two things the user sees immediately:
 * the option that reads as active, and whether the test can be saved. Both are
 * pinned here so a change to one cannot silently break the other.
 *
 * Note: `getState()` returns a snapshot, so every assertion re-reads state after
 * a mutation rather than holding the old object.
 */

const cfg = () => useTestConfig.getState();
const act = () => useTestConfig.getState();

function resetStore() {
  localStorage.clear();
  useTestConfig.getState().reset();
}

beforeEach(resetStore);

describe("presets", () => {
  it("defaults to a 60 second time test with no modifiers", () => {
    const s = act();
    expect(s.mode).toBe("time");
    expect(s.resolvedTime).toBe(60);
    expect(s.punctuation).toBe(false);
    expect(s.numbers).toBe(false);
  });

  it("exposes the time presets", () => {
    act().setTimePreset(30);
    expect(cfg().resolvedTime).toBe(30);

    act().setTimePreset(120);
    expect(cfg().resolvedTime).toBe(120);
  });

  it("exposes the word presets", () => {
    act().setMode("words");
    act().setWordPreset(10);
    expect(cfg().resolvedWords).toBe(10);

    act().setWordPreset(100);
    expect(cfg().resolvedWords).toBe(100);
  });
});

describe("custom time", () => {
  it("shows the saved value on the custom button", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("45");

    expect(cfg().resolvedTime).toBe(45);
    expect(customTimeLabel(cfg())).toBe("45s");
  });

  it("treats 0 as unlimited", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("0");

    expect(cfg().resolvedTime).toBe(0);
    expect(customTimeLabel(cfg())).toBe("∞");
  });

  it("falls back to 60 when the field is blank", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("");
    expect(resolveTime(cfg())).toBe(60);
  });

  it("falls back to 60 when the field is not a number", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("abc");
    expect(resolveTime(cfg())).toBe(60);
  });

  it("clamps to the maximum of 3600", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("99999");
    expect(cfg().resolvedTime).toBe(3600);
  });

  it("hides the label while the preset is not custom", () => {
    expect(customTimeLabel(cfg())).toBeNull();
  });
});

describe("custom words", () => {
  it("shows the saved value on the custom button", () => {
    act().setMode("words");
    act().setWordPreset(CUSTOM);
    act().setCustomWords("75");

    expect(cfg().resolvedWords).toBe(75);
    expect(customWordsLabel(cfg())).toBe("75 words");
  });

  it("treats 0 as unlimited", () => {
    act().setMode("words");
    act().setWordPreset(CUSTOM);
    act().setCustomWords("0");

    expect(cfg().resolvedWords).toBe(0);
    expect(customWordsLabel(cfg())).toBe("∞");
  });

  it("clamps to the maximum of 1000", () => {
    act().setMode("words");
    act().setWordPreset(CUSTOM);
    act().setCustomWords("5000");
    expect(cfg().resolvedWords).toBe(1000);
  });

  it("falls back to 25 when blank", () => {
    act().setMode("words");
    act().setWordPreset(CUSTOM);
    act().setCustomWords("");
    expect(resolveWords(cfg())).toBe(25);
  });
});

describe("isSaveableTest", () => {
  it("accepts values inside the backend limits", () => {
    // Backend: duration_seconds le=600, word_count le=500.
    expect(isSaveableTest("time", 30, 0)).toBe(true);
    expect(isSaveableTest("time", 600, 0)).toBe(true);
    expect(isSaveableTest("words", 0, 100)).toBe(true);
    expect(isSaveableTest("words", 0, 500)).toBe(true);
  });

  it("rejects values beyond the backend limits", () => {
    expect(isSaveableTest("time", 601, 0)).toBe(false);
    expect(isSaveableTest("time", 3600, 0)).toBe(false);
    expect(isSaveableTest("words", 0, 501)).toBe(false);
    expect(isSaveableTest("words", 0, 1000)).toBe(false);
  });

  it("rejects unlimited tests, which send no duration", () => {
    expect(isSaveableTest("time", 0, 0)).toBe(false);
    expect(isSaveableTest("words", 0, 0)).toBe(false);
  });

  it("rejects quote and custom, which the API cannot store", () => {
    expect(isSaveableTest("quote", 0, 0)).toBe(false);
    expect(isSaveableTest("custom", 30, 0)).toBe(false);
  });
});

describe("unsaveable flag", () => {
  it("is false for a normal time test", () => {
    act().setMode("time");
    act().setTimePreset(30);
    expect(cfg().unsaveable).toBe(false);
  });

  it("is true for a time test over the backend limit", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("900");
    expect(cfg().unsaveable).toBe(true);
  });

  it("is true for a word test over the backend limit", () => {
    act().setMode("words");
    act().setWordPreset(CUSTOM);
    act().setCustomWords("800");
    expect(cfg().unsaveable).toBe(true);
  });

  it("is true in quote mode", () => {
    act().setMode("quote");
    expect(cfg().unsaveable).toBe(true);
  });

  it("is true in custom mode, whether or not text is used", () => {
    // The API cannot store any custom-mode test, so this stays true even after
    // the user switches back to a generated word list inside custom mode.
    act().setMode("custom");
    expect(cfg().unsaveable).toBe(true);

    act().setCustomText("hello world");
    act().setUseCustomText(true);
    expect(cfg().unsaveable).toBe(true);

    act().setUseCustomText(false);
    expect(cfg().unsaveable).toBe(true);
  });

  it("clears the text when the custom-text toggle is switched off", () => {
    act().setMode("custom");
    act().setCustomText("hello world");
    act().setUseCustomText(true);
    expect(cfg().customText).toBe("hello world");

    act().setUseCustomText(false);
    // Without this, the test would keep running the stale text while the
    // toggle read "off".
    expect(cfg().customText).toBe("");
    expect(cfg().useCustomText).toBe(false);
  });

  it("drops the custom text when leaving custom mode", () => {
    act().setMode("custom");
    act().setCustomText("hello world");
    act().setUseCustomText(true);

    act().setMode("time");
    expect(cfg().customText).toBe("");
    expect(cfg().useCustomText).toBe(false);
  });
});

describe("persistence", () => {
  it("writes the active configuration to localStorage", () => {
    act().setMode("quote");
    act().setQuoteLength("medium");

    const raw = localStorage.getItem("typeforge.testConfig");
    expect(raw).toBeTruthy();

    const parsed = JSON.parse(raw as string) as Record<string, unknown>;
    expect(parsed.mode).toBe("quote");
    expect(parsed.quoteLength).toBe("medium");
  });

  it("persists custom values so they survive a reload", () => {
    act().setTimePreset(CUSTOM);
    act().setCustomTime("45");

    const parsed = JSON.parse(
      localStorage.getItem("typeforge.testConfig") ?? "{}",
    ) as Record<string, unknown>;
    expect(parsed.timePreset).toBe(CUSTOM);
    expect(parsed.customTime).toBe("45");
  });

  it("ignores an unrecognised persisted mode", () => {
    localStorage.setItem(
      "typeforge.testConfig",
      JSON.stringify({ mode: "hyperdrive", quoteLength: "gigantic" }),
    );

    // reset() re-reads localStorage through the sanitiser, so a bad value in
    // storage cannot become the active mode.
    useTestConfig.getState().reset();
    const s = cfg();
    expect(["time", "words", "quote", "custom"]).toContain(s.mode);
    expect(["all", "short", "medium", "long"]).toContain(s.quoteLength);
  });

  it("survives corrupt storage", () => {
    localStorage.setItem("typeforge.testConfig", "{not json");
    expect(() => useTestConfig.getState().reset()).not.toThrow();
  });
});

describe("quote length", () => {
  it("stores each band", () => {
    act().setMode("quote");
    for (const band of ["all", "short", "medium", "long"] as const) {
      act().setQuoteLength(band);
      expect(cfg().quoteLength).toBe(band);
    }
  });
});

describe("modifiers", () => {
  it("toggles punctuation and numbers independently", () => {
    act().setPunctuation(true);
    expect(cfg().punctuation).toBe(true);
    expect(cfg().numbers).toBe(false);

    act().setNumbers(true);
    expect(cfg().punctuation).toBe(true);
    expect(cfg().numbers).toBe(true);
  });
});

describe("defaults", () => {
  it("restores every field on reset", () => {
    act().setMode("words");
    act().setPunctuation(true);
    act().reset();

    expect(cfg().mode).toBe(DEFAULT_CONFIG.mode);
    expect(cfg().punctuation).toBe(false);
    expect(cfg().useCustomText).toBe(false);
  });
});
