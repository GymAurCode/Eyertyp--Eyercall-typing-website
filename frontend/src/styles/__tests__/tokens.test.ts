import { describe, expect, it } from "vitest";
import { THEME_LIST } from "../../themes";

/**
 * Guards the design-system contract: colour must flow through tokens, not
 * through hard-coded values. A stray hex literal in the override layers would
 * silently bypass every theme, which is exactly the class of bug this
 * redesign set out to remove.
 *
 * Files are read with Vite's `?raw` so the assertions run against the real
 * stylesheets with no Node built-ins.
 */

import tokensCss from "../tokens.css?raw";
import baseCss from "../base.css?raw";
import componentsCss from "../components.css?raw";
import layoutCss from "../layout.css?raw";
import compatCss from "../compat.css?raw";
import testCss from "../test.css?raw";
import learningCss from "../learning.css?raw";
import multiplayerCss from "../multiplayer.css?raw";
import legacyCss from "../../index.css?raw";
import themesCss from "../themes.css?raw";
import monochromeCss from "../monochrome.css?raw";
import entryCss from "../../main.tsx?raw";

/** Strips comments so prose mentions of colours don't trip the scanner. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Layers that must be theme-driven end to end. */
const OVERRIDE_LAYERS: Array<[string, string]> = [
  ["learning.css", learningCss],
  ["multiplayer.css", multiplayerCss],
  ["test.css", testCss],
  ["layout.css", layoutCss],
  ["components.css", componentsCss],
];

describe("theme override layers", () => {
  it.each(OVERRIDE_LAYERS)("%s has no hard-coded hex colours", (_name, css) => {
    const hex = stripComments(css).match(/#[0-9a-fA-F]{3,8}\b/g);
    expect(hex ?? []).toEqual([]);
  });

  it.each(OVERRIDE_LAYERS)("%s has no hard-coded rgb/rgba values", (_name, css) => {
    const rgba = stripComments(css).match(/rgba?\([^)]*\)/g);
    expect(rgba ?? []).toEqual([]);
  });
});

describe("token definitions", () => {
  const tokens = tokensCss;

  it("defines the required palette tokens", () => {
    const required = [
      "--bg",
      "--bg-secondary",
      "--surface",
      "--border",
      "--text",
      "--text-muted",
      "--accent",
      "--accent-hover",
      "--correct",
      "--incorrect",
      "--caret",
      "--warning",
    ];
    for (const name of required) {
      expect(tokens).toContain(`${name}:`);
    }
  });

  it("keeps the original four palettes as static fallbacks", () => {
    for (const key of ["dark", "light", "midnight", "nord"]) {
      const selector = key === "dark" ? ":root" : `[data-theme="${key}"]`;
      expect(tokens).toContain(selector);
    }
  });
});

