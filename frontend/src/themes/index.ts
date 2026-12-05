/**
 * Theme registry and complete colour palettes.
 *
 * Every theme's colours live here rather than being scattered across page
 * stylesheets. `applyTheme` publishes the palette as CSS custom properties, so
 * components only ever consume semantic tokens (--bg, --surface, --incorrect,
 * --cursor, ...). Adding a theme therefore means adding one palette below.
 */

export const THEME_KEYS = [
  // The twenty selectable themes.
  "hacker",
  "honey",
  "amethyst",
  "cyber",
  "crimson",
  "forest",
  "rose-gold",
  "arctic",
  "sunset",
  "dracula",
  "monochrome",
  "ocean",
  "lavender",
  "neon-pink",
  "coffee",
  "sakura",
  "emerald",
  "solar",
  "midnight",
  "rgb",
  // Legacy ids kept so saved preferences and old links keep working. They are
  // not shown in the picker.
  "dark",
  "light",
  "nord",
] as const;

export type ThemeKey = (typeof THEME_KEYS)[number];
export type ThemePreference = ThemeKey | "system";

/** Themes offered in Settings and the quick switcher. */
export const SELECTABLE_THEME_KEYS = THEME_KEYS.filter(
  (key) => key !== "dark" && key !== "light" && key !== "nord",
) as readonly ThemeKey[];

export interface ThemePalette {
  isLight: boolean;
  bg: string;
  bgSecondary: string;
  surface: string;
  surfaceRaised: string;
  surfaceHover: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  correct: string;
  incorrect: string;
  extra: string;
  warning: string;
  accent: string;
  accentHover: string;
  accentContrast: string;
  cursor: string;
  selection: string;
  selectionText: string;
  buttonBg: string;
  buttonText: string;
  buttonHover: string;
  secondaryBg: string;
  secondaryText: string;
  secondaryBorder: string;
  overlay: string;
  shadowColor: string;
  glassBorder: string;
  glassSpecular: string;
  glassThickness: string;
}

export interface ThemeMeta {
  key: ThemePreference;
  label: string;
  description: string;
  isLight: boolean;
  palette: ThemePalette;
  preview: {
    bg: string;
    surface: string;
    accent: string;
    text: string;
    correct: string;
    incorrect: string;
  };
}

interface PaletteSeed {
  bg: string;
  bgSecondary: string;
  surface: string;
  surfaceRaised: string;
  surfaceHover: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentContrast: string;
  correct: string;
  incorrect: string;
  warning: string;
  cursor: string;
  selection: string;
  selectionText: string;
  isLight?: boolean;
  buttonBg?: string;
  buttonText?: string;
  buttonHover?: string;
  secondaryBg?: string;
  secondaryText?: string;
  secondaryBorder?: string;
  extra?: string;
}

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = Number.parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function palette(seed: PaletteSeed): ThemePalette {
  const isLight = seed.isLight ?? false;
  return {
    isLight,
    bg: seed.bg,
    bgSecondary: seed.bgSecondary,
    surface: seed.surface,
    surfaceRaised: seed.surfaceRaised,
    surfaceHover: seed.surfaceHover,
    border: seed.border,
    borderStrong: seed.borderStrong,
    text: seed.text,
    textMuted: seed.textMuted,
    textSubtle: seed.textSubtle,
    correct: seed.correct,
    // Mistakes are deliberately a saturated red in every palette. Correctness
    // must never depend on a theme's decoration.
    incorrect: seed.incorrect,
    extra: seed.extra ?? seed.textMuted,
    warning: seed.warning,
    accent: seed.accent,
    accentHover: seed.accentHover,
    accentContrast: seed.accentContrast,
    cursor: seed.cursor,
    selection: seed.selection,
    selectionText: seed.selectionText,
    buttonBg: seed.buttonBg ?? seed.accent,
    buttonText: seed.buttonText ?? seed.accentContrast,
    buttonHover: seed.buttonHover ?? seed.accentHover,
    secondaryBg: seed.secondaryBg ?? seed.surfaceRaised,
    secondaryText: seed.secondaryText ?? seed.text,
    secondaryBorder: seed.secondaryBorder ?? seed.borderStrong,
    overlay: rgba(seed.bg, isLight ? 0.42 : 0.78),
    shadowColor: rgba(seed.bg, isLight ? 0.18 : 0.62),
    glassBorder: rgba(seed.text, isLight ? 0.14 : 0.16),
    glassSpecular: rgba("#ffffff", isLight ? 0.75 : 0.16),
    glassThickness: rgba(seed.bg, isLight ? 0.16 : 0.4),
  };
}

