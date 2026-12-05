import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettingsStore } from "../settingsStore";
import { settingsApi } from "../../api/endpoints";
import {
  DEFAULT_WORD_LIST,
  EN_200,
  EN_1K,
  WORD_LIST_META,
  generateWords,
  isWordListKey,
  wordsNeededForDuration,
} from "../../lib/wordlists";
import {
  isThemeKey,
  isThemePreference,
  resolveTheme,
  THEMES,
  THEME_OPTIONS,
} from "../../themes";
import type { UserSettings } from "../../lib/types";

const LS_KEY = "typeforge.settings";

function readStorage(): Partial<UserSettings> | null {
  const raw = localStorage.getItem(LS_KEY);
  return raw ? (JSON.parse(raw) as Partial<UserSettings>) : null;
}

beforeEach(() => {
  localStorage.clear();
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("settingsStore — defaults", () => {
  it("defaults to the monochrome theme and no on-screen keyboard", () => {
    const s = useSettingsStore.getState().settings;
    expect(s.theme).toBe("monochrome");
    expect(s.show_keyboard).toBe(false);
    expect(s.blind_mode).toBe(false);
    expect(s.word_list).toBe(DEFAULT_WORD_LIST.en);
  });

  it("hides WPM and accuracy until the user opts in", () => {
    const s = useSettingsStore.getState().settings;
    expect(s.show_wpm).toBe(false);
    expect(s.show_accuracy).toBe(false);
  });

  it("resets every field to its default", () => {
    const { set, reset } = useSettingsStore.getState();

    set({ theme: "nord", show_keyboard: true, blind_mode: true, font_size: 30 });
    expect(useSettingsStore.getState().settings.theme).toBe("nord");

    reset();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe("settingsStore — persistence", () => {
  it("writes changes to localStorage immediately", () => {
    const { set } = useSettingsStore.getState();
    set({ show_keyboard: true });

    expect(readStorage()?.show_keyboard).toBe(true);
  });

  it("syncs an individual live-stat preference without overwriting other settings", async () => {
    localStorage.setItem("typeforge.access_token", "account-token");
    const patch = vi
      .spyOn(settingsApi, "patch")
      .mockResolvedValue({
        ...DEFAULT_SETTINGS,
        show_wpm: true,
        caret_style: "line",
      });

    await useSettingsStore.getState().patch({ show_wpm: true });

    expect(patch).toHaveBeenCalledWith({ show_wpm: true });
    expect(readStorage()?.show_wpm).toBe(true);
  });

  it("persists the line cursor under its canonical name", async () => {
    localStorage.setItem("typeforge.access_token", "account-token");
    const patch = vi
      .spyOn(settingsApi, "patch")
      .mockResolvedValue({ ...DEFAULT_SETTINGS, caret_style: "line" });

    await useSettingsStore.getState().patch({ caret_style: "line" });

    expect(patch).toHaveBeenCalledWith({ caret_style: "line" });
  });

  it("restores persisted values on load", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ theme: "midnight", show_keyboard: true }),
    );

    await useSettingsStore.getState().load();
    const s = useSettingsStore.getState().settings;

    expect(s.theme).toBe("midnight");
    expect(s.show_keyboard).toBe(true);
    // Unspecified fields keep their defaults rather than becoming undefined.
    expect(s.font_size).toBe(DEFAULT_SETTINGS.font_size);
  });

  it("applies the persisted theme to the document", async () => {
    localStorage.setItem(LS_KEY, JSON.stringify({ theme: "nord" }));
    await useSettingsStore.getState().load();

    expect(document.documentElement.getAttribute("data-theme")).toBe("nord");
  });

  it("persists automatic mode while resolving to a concrete palette", () => {
    useSettingsStore.getState().set({ theme: "system" });

    expect(readStorage()?.theme).toBe("system");
    expect(isThemePreference(useSettingsStore.getState().settings.theme)).toBe(true);
    expect(document.documentElement.getAttribute("data-theme")).toBe(
      resolveTheme("system"),
    );
    expect(THEME_OPTIONS.map((option) => option.key)).toContain("system");
  });

  it("writes typing typography into CSS custom properties", () => {
    const { set } = useSettingsStore.getState();
    set({ font_size: 28, font_weight: 600, line_height: 1.8 });

    const root = document.documentElement.style;
    expect(root.getPropertyValue("--font-size")).toBe("28px");
    expect(root.getPropertyValue("--font-weight")).toBe("600");
    expect(root.getPropertyValue("--line-height")).toBe("1.8");
  });
});

describe("settingsStore — sanitisation", () => {
  it("drops an unknown theme instead of applying it", () => {
    const { set } = useSettingsStore.getState();
    set({ theme: "neon-hacker" as never });

    expect(useSettingsStore.getState().settings.theme).toBe("monochrome");
  });

  it("accepts every registered theme", () => {
    const { set } = useSettingsStore.getState();
    for (const theme of Object.keys(THEMES)) {
      set({ theme });
      expect(useSettingsStore.getState().settings.theme).toBe(theme);
      expect(isThemeKey(useSettingsStore.getState().settings.theme)).toBe(true);
    }
  });

  it("accepts automatic mode as a preference, not as a CSS palette", () => {
    useSettingsStore.getState().set({ theme: "system" });

    expect(useSettingsStore.getState().settings.theme).toBe("system");
    expect(isThemeKey(useSettingsStore.getState().settings.theme)).toBe(false);
    expect(isThemePreference(useSettingsStore.getState().settings.theme)).toBe(true);
  });

  it("clamps numeric values into range", () => {
    const { set } = useSettingsStore.getState();

    set({ font_size: 999 });
    expect(useSettingsStore.getState().settings.font_size).toBe(40);

    set({ font_size: 1 });
    expect(useSettingsStore.getState().settings.font_size).toBe(12);

    set({ line_height: 10 });
    expect(useSettingsStore.getState().settings.line_height).toBe(2.5);

    set({ sound_volume: -50 });
    expect(useSettingsStore.getState().settings.sound_volume).toBe(0);
  });

  it("rejects a caret style it does not support", () => {
    const { set } = useSettingsStore.getState();
    set({ caret_style: "rainbow" as never });
    expect(useSettingsStore.getState().settings.caret_style).toBe("line");
  });

  it("accepts each supported caret style", () => {
    const { set } = useSettingsStore.getState();
    for (const style of ["line", "block", "underline"] as const) {
      set({ caret_style: style });
      expect(useSettingsStore.getState().settings.caret_style).toBe(style);
    }
  });

  it("rejects an unknown word list", () => {
    const { set } = useSettingsStore.getState();
    set({ word_list: "klingon" as never });
    expect(useSettingsStore.getState().settings.word_list).toBe(
      DEFAULT_WORD_LIST.en,
    );
  });

  it("survives corrupt localStorage data", async () => {
    localStorage.setItem(LS_KEY, "{not json");

    await expect(useSettingsStore.getState().load()).resolves.toBeUndefined();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });

  it("ignores values of the wrong type", () => {
    const { set } = useSettingsStore.getState();
    set({ show_keyboard: "yes" as never, font_size: "large" as never });

    const s = useSettingsStore.getState().settings;
    expect(s.show_keyboard).toBe(DEFAULT_SETTINGS.show_keyboard);
    expect(s.font_size).toBe(DEFAULT_SETTINGS.font_size);
  });
});

describe("themes", () => {
  it("exposes at least four selectable themes", () => {
    expect(Object.keys(THEMES).length).toBeGreaterThanOrEqual(4);
  });

  it("gives every theme a preview for the settings picker", () => {
    for (const theme of Object.values(THEMES)) {
      expect(theme.label).toBeTruthy();
      expect(theme.description).toBeTruthy();
      expect(theme.preview.bg).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.preview.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe("word lists", () => {
  it("exposes English 200 and English 1k", () => {
    const keys = WORD_LIST_META.map((w) => w.key);
    expect(keys).toContain("en_200");
    expect(keys).toContain("en_1k");
  });

  it("keeps English 200 a subset of the common vocabulary", () => {
    expect(EN_200.length).toBeGreaterThan(100);
    expect(EN_200.length).toBeLessThan(EN_1K.length);
    // Every short-list word should be a real, unique lowercase token.
    expect(new Set(EN_200).size).toBe(EN_200.length);
  });

  it("includes the highest-frequency words in the 200 list", () => {
    for (const w of ["the", "of", "and", "to", "in", "is", "you"]) {
      expect(EN_200).toContain(w);
    }
  });

  it("recognises only its own keys", () => {
    expect(isWordListKey("en_200")).toBe(true);
    expect(isWordListKey("en_1k")).toBe(true);
    expect(isWordListKey("fr_500")).toBe(false);
    expect(isWordListKey(undefined)).toBe(false);
  });

  it("reports each list's size in its metadata", () => {
    const twoHundred = WORD_LIST_META.find((w) => w.key === "en_200");
    expect(twoHundred?.size).toBe(EN_200.length);
  });

  it("generates the requested number of words", () => {
    const text = generateWords({ wordList: "en_1k", count: 25 });
    expect(text.split(" ")).toHaveLength(25);
  });

  it("is deterministic for a given seed", () => {
    const a = generateWords({ wordList: "en_1k", count: 20, seed: 42 });
    const b = generateWords({ wordList: "en_1k", count: 20, seed: 42 });
    expect(a).toBe(b);
  });

  it("produces different text for different seeds", () => {
    const a = generateWords({ wordList: "en_1k", count: 30, seed: 1 });
    const b = generateWords({ wordList: "en_1k", count: 30, seed: 2 });
    expect(a).not.toBe(b);
  });

  it("only uses words from the selected list", () => {
    const text = generateWords({ wordList: "en_200", count: 60 });
    const pool = new Set(EN_200);
    for (const word of text.split(" ")) {
      expect(pool.has(word)).toBe(true);
    }
  });

  it("sizes a time-mode test so fast typists cannot run out", () => {
    expect(wordsNeededForDuration(15)).toBe(60);
    expect(wordsNeededForDuration(60)).toBe(240);
    // Never returns fewer than 40 words, even for a very short test.
    expect(wordsNeededForDuration(5)).toBe(40);
    expect(wordsNeededForDuration(0)).toBe(40);
  });

  it("adds punctuation only when asked", () => {
    const plain = generateWords({ wordList: "en_1k", count: 200, seed: 7 });
    const punctuated = generateWords({
      wordList: "en_1k",
      count: 200,
      punctuation: true,
      seed: 7,
    });

    expect(/[,.!?;:]/.test(plain)).toBe(false);
    expect(/[,.!?;:]/.test(punctuated)).toBe(true);
  });

  it("adds numbers only when asked", () => {
    const withNumbers = generateWords({
      wordList: "en_1k",
      count: 300,
      numbers: true,
      seed: 3,
    });
    expect(/\d/.test(withNumbers)).toBe(true);
  });
});