describe("central theme registry", () => {
  const PALETTE_FIELDS = [
    "bg",
    "bgSecondary",
    "surface",
    "surfaceRaised",
    "surfaceHover",
    "border",
    "borderStrong",
    "text",
    "textMuted",
    "textSubtle",
    "correct",
    "incorrect",
    "extra",
    "warning",
    "accent",
    "accentHover",
    "accentContrast",
    "cursor",
    "selection",
    "selectionText",
    "buttonBg",
    "buttonText",
    "buttonHover",
    "secondaryBg",
    "secondaryText",
    "secondaryBorder",
    "overlay",
    "shadowColor",
    "glassBorder",
    "glassSpecular",
    "glassThickness",
  ] as const;

  it("ships exactly twenty selectable themes with unique keys", () => {
    expect(THEME_LIST).toHaveLength(20);
    expect(new Set(THEME_LIST.map((theme) => theme.key)).size).toBe(20);
  });

  it.each(THEME_LIST.map((theme) => [theme.key, theme] as const))(
    "%s has a complete semantic palette",
    (_key, theme) => {
      for (const field of PALETTE_FIELDS) {
        expect(theme.palette[field], `${theme.key}.${field}`).toMatch(
          /^(#[0-9a-f]{6}|rgba\(|color-mix\()/i,
        );
      }
      expect(theme.preview.bg).toBeTruthy();
      expect(theme.preview.correct).toBe(theme.palette.correct);
      expect(theme.preview.incorrect).toBe(theme.palette.incorrect);
    },
  );

  it("never makes the error colour equal the correct colour", () => {
    for (const theme of THEME_LIST) {
      expect(theme.palette.incorrect.toLowerCase()).not.toBe(
        theme.palette.correct.toLowerCase(),
      );
    }
  });

  it("uses the correct token for typed text and keeps the current mistake red", () => {
    expect(testCss).toMatch(/\.tchar\.correct\s*\{[^}]*color:\s*var\(--correct\)/);
    expect(testCss).toMatch(/\.tchar\.incorrect\s*\{[^}]*color:\s*var\(--incorrect\)/);
    expect(testCss).toMatch(
      /\.tchar\.current\.incorrect[^{]*\{[^}]*color:\s*var\(--incorrect\)/,
    );
  });

  it("styles all five cursor shapes and a configurable blink", () => {
    for (const shape of ["line", "thin-line", "thick-line", "block", "underline"]) {
      expect(testCss).toContain(`data-caret="${shape}"`);
    }
    expect(testCss).toContain("var(--cursor-color, var(--cursor))");
    expect(testCss).toContain("var(--cursor-blink-duration");
    // The legacy monochrome layer loads after test.css; it must fall through to
    // the custom token instead of painting every caret with the brand colour.
    expect(monochromeCss).toContain(
      "var(--cursor-color, var(--cursor, var(--brand-teal)))",
    );
  });

  it("provides a dark, readable RGB theme with an animated passage", () => {
    const rgb = THEME_LIST.find((theme) => theme.key === "rgb");
    expect(rgb).toBeTruthy();
    expect(rgb!.palette.isLight).toBe(false);
    expect(themesCss).toContain("[data-theme=\"rgb\"] .tchar.correct");
    expect(themesCss).toContain("@keyframes rgbTextFlow");
    expect(themesCss).toMatch(/prefers-reduced-motion[\s\S]*rgb/);
  });
});

describe("compat layer", () => {
  const compat = stripComments(compatCss);

  it("has no self-referential aliases", () => {
    // `--bg: var(--bg)` creates a circular reference and resolves to an
    // invalid value, silently dropping the token.
    const declarations = compat.match(/--[a-z0-9-]+:\s*var\(--[a-z0-9-]+\)/g) ?? [];
    const circular = declarations.filter((d) => {
      const name = /^--([a-z0-9-]+):/.exec(d)?.[1];
      return d === `--${name}: var(--${name})`;
    });
    expect(circular).toEqual([]);
  });

  it("remaps the legacy variable names the old stylesheet references", () => {
    for (const name of [
      "--bg-0",
      "--text-hi",
      "--card-bg",
      "--active-fill",
      "--test-accent",
      "--td4-violet",
    ]) {
      expect(compat).toContain(`${name}:`);
    }
  });

  /**
   * The compat layer must not redefine the Liquid Glass material.
   *
   * `compat.css` loads *after* `tokens.css` at equal specificity, so anything it
   * declares for a name the material also defines wins. It used to alias
   * `--glass-fill` to `var(--surface)` — an opaque fill — which silently
   * overrode the material across the whole application: every `.card`,
   * `.toolbar`, `.menu` and the floating navbar rendered as flat surfaces with no
   * translucency at all.
   *
   * So this is now the guard rather than the reverse one. Each of these names
   * belongs to `tokens.css`; a declaration here is not a harmless alias, it is the
   * material being switched off.
   */
  it("leaves the material's own tokens to tokens.css", () => {
    for (const name of [
      "--glass-fill",
      "--glass-fill-strong",
      "--glass-fill-thin",
      "--glass-border",
      "--glass-specular",
      "--glass-thickness",
      "--glass-blur",
      "--glass-sat",
    ]) {
      expect(compat, `${name} must resolve from tokens.css, not be shadowed here`).not.toContain(
        `${name}:`,
      );
    }
  });

  it("still aliases the legacy spellings the material does not define", () => {
    // These are the older names `games.css` uses. They map *into* the material
    // rather than replacing it, which is the distinction the test above protects.
    for (const name of ["--glass-border-hi", "--glass-shadow", "--spec-top", "--spec-bottom"]) {
      expect(compat).toContain(`${name}:`);
    }
  });

  it("has no purple rgba in any token or override layer", () => {
    const themed = [
      ["tokens.css", tokensCss],
      ["learning.css", learningCss],
      ["multiplayer.css", multiplayerCss],
      ["test.css", testCss],
    ] as const;

    for (const [name, css] of themed) {
      const raws = stripComments(css).match(/rgba?\([^)]*\)/g) ?? [];
      const purple = raws.filter((v) =>
        /139,\s*92,\s*246|109,\s*40,\s*217/.test(v),
      );
      expect({ file: name, purple }).toEqual({ file: name, purple: [] });
    }
  });

  it("confines the legacy sheet's purple values to retired selectors", () => {
    // index.css is retained verbatim for unmigrated screens, so it still holds
    // purple rgba() inside blocks for components that no longer render
    // (`.blob`, `.glass-header`, `.td4-*`, `.kb3d-*`, `.result-overlay`).
    //
    // The guarantee that matters is that none of those class names is still
    // referenced by a component: if that ever changes, the purple would leak
    // back into the UI and this test fails.
    const RETIRED = [
      "ambient-blobs",
      "glass-header",
      "td4-",
      "kb3d-",
      "result-overlay",
      "result-card",
    ];

    const raws = stripComments(legacyCss).match(/rgba?\([^)]*\)/g) ?? [];
    const purple = raws.filter((v) =>
      /139,\s*92,\s*246|109,\s*40,\s*217/.test(v),
    );
    expect(purple.length).toBeGreaterThan(0);

    for (const name of RETIRED) {
      expect({ name, stillRendered: isClassStillUsed(name) }).toEqual({
        name,
        stillRendered: false,
      });
    }
  });
});