function meta(
  key: ThemeKey,
  label: string,
  description: string,
  seed: PaletteSeed,
): ThemeMeta {
  const p = palette(seed);
  return {
    key,
    label,
    description,
    isLight: p.isLight,
    palette: p,
    preview: {
      bg: p.bg,
      surface: p.surface,
      accent: p.accent,
      text: p.text,
      correct: p.correct,
      incorrect: p.incorrect,
    },
  };
}

const THEME_META: ThemeMeta[] = [
  meta("hacker", "Hacker", "Matrix green on near-black with phosphor highlights.", {
    bg: "#020805", bgSecondary: "#010503", surface: "#06150b", surfaceRaised: "#0a2013",
    surfaceHover: "#0d2b19", border: "#124526", borderStrong: "#1b6a3a",
    text: "#d8ffe4", textMuted: "#88b99a", textSubtle: "#5e876c",
    accent: "#00ff7f", accentHover: "#63ffab", accentContrast: "#001b0c",
    correct: "#33ff88", incorrect: "#ff4d5e", warning: "#ffd166", cursor: "#00ff7f",
    selection: "#00b35a", selectionText: "#00160a", secondaryBg: "#0c2416",
  }),
  meta("honey", "Honey", "Golden amber over warm espresso with a soft glow.", {
    bg: "#151006", bgSecondary: "#0f0b04", surface: "#201808", surfaceRaised: "#2b210c",
    surfaceHover: "#382b10", border: "#4a3914", borderStrong: "#6b531e",
    text: "#fff6df", textMuted: "#c8b184", textSubtle: "#958158",
    accent: "#f6b51e", accentHover: "#ffd05a", accentContrast: "#201400",
    correct: "#8fe08a", incorrect: "#ff5f6d", warning: "#ffd166", cursor: "#ffcc4d",
    selection: "#b77d00", selectionText: "#1a1200", secondaryBg: "#2c2109",
  }),
  meta("amethyst", "Amethyst", "Deep violet glass with luminous orchid accents.", {
    bg: "#120a1c", bgSecondary: "#0c0614", surface: "#1b1029", surfaceRaised: "#26173a",
    surfaceHover: "#322048", border: "#432c5e", borderStrong: "#654587",
    text: "#f4ebff", textMuted: "#b5a1cf", textSubtle: "#8a78a2",
    accent: "#b06cff", accentHover: "#c894ff", accentContrast: "#1a0030",
    correct: "#6ee7b7", incorrect: "#ff5c7a", warning: "#fbbf24", cursor: "#c084fc",
    selection: "#7e3fd1", selectionText: "#ffffff", secondaryBg: "#27173b",
  }),
  meta("cyber", "Cyber Blue", "Electric blue circuitry on midnight navy.", {
    bg: "#030b18", bgSecondary: "#020711", surface: "#07172a", surfaceRaised: "#0a2039",
    surfaceHover: "#0e2c4c", border: "#154266", borderStrong: "#1e608f",
    text: "#e6f7ff", textMuted: "#8fb8d6", textSubtle: "#6285a0",
    accent: "#00d4ff", accentHover: "#63e7ff", accentContrast: "#00131c",
    correct: "#4ade80", incorrect: "#ff4d6d", warning: "#fbbf24", cursor: "#00e5ff",
    selection: "#007ea3", selectionText: "#00131c", secondaryBg: "#0a2038",
  }),
  meta("crimson", "Crimson", "Blood-red highlights on charcoal with warm embers.", {
    bg: "#120507", bgSecondary: "#0b0304", surface: "#1d0a0e", surfaceRaised: "#2a0f15",
    surfaceHover: "#39141c", border: "#511d28", borderStrong: "#7a2b38",
    text: "#ffe9ec", textMuted: "#cf9aa5", textSubtle: "#9c717c",
    accent: "#ff4757", accentHover: "#ff7b86", accentContrast: "#2a0006",
    correct: "#7cf0b2", incorrect: "#ff5c5c", warning: "#ffd166", cursor: "#ff6470",
    selection: "#b01f2d", selectionText: "#ffffff", secondaryBg: "#2a1016",
  }),
  meta("forest", "Forest", "Mossy greens, bark tones and dappled daylight.", {
    bg: "#07120b", bgSecondary: "#040c07", surface: "#0e1d12", surfaceRaised: "#14291a",
    surfaceHover: "#1a3522", border: "#285035", borderStrong: "#3c744c",
    text: "#e6f5e8", textMuted: "#9fbea5", textSubtle: "#6b8a70",
    accent: "#4ade80", accentHover: "#7cf0a4", accentContrast: "#03230f",
    correct: "#86efac", incorrect: "#ff5b5b", warning: "#fbbf24", cursor: "#6ee7a0",
    selection: "#227a47", selectionText: "#ffffff", secondaryBg: "#14291a",
  }),
  meta("rose-gold", "Rose Gold", "Blush copper and warm metallic light.", {
    bg: "#1a1113", bgSecondary: "#120c0d", surface: "#25181b", surfaceRaised: "#332125",
    surfaceHover: "#402a2f", border: "#5b3c43", borderStrong: "#84575f",
    text: "#fff0ec", textMuted: "#d1ada8", textSubtle: "#9c7f7c",
    accent: "#e6a195", accentHover: "#f5c0b5", accentContrast: "#2d0d08",
    correct: "#9be7c4", incorrect: "#ff5c72", warning: "#f6c177", cursor: "#f4b8aa",
    selection: "#aa6a60", selectionText: "#250b07", secondaryBg: "#332125",
  }),
  meta("arctic", "Arctic", "Crisp ice-blue glass on a bright polar surface.", {
    isLight: true,
    bg: "#eef8ff", bgSecondary: "#e3f2fb", surface: "#ffffff", surfaceRaised: "#f7fbff",
    surfaceHover: "#e7f4fd", border: "#c7deeb", borderStrong: "#94bed3",
    text: "#0f2a3d", textMuted: "#4e7086", textSubtle: "#5a798c",
    accent: "#0369a1", accentHover: "#075985", accentContrast: "#ffffff",
    correct: "#0f766e", incorrect: "#b91c1c", warning: "#b45309", cursor: "#0369a1",
    selection: "#bae6fd", selectionText: "#0c2b3d", secondaryBg: "#eaf6fd",
    secondaryText: "#0f2a3d", secondaryBorder: "#b7d5e5",
  }),
  meta("sunset", "Sunset", "Hot orange fading into a dusky violet horizon.", {
    bg: "#160b07", bgSecondary: "#100704", surface: "#22120b", surfaceRaised: "#301a0f",
    surfaceHover: "#3f2414", border: "#5e3820", borderStrong: "#8a502d",
    text: "#fff0e3", textMuted: "#d2a487", textSubtle: "#9f7864",
    accent: "#ff7a18", accentHover: "#ffa45c", accentContrast: "#2b0d00",
    correct: "#7fe08a", incorrect: "#ff4d6d", warning: "#ffd166", cursor: "#ff8f3c",
    selection: "#c24f00", selectionText: "#220900", secondaryBg: "#301a0f",
  }),
  meta("dracula", "Dracula", "Iconic purple, pink and mint on a deep indigo stage.", {
    bg: "#191a2b", bgSecondary: "#141526", surface: "#22243b", surfaceRaised: "#2b2e4a",
    surfaceHover: "#353958", border: "#444970", borderStrong: "#5f6495",
    text: "#f8f8f2", textMuted: "#b9bad2", textSubtle: "#8a8dab",
    accent: "#bd93f9", accentHover: "#d6b8ff", accentContrast: "#1e1033",
    correct: "#50fa7b", incorrect: "#ff6b6b", warning: "#f1fa8c", cursor: "#ff79c6",
    selection: "#44475a", selectionText: "#f8f8f2", secondaryBg: "#2b2e4a",
  }),
  meta("monochrome", "Monochrome", "Pure black and white with a single red alarm.", {
    bg: "#050505", bgSecondary: "#000000", surface: "#111111", surfaceRaised: "#191919",
    surfaceHover: "#222222", border: "#333333", borderStrong: "#555555",
    text: "#f7f7f7", textMuted: "#b0b0b0", textSubtle: "#7d7d7d",
    accent: "#f2f2f2", accentHover: "#ffffff", accentContrast: "#080808",
    correct: "#ffffff", incorrect: "#ff3b30", warning: "#d4d4d4", cursor: "#ffffff",
    selection: "#4a4a4a", selectionText: "#ffffff", secondaryBg: "#1a1a1a",
  }),
  meta("ocean", "Ocean", "Teal currents and deep-sea glass.", {
    bg: "#041014", bgSecondary: "#020b0e", surface: "#0a2027", surfaceRaised: "#0e2b34",
    surfaceHover: "#133843", border: "#1d4e5c", borderStrong: "#2b7184",
    text: "#e3fbff", textMuted: "#8ebfc8", textSubtle: "#5d8f99",
    accent: "#14b8a6", accentHover: "#5eead4", accentContrast: "#00201d",
    correct: "#5eead4", incorrect: "#fb7185", warning: "#fbbf24", cursor: "#2dd4bf",
    selection: "#0f6b70", selectionText: "#eaffff", secondaryBg: "#0e2b34",
  }),
  meta("lavender", "Lavender", "Soft violet light with clean ink and lilac glass.", {
    isLight: true,
    bg: "#f5f2ff", bgSecondary: "#ece7fc", surface: "#ffffff", surfaceRaised: "#faf8ff",
    surfaceHover: "#efe9ff", border: "#d8cef2", borderStrong: "#b4a5de",
    text: "#2a2140", textMuted: "#655a7e", textSubtle: "#7a6e95",
    accent: "#6847e8", accentHover: "#5636cf", accentContrast: "#ffffff",
    correct: "#0f766e", incorrect: "#b91c1c", warning: "#b45309", cursor: "#6847e8",
    selection: "#ddd2ff", selectionText: "#211638", secondaryBg: "#f0ebff",
    secondaryText: "#2a2140", secondaryBorder: "#cfc2ec",
  }),
  meta("neon-pink", "Neon Pink", "Hot magenta glow with electric cyan counterpoints.", {
    bg: "#0e0510", bgSecondary: "#08030a", surface: "#1c0a1f", surfaceRaised: "#29102e",
    surfaceHover: "#38163f", border: "#511f5a", borderStrong: "#7c2f89",
    text: "#ffeafb", textMuted: "#d3a1ca", textSubtle: "#9b6f95",
    accent: "#ff2da6", accentHover: "#ff70c4", accentContrast: "#2b001b",
    correct: "#5ef2c4", incorrect: "#ff5252", warning: "#fbbf24", cursor: "#ff4fc3",
    selection: "#b00068", selectionText: "#ffffff", secondaryBg: "#29102e",
  }),
  meta("coffee", "Coffee", "Roasted brown, cream text and a latte accent.", {
    bg: "#120d0a", bgSecondary: "#0c0806", surface: "#1f1712", surfaceRaised: "#2a2019",
    surfaceHover: "#362a21", border: "#4a382c", borderStrong: "#6d5340",
    text: "#f5e8d8", textMuted: "#c2a88e", textSubtle: "#967e67",
    accent: "#c58a54", accentHover: "#dfa977", accentContrast: "#241206",
    correct: "#8bd17c", incorrect: "#ff5c5c", warning: "#e6b566", cursor: "#e0b080",
    selection: "#7d5537", selectionText: "#fff6eb", secondaryBg: "#2a2019",
  }),
  meta("sakura", "Sakura", "Cherry-blossom pink over warm white paper.", {
    isLight: true,
    bg: "#fff6f8", bgSecondary: "#fbecef", surface: "#ffffff", surfaceRaised: "#fff9fa",
    surfaceHover: "#fbe9ee", border: "#efcbd5", borderStrong: "#dba3b3",
    text: "#3a1b24", textMuted: "#7e5a65", textSubtle: "#966875",
    accent: "#c2185b", accentHover: "#a3124b", accentContrast: "#ffffff",
    correct: "#0f766e", incorrect: "#b91c1c", warning: "#b45309", cursor: "#c2185b",
    selection: "#ffd3de", selectionText: "#3a1b24", secondaryBg: "#fdf0f3",
    secondaryText: "#3a1b24", secondaryBorder: "#e9bcc8",
  }),
  meta("emerald", "Emerald", "Jewel-green light on a dark velvet setting.", {
    bg: "#03130e", bgSecondary: "#020d09", surface: "#08221a", surfaceRaised: "#0c2e23",
    surfaceHover: "#103b2d", border: "#19543f", borderStrong: "#287a5c",
    text: "#e8fff6", textMuted: "#93c4b1", textSubtle: "#62927f",
    accent: "#10b981", accentHover: "#4ade80", accentContrast: "#002018",
    correct: "#6ee7b7", incorrect: "#f87171", warning: "#fbbf24", cursor: "#34d399",
    selection: "#0b6b4b", selectionText: "#eafff7", secondaryBg: "#0c2e23",
  }),
  meta("solar", "Solar", "Bright solar amber against burnt umber.", {
    bg: "#1a1002", bgSecondary: "#120b01", surface: "#271a04", surfaceRaised: "#352508",
    surfaceHover: "#44300c", border: "#604713", borderStrong: "#8a6720",
    text: "#fff6dd", textMuted: "#cfb077", textSubtle: "#9d8252",
    accent: "#ffb000", accentHover: "#ffc94d", accentContrast: "#2a1a00",
    correct: "#a3e635", incorrect: "#ff4d4d", warning: "#fbbf24", cursor: "#ffc233",
    selection: "#a56b00", selectionText: "#221500", secondaryBg: "#352508",
  }),
  meta("midnight", "Midnight", "Deep navy, moonlit blue and quiet silver.", {
    bg: "#030817", bgSecondary: "#020511", surface: "#0a1430", surfaceRaised: "#101d40",
    surfaceHover: "#172852", border: "#243b6b", borderStrong: "#36558f",
    text: "#e6edff", textMuted: "#9cadd1", textSubtle: "#6d7fa5",
    accent: "#4f7cff", accentHover: "#7b9dff", accentContrast: "#00123d",
    correct: "#5eead4", incorrect: "#ff5c7a", warning: "#fbbf24", cursor: "#6ea8ff",
    selection: "#2b4c9c", selectionText: "#eef3ff", secondaryBg: "#101d40",
  }),
  meta("rgb", "RGB", "Animated rainbow type and cursor on true black glass.", {
    bg: "#05060a", bgSecondary: "#020308", surface: "#0a0c14", surfaceRaised: "#11141f",
    surfaceHover: "#181c2b", border: "#252b3d", borderStrong: "#3b435c",
    text: "#eef0ff", textMuted: "#9299b5", textSubtle: "#727a98",
    accent: "#b45cff", accentHover: "#cf8dff", accentContrast: "#160029",
    correct: "#ffffff", incorrect: "#ff3355", warning: "#ffd166", cursor: "#ffffff",
    selection: "#3b2a77", selectionText: "#ffffff", secondaryBg: "#11141f",
  }),
  // Legacy ids: familiar names for people who saved one before this release.
  meta("dark", "Smoke (classic)", "The original smoky graphite palette.", {
    bg: "#050506", bgSecondary: "#000000", surface: "#121214", surfaceRaised: "#19191c",
    surfaceHover: "#222226", border: "#333338", borderStrong: "#55555c",
    text: "#f5f5f7", textMuted: "#a3a3aa", textSubtle: "#6e6e77",
    accent: "#43c0b1", accentHover: "#6bddd0", accentContrast: "#04110f",
    correct: "#ffffff", incorrect: "#ff3b30", warning: "#cacad1", cursor: "#43c0b1",
    selection: "#2f9c90", selectionText: "#04110f",
  }),
  meta("light", "Pearl (classic)", "The original pearl light palette.", {
    isLight: true,
    bg: "#f3f3f5", bgSecondary: "#e9eef0", surface: "#ffffff", surfaceRaised: "#f7f9fa",
    surfaceHover: "#eef2f4", border: "#d5dde1", borderStrong: "#aebcc3",
    text: "#131316", textMuted: "#5a6268", textSubtle: "#6c767c",
    accent: "#0b6f66", accentHover: "#095c54", accentContrast: "#ffffff",
    correct: "#0f766e", incorrect: "#b91c1c", warning: "#b45309", cursor: "#0b6f66",
    selection: "#b7e6e1", selectionText: "#08302c",
    secondaryBg: "#eef2f4", secondaryText: "#131316", secondaryBorder: "#c4d2d8",
  }),
  meta("nord", "Graphite (classic)", "The original muted arctic graphite palette.", {
    bg: "#141416", bgSecondary: "#101012", surface: "#1c1c20", surfaceRaised: "#232328",
    surfaceHover: "#2b2b31", border: "#33333a", borderStrong: "#484850",
    text: "#efeff2", textMuted: "#a6a6af", textSubtle: "#73737d",
    accent: "#43c0b1", accentHover: "#62d6c8", accentContrast: "#04110f",
    correct: "#ffffff", incorrect: "#ff3b30", warning: "#cacad1", cursor: "#43c0b1",
    selection: "#2f9c90", selectionText: "#04110f",
  }),
];

