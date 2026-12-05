import { create } from "zustand";
import { getAccessToken } from "../api/client";
import { settingsApi } from "../api/endpoints";
import { fontStack, loadFont } from "../lib/fonts";
import type { AppSettings, UserSettings } from "../lib/types";
import {
  DEFAULT_WORD_LIST,
  isTestLanguage,
  isWordListKey,
  wordListForLanguage,
  type WordListKey,
} from "../lib/wordlists";
import { DEFAULT_LAYOUT_ID, LAYOUT_IDS } from "../layouts";
import { applyUrduFont } from "../lib/urduFonts";
import {
  applyTheme,
  isThemePreference,
  resolveTheme,
} from "../themes";
import type {
  CaretStyle,
  CursorBlinkSpeed,
  CursorColorMode,
  UrduFontStyle,
} from "../lib/types";

export const DEFAULT_SETTINGS: UserSettings = {
  theme: "monochrome",
  font_size: 22,
  font_family: "JetBrains Mono",
  font_weight: 400,
  line_height: 1.5,
  ui_density: "comfortable",
  show_wpm: false,
  show_accuracy: false,
  show_timer: true,
  show_errors: true,
  caret_style: "line",
  smooth_caret: true,
  cursor_blink: true,
  cursor_blink_speed: "normal",
  cursor_color_mode: "theme",
  cursor_color: "#43C0B1",
  restart_with_enter: false,
  stop_on_error: false,
  punctuation: false,
  numbers: false,
  sound_enabled: false,
  completion_sound: false,
  sound_volume: 60,
  profile_visibility: "public",
  // Local-only
  show_keyboard: false,
  blind_mode: false,
  // English is the default list; the Urdu default is chosen per language by
  // `wordListForLanguage`, because "en_1k" is not a valid Urdu list.
  word_list: DEFAULT_WORD_LIST.en,
  language: "en",
  keyboard_layout: DEFAULT_LAYOUT_ID,
  urdu_font: "nastaliq",
  urdu_digits: false,
  show_keyboard_guide: false,
  keyboard_finger_colors: true,
  keyboard_shift_layer: false,
  keyboard_hands: true,
};

const LS_KEY = "typeforge.settings";

/** Keys the backend `/api/settings` endpoint accepts. Anything else is local. */
const SERVER_KEYS: ReadonlyArray<keyof AppSettings> = [
  "theme",
  "font_size",
  "font_family",
  "font_weight",
  "line_height",
  "ui_density",
  "show_wpm",
  "show_accuracy",
  "show_timer",
  "show_errors",
  "caret_style",
  "smooth_caret",
  "cursor_blink",
  "cursor_blink_speed",
  "cursor_color_mode",
  "cursor_color",
  "restart_with_enter",
  "stop_on_error",
  "punctuation",
  "numbers",
  "sound_enabled",
  "completion_sound",
  "sound_volume",
  "profile_visibility",
];

/**
 * The API accepts the current shape names plus the legacy "bar" alias. Read
 * "bar" as "line", but write the documented name so new rows stay canonical.
 */
const SERVER_CARET: Record<CaretStyle, string> = {
  line: "line",
  "thin-line": "thin-line",
  "thick-line": "thick-line",
  block: "block",
  underline: "underline",
};

const CARET_STYLES: CaretStyle[] = [
  "line",
  "thin-line",
  "thick-line",
  "block",
  "underline",
];

const BLINK_SPEEDS: CursorBlinkSpeed[] = ["slow", "normal", "fast"];
const CURSOR_COLOR_MODES: CursorColorMode[] = ["theme", "custom"];

function toServerCaret(value: string): string {
  const match = CARET_STYLES.find((c) => c === value);
  return SERVER_CARET[match ?? "line"];
}

function fromServerCaret(value: string | undefined): CaretStyle {
  if (!value) return "line";
  if (value === "bar") return "line";
  return CARET_STYLES.find((c) => c === value) ?? "line";
}