/**
 * Greps the component tree for a class name. Deliberately simple: it is a
 * guard against the legacy sheet's retired selectors being resurrected, not a
 * general-purpose CSS analyser.
 */
function isClassStillUsed(name: string): boolean {
  /*
   * Match whole class tokens, not substrings. A plain `source.includes(name)`
   * makes `.result-card` collide with the unrelated `.tt-result-card`, which is
   * a false positive. Prefix entries (`td4-`, `kb3d-`) are matched as prefixes
   * on purpose, because they stand for a whole family of selectors.
   */
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = name.endsWith("-")
    ? new RegExp(escaped)
    : new RegExp(`(^|[^\\w-])${escaped}(?![\\w-])`);
  return componentFiles().some((source) => pattern.test(source));
}

let componentCache: string[] | null = null;

function componentFiles(): string[] {
  if (componentCache) return componentCache;

  const mods = import.meta.glob("../../**/*.{ts,tsx}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;

  // Exclude this test file: it necessarily mentions every retired class name,
  // and counting itself would make the assertion trivially true.
  componentCache = Object.entries(mods)
    .filter(([path]) => !path.endsWith("tokens.test.ts"))
    .map(([, source]) => source);

  return componentCache;
}

describe("stylesheet load order", () => {
  it("imports the layers in dependency order", () => {
    const order = [
      "index.css",
      "styles/tokens.css",
      "styles/base.css",
      "styles/components.css",
      "styles/layout.css",
      "styles/compat.css",
      "styles/test.css",
      "styles/learning.css",
      "styles/multiplayer.css",
    ];

    let cursor = -1;
    for (const file of order) {
      const at = entryCss.indexOf(`./${file}`);
      expect({ file, found: at > -1 }).toEqual({ file, found: true });
      expect({ file, ordered: at > cursor }).toEqual({ file, ordered: true });
      cursor = at;
    }
  });
});

describe("base stylesheet", () => {
  it("resets the document and sets a focus-visible ring", () => {
    expect(baseCss).toContain(":focus-visible");
    expect(baseCss).toContain("box-sizing: border-box");
  });
});

describe("scanned component tree", () => {
  it("actually reads the source files", () => {
    // Guards against the glob silently matching nothing, which would make
    // every "is this class still used?" assertion vacuously pass.
    const files = componentFiles();
    expect(files.length).toBeGreaterThan(50);
    expect(files.some((f) => f.includes("export default function TestPage"))).toBe(
      true,
    );
  });
});