export const THEMES = Object.fromEntries(
  THEME_META.map((theme) => [theme.key, theme]),
) as Record<ThemeKey, ThemeMeta>;

/** Ordered list of the twenty selectable themes. */
export const THEME_LIST: ThemeMeta[] = SELECTABLE_THEME_KEYS.map((key) => THEMES[key]);

export const THEME_OPTIONS: ThemeMeta[] = [
  ...THEME_LIST,
  {
    key: "system",
    label: "Automatic",
    description: "Follow your device's light or dark appearance.",
    isLight: false,
    palette: THEMES.midnight.palette,
    preview: {
      bg: "#05060a",
      surface: "#11141f",
      accent: "#b45cff",
      text: "#eef0ff",
      correct: "#5eead4",
      incorrect: "#ff3355",
    },
  },
];

/** @deprecated kept for existing imports; prefer `THEME_KEYS`. */
export const THEME_NAMES: ThemeKey[] = [...THEME_KEYS];

export function isThemeKey(value: unknown): value is ThemeKey {
  return typeof value === "string" && (THEME_KEYS as readonly string[]).includes(value);
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || isThemeKey(value);
}

function systemTheme(): ThemeKey {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "monochrome";
  }
  return "monochrome";
}

export function resolveTheme(theme: unknown): ThemeKey {
  if (theme === "system") return systemTheme();
  return isThemeKey(theme) ? theme : "monochrome";
}