/**
 * Strip local-only keys and translate the caret style before hitting the API.
 *
 * An empty `patch` means "push everything" — used by the Settings page's
 * explicit sync button, where the local values are the source of truth.
 */
function toServerPayload(
  patch: Partial<UserSettings>,
  current: UserSettings,
): Partial<AppSettings> {
  const source = Object.keys(patch).length > 0 ? patch : current;

  const payload: Record<string, unknown> = {};
  for (const key of SERVER_KEYS) {
    if (source[key] !== undefined) payload[key] = source[key];
  }
  if (source.theme !== undefined && isThemePreference(source.theme)) {
    // The API stores concrete palettes; "system" remains the user's local
    // preference while the currently resolved palette is sent for compatibility.
    payload.theme = resolveTheme(source.theme);
  }
  if (source.caret_style !== undefined) {
    payload.caret_style = toServerCaret(source.caret_style);
  }
  return payload as Partial<AppSettings>;
}

/** Normalise an untrusted settings object (localStorage or API response). */
function sanitize(raw: Partial<UserSettings> | null): Partial<UserSettings> {
  const out: Partial<UserSettings> = {};
  if (!raw) return out;

  if (isThemePreference(raw.theme)) out.theme = raw.theme;

  if (typeof raw.font_size === "number")
    out.font_size = clamp(raw.font_size, 12, 40);
  if (typeof raw.font_family === "string" && raw.font_family)
    out.font_family = raw.font_family;
  if (typeof raw.font_weight === "number")
    out.font_weight = clamp(raw.font_weight, 400, 700);
  if (typeof raw.line_height === "number")
    out.line_height = clamp(raw.line_height, 1, 2.5);
  if (typeof raw.ui_density === "string") out.ui_density = raw.ui_density;

  for (const key of [
    "show_wpm",
    "show_accuracy",
    "show_timer",
    "show_errors",
    "smooth_caret",
    "cursor_blink",
    "restart_with_enter",
    "stop_on_error",
    "punctuation",
    "numbers",
    "sound_enabled",
    "completion_sound",
    "show_keyboard",
    "blind_mode",
    "urdu_digits",
    "show_keyboard_guide",
    "keyboard_finger_colors",
    "keyboard_shift_layer",
    "keyboard_hands",
  ] as const) {
    if (typeof raw[key] === "boolean") out[key] = raw[key];
  }

  if (typeof raw.caret_style === "string")
    out.caret_style = CARET_STYLES.find((c) => c === raw.caret_style) ?? "line";

  if (typeof raw.cursor_blink_speed === "string") {
    out.cursor_blink_speed =
      BLINK_SPEEDS.find((speed) => speed === raw.cursor_blink_speed) ?? "normal";
  }

  if (typeof raw.cursor_color_mode === "string") {
    out.cursor_color_mode =
      CURSOR_COLOR_MODES.find((mode) => mode === raw.cursor_color_mode) ?? "theme";
  }

  if (typeof raw.cursor_color === "string" && /^#[0-9a-f]{6}$/i.test(raw.cursor_color)) {
    out.cursor_color = raw.cursor_color;
  }

  if (typeof raw.sound_volume === "number") {
    out.sound_volume = Math.round(clamp(raw.sound_volume, 0, 100));
  }

  if (raw.profile_visibility === "public" || raw.profile_visibility === "private") {
    out.profile_visibility = raw.profile_visibility;
  }

  if (isTestLanguage(raw.language)) out.language = raw.language;

  if (isWordListKey(raw.word_list)) out.word_list = raw.word_list as WordListKey;

  if (typeof raw.keyboard_layout === "string") {
    const known = LAYOUT_IDS.includes(raw.keyboard_layout);
    out.keyboard_layout = known ? raw.keyboard_layout : DEFAULT_LAYOUT_ID;
  }

  if (raw.urdu_font === "nastaliq" || raw.urdu_font === "naskh") {
    out.urdu_font = raw.urdu_font satisfies UrduFontStyle;
  }

  return out;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function readLocal(): Partial<UserSettings> | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    return sanitize(JSON.parse(raw) as Partial<UserSettings>);
  } catch {
    return null;
  }
}