export function isLightTheme(theme: ThemePreference): boolean {
  return THEMES[resolveTheme(theme)].isLight;
}

const PALETTE_VARS: Record<keyof Omit<ThemePalette, "isLight">, string> = {
  bg: "--bg",
  bgSecondary: "--bg-secondary",
  surface: "--surface",
  surfaceRaised: "--surface-raised",
  surfaceHover: "--surface-hover",
  border: "--border",
  borderStrong: "--border-strong",
  text: "--text",
  textMuted: "--text-muted",
  textSubtle: "--text-subtle",
  correct: "--correct",
  incorrect: "--incorrect",
  extra: "--extra",
  warning: "--warning",
  accent: "--accent",
  accentHover: "--accent-hover",
  accentContrast: "--accent-contrast",
  cursor: "--cursor",
  selection: "--selection",
  selectionText: "--selection-text",
  buttonBg: "--button-bg",
  buttonText: "--button-text",
  buttonHover: "--button-hover",
  secondaryBg: "--secondary-bg",
  secondaryText: "--secondary-text",
  secondaryBorder: "--secondary-border",
  overlay: "--overlay",
  shadowColor: "--shadow-color",
  glassBorder: "--glass-border",
  glassSpecular: "--glass-specular",
  glassThickness: "--glass-thickness",
};

/**
 * Applies a palette as custom properties on <html>. Inline properties are the
 * source of truth for every new theme, while tokens.css keeps the base metrics
 * and the old static fallbacks.
 */
export function applyTheme(
  theme: ThemePreference | string,
  typography?: TypographyVars,
): void {
  const root = document.documentElement;
  const key = resolveTheme(theme);
  const selected = THEMES[key];
  const p = selected.palette;

  root.setAttribute("data-theme", key);
  root.setAttribute("data-scheme", p.isLight ? "light" : "dark");
  root.setAttribute("data-themed", "true");
  root.style.colorScheme = p.isLight ? "light" : "dark";

  for (const [field, cssVar] of Object.entries(PALETTE_VARS) as Array<
    [keyof typeof PALETTE_VARS, string]
  >) {
    root.style.setProperty(cssVar, p[field]);
  }

  // Alpha companions consumed by existing components.
  const alphaVars: Array<[string, number]> = [
    ["--accent-soft", 0.12],
    ["--accent-ring", 0.3],
    ["--accent-a04", 0.04],
    ["--accent-a06", 0.06],
    ["--accent-a08", 0.08],
    ["--accent-a10", 0.1],
    ["--accent-a12", 0.12],
    ["--accent-a15", 0.15],
    ["--accent-a20", 0.2],
    ["--accent-a25", 0.25],
    ["--accent-a30", 0.3],
    ["--accent-a35", 0.35],
    ["--accent-a40", 0.4],
    ["--incorrect-a10", 0.1],
    ["--incorrect-a15", 0.15],
    ["--incorrect-a20", 0.2],
    ["--correct-a10", 0.1],
    ["--correct-a20", 0.2],
    ["--warning-a10", 0.1],
    ["--warning-a20", 0.2],
    ["--warning-a30", 0.3],
  ];
  for (const [cssVar, alpha] of alphaVars) {
    const raw =
      cssVar.startsWith("--accent")
        ? p.accent
        : cssVar.startsWith("--incorrect")
          ? p.incorrect
          : cssVar.startsWith("--correct")
            ? p.correct
            : p.warning;
    root.style.setProperty(cssVar, rgba(raw, alpha));
  }
  root.style.setProperty("--correct-soft", rgba(p.correct, 0.12));
  root.style.setProperty("--incorrect-soft", rgba(p.incorrect, 0.11));
  root.style.setProperty("--warning-soft", rgba(p.warning, 0.12));
  root.style.setProperty("--knob", p.accentContrast);
  root.style.setProperty("--skeleton", rgba(p.text, p.isLight ? 0.06 : 0.06));
  root.style.setProperty("--skeleton-hi", rgba(p.text, p.isLight ? 0.1 : 0.1));

  if (typography) {
    root.style.setProperty("--font-size", `${typography.fontSize}px`);
    root.style.setProperty("--font-family", typography.fontFamily);
    root.style.setProperty("--font-weight", String(typography.fontWeight));
    root.style.setProperty("--line-height", String(typography.lineHeight));
  }
}

export interface TypographyVars {
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  lineHeight: number;
}

/**
 * Paint the saved palette before React mounts.
 *
 * Settings load asynchronously; without this the first frame is the default
 * theme and a refresh flashes the wrong background. The key is the existing
 * settings key, so this does not introduce a second persistence path.
 */
export function applyStoredTheme(): void {
  try {
    const raw = localStorage.getItem("typeforge.settings");
    const stored = raw ? (JSON.parse(raw) as { theme?: string }) : null;
    applyTheme(stored?.theme ?? "monochrome");
  } catch {
    applyTheme("monochrome");
  }
}