function writeLocal(settings: UserSettings): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable — settings stay in memory for this session */
  }
}

interface SettingsState {
  settings: UserSettings;
  loaded: boolean;
  loading: boolean;
  /** Load from localStorage immediately, then reconcile with the server. */
  load: () => Promise<void>;
  /** Persist locally and sync to the server when signed in. */
  patch: (patch: Partial<UserSettings>) => Promise<void>;
  /** Persist locally only — instant, no network round-trip. */
  set: (patch: Partial<UserSettings>) => void;
  /** Re-apply theme + typography to the document. */
  apply: () => void;
  /** Restore every setting to its default. */
  reset: () => void;
}

/**
 * Repairs combinations that are individually valid but jointly wrong.
 *
 * A word list only makes sense for its own language. Without this, switching
 * language to Urdu would leave `word_list: "en_1k"` in place and quietly
 * generate English words inside an Urdu test — the words would render and could
 * be typed, so nothing would look broken until the results were nonsense.
 */
function reconcile(settings: UserSettings): UserSettings {
  const fixed = wordListForLanguage(settings.language, settings.word_list as WordListKey);
  return fixed === settings.word_list ? settings : { ...settings, word_list: fixed };
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const commit = (next: UserSettings) => {
    const repaired = reconcile(next);
    set({ settings: repaired });
    writeLocal(repaired);
    get().apply();
  };

  return {
    settings: DEFAULT_SETTINGS,
    loaded: false,
    loading: false,

    load: async () => {
      set({ loading: true });
      // Paint the saved theme before the network call resolves.
      const base: UserSettings = { ...DEFAULT_SETTINGS, ...(readLocal() ?? {}) };
      set({ settings: base, loaded: true, loading: false });
      get().apply();

      if (!getAccessToken()) return;

      try {
        const remote = await settingsApi.get();
        // Remote wins for server-owned fields; local-only fields are preserved.
        const remoteSettings = sanitize(remote as Partial<UserSettings>);
        const merged: UserSettings = {
          ...base,
          ...remoteSettings,
          theme:
            base.theme === "system"
              ? "system"
              : remoteSettings.theme ?? base.theme,
          // Older rows have no cursor fields. Only override local values when
          // the server actually returned one.
          ...(typeof remote.caret_style === "string"
            ? { caret_style: fromServerCaret(remote.caret_style) }
            : {}),
        };
        commit(merged);
      } catch {
        /* offline or unauthenticated — keep local values */
      }
    },

    patch: async (patch) => {
      const current = get().settings;
      const next: UserSettings = { ...current, ...sanitize(patch) };
      commit(next);

      if (!getAccessToken()) return;

      try {
        const remote = await settingsApi.patch(toServerPayload(patch, current));
        // Only take server-owned fields back; never clobber local-only ones.
        const remoteSettings = sanitize(remote as Partial<UserSettings>);
        const merged: UserSettings = {
          ...next,
          ...remoteSettings,
          theme:
            next.theme === "system"
              ? "system"
              : remoteSettings.theme ?? next.theme,
          ...(typeof remote.caret_style === "string"
            ? { caret_style: fromServerCaret(remote.caret_style) }
            : {}),
        };
        commit(merged);
      } catch {
        /* keep local values; the next successful sync will reconcile */
      }
    },

    set: (patch) => {
      commit({ ...get().settings, ...sanitize(patch) });
    },

    apply: () => {
      const s = get().settings;
      applyTheme(s.theme, {
        fontSize: s.font_size,
        fontFamily: fontStack(s.font_family),
        fontWeight: s.font_weight,
        lineHeight: s.line_height,
      });
      loadFont(s.font_family);
      applyUrduFont(s.urdu_font);
    },

    reset: () => {
      commit({ ...DEFAULT_SETTINGS });
    },
  };
});
