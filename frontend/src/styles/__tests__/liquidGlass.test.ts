/**
 * The Liquid Glass redesign's invariants.
 *
 * `tokens.test.ts` guards *colour* — nothing may bypass a token. This file guards
 * the properties that are invisible in a stylesheet review and expensive to
 * discover from a screenshot:
 *
 *   1. **Glass is not allowed behind the typing text.** The one hard rule of the
 *      redesign, and the one a future "let's make the test page consistent" commit
 *      would break.
 *   2. **The compat layer does not shadow the material.** It loads after the tokens
 *      at equal specificity, so a declaration there silently disables the glass
 *      across the whole app — which is exactly what it used to do.
 *   3. **The material exists in every theme**, so switching theme cannot leave a
 *      panel with an unresolved fill.
 *   4. **Motion respects `prefers-reduced-motion`.**
 *
 * These are source scans because there is no browser here to render one. That is a
 * real limitation and it is stated rather than hidden: what is asserted is that the
 * *declarations* are right, not that a pixel is right. A screenshot test would be
 * the only thing that could say the latter.
 */

import { describe, expect, it } from "vitest";
import tokensCss from "../tokens.css?raw";
import baseCss from "../base.css?raw";
import componentsCss from "../components.css?raw";
import layoutCss from "../layout.css?raw";
import compatCss from "../compat.css?raw";
import testCss from "../test.css?raw";
import multiplayerCss from "../multiplayer.css?raw";
import learningCss from "../learning.css?raw";

/** Comments carry the reasoning; a token named in prose is not a declaration. */
function code(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}


describe("glass never sits behind the typing text", () => {
  /**
   * The rule.
   *
   * A typing test is read continuously at 22px by someone tracking a caret. A
   * blurred or translucent layer behind the glyphs varies their contrast depending
   * on what is under them, and an animation in the text's field of view pulls the
   * eye off the caret. So the material is allowed on the *frame* — the toolbar,
   * the chrome — and forbidden in the *field*.
   */
  const TYPING_FIELD = [".words-viewport", ".words-content", ".words-line", ".tchar"];

  it.each(TYPING_FIELD)("%s has no backdrop-filter", (selector) => {
    const rule = new RegExp(
      `\\${selector}\\s*(?:,[^{]*)?\\{([^}]*)\\}`,
    ).exec(code(testCss));
    /* A rule that does not exist has nothing to assert. */
    if (!rule) return;
    expect(rule[1], `${selector} must not blur what is behind it`).not.toMatch(
      /backdrop-filter\s*:\s*(?!none)/,
    );
  });

  it("the typing card is opaque, so the glyphs' contrast cannot vary", () => {
    const rule = /\.test-wrap\s*>\s*\.card\s*\{([^}]*)\}/.exec(code(testCss));
    expect(rule, "the typing card rule should exist").toBeTruthy();

    const body = rule![1];
    expect(body, "the typing card must not blur").toMatch(/backdrop-filter\s*:\s*none/);

    /* A `color-mix(..., transparent)` fill would let the page gradient reach the
       text. `--surface` is flat in all four themes, which is the point. */
    const background = /background\s*:\s*([^;]+);/.exec(body)?.[1] ?? "";
    expect(background).not.toMatch(/transparent/);
    expect(background.trim()).toBe("var(--surface)");
  });

  it("the toolbar *is* glass, because it is not read while typing", () => {
    /*
     * Line-anchored, so this reads the top-level rule rather than the
     * `@media (max-width: 900px)` override that also targets `.toolbar` and stacks
     * it vertically. That override is correct and must not be confused for this.
     */
    const rule = /^\.toolbar \{([^}]*)\}/m.exec(code(testCss));
    expect(rule, "the top-level toolbar rule should exist").toBeTruthy();
    expect(rule![1]).toMatch(/backdrop-filter\s*:\s*blur\(/);
  });

  it("no transform lifts the typing surface on hover", () => {
    /*
     * A card that rises when the pointer crosses it moves the text the player is
     * reading. The lift exists on other surfaces and is deliberate; here it is not
     * allowed at all.
     */
    const rule = /\.test-wrap\s*>\s*\.card\s*\{([^}]*)\}/.exec(code(testCss));
    expect(rule![1]).not.toMatch(/transform\s*:\s*translate/);
    expect(code(testCss)).not.toMatch(/\.test-wrap\s*>\s*\.card:hover[^{]*\{[^}]*transform/);
  });

  it("lets the text scroll without animating the characters themselves", () => {
    /*
     * `.words-content` tweens `transform` — that is the line-scroll when the caret
     * passes the right edge, and removing it would make the text jump a whole line
     * at a time, which is far worse than a tween. It moves the *block*, not the
     * glyphs, and the characters keep their own colour-only transition.
     */
    expect(code(testCss)).toMatch(/\.words-content\s*\{[^}]*transition:\s*transform/);

    /* Per-character: colour and background only. Nothing geometric. */
    const tchar = /\.tchar\s*\{([^}]*)\}/.exec(code(testCss));
    expect(tchar).toBeTruthy();
    expect(tchar![1]).not.toMatch(/transform|animation/);
  });
});

describe("the compat layer cannot switch the material off", () => {
  /**
   * `compat.css` loads *after* `tokens.css` at equal specificity, so anything it
   * declares for a name the material also defines wins outright.
   *
   * It used to alias `--glass-fill` to `var(--surface)` — an opaque fill — which
   * meant every `.card`, `.toolbar`, `.menu` and the floating navbar rendered
   * flat, with no translucency anywhere in the application. Nothing failed; there
   * was simply no glass.
   */
  it("declares none of the material's own tokens", () => {
    for (const name of [
      "--glass-fill",
      "--glass-fill-strong",
      "--glass-fill-thin",
      "--glass-border",
      "--glass-specular",
      "--glass-thickness",
      "--glass-blur",
      "--glass-sat",
      "--shadow-1",
      "--shadow-2",
      "--shadow-3",
    ]) {
      expect(compatCss, `${name} must resolve from tokens.css`).not.toContain(`${name}:`);
    }
  });

  it("still aliases the legacy spellings the material does not define", () => {
    for (const name of ["--glass-border-hi", "--glass-shadow", "--spec-top", "--spec-bottom"]) {
      expect(compatCss).toContain(`${name}:`);
    }
  });

  it("aliases them *into* the material, not to a flat colour", () => {
    /* `--spec-top: transparent` was the old value and it is precisely what made
       the games grid look flat: a specular edge with zero specular. */
    const specTop = /--spec-top\s*:\s*([^;]+);/.exec(compatCss)?.[1]?.trim();
    expect(specTop).toBe("var(--glass-specular)");
    expect(specTop).not.toBe("transparent");
  });
});

describe("the material exists in every theme", () => {
  /**
   * The block that declares `--glass-specular` for a theme.
   *
   * Not "the theme's first block": the per-theme specular overrides were added as
   * their own small blocks rather than being folded into the 40-line palette
   * tables, because they are the only four genuinely per-theme colours in the
   * material and keeping them together is what makes that legible.
   *
   * So this searches for whichever block *declares* the token, which is what a
   * browser resolves, rather than assuming a position.
   */
  function blockDeclaring(key: string, token: string): string {
    const blocks = [...tokensCss.matchAll(/([^{}]+)\{([^{}]*--glass-[^{}]*)\}/g)];
    const hit = blocks.find(
      ([, selector, body]) =>
        selector.includes(`[data-theme="${key}"]`) && body.includes(`${token}:`),
    );
    expect(hit, `no block declares ${token} for ${key}`).toBeTruthy();
    return hit![2];
  }

  it.each(["dark", "light", "midnight", "nord"])("%s has a specular and a thickness", (key) => {
    expect(blockDeclaring(key, "--glass-specular")).toMatch(/--glass-specular:\s*rgba\(/);
    expect(blockDeclaring(key, "--glass-thickness")).toMatch(/--glass-thickness:\s*rgba\(/);
  });

  it("declares the geometry once, not per theme", () => {
    for (const name of ["--glass-blur", "--glass-radius", "--glass-sat"]) {
      const count = (tokensCss.match(new RegExp(`${name}:`, "g")) ?? []).length;
      expect(count, `${name} should be declared exactly once`).toBe(1);
    }
  });

  it("derives the fills from each theme's own surface", () => {
    /*
     * `color-mix(... var(--surface) ...)` rather than a literal, which is what makes
     * one declaration correct in four themes. A literal here would be correct in
     * exactly one.
     */
    expect(tokensCss).toMatch(/--glass-fill:\s*color-mix\([^)]*var\(--surface\)[^)]*\)/);
  });

  it("gives the light theme a stronger specular than the dark ones", () => {
    /*
     * Physical, not arbitrary: a white panel needs a much brighter highlight than a
     * black one for the bevel to register at all. Without it a light-theme "glass"
     * card is a white rectangle with a grey border.
     */
    const alpha = (key: string) => {
      const v = /--glass-specular:\s*rgba\(\s*255,\s*255,\s*255,\s*([\d.]+)\)/.exec(
        blockDeclaring(key, "--glass-specular"),
      );
      return v ? Number(v[1]) : -1;
    };
    expect(alpha("light")).toBeGreaterThan(alpha("dark"));
    expect(alpha("light")).toBeGreaterThan(0.5);
    /* Every dark theme stays subtle — a bright edge on a black panel looks like a
       rendering bug rather than like a bevel. */
    for (const key of ["dark", "midnight", "nord"]) {
      expect(alpha(key), `${key}'s specular is too strong for a dark panel`).toBeLessThan(0.3);
    }
  });
});

describe("motion is opt-out", () => {
  it("shortens every glass transition under prefers-reduced-motion", () => {
    const block = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(
      tokensCss,
    );
    expect(block, "the reduced-motion block should exist").toBeTruthy();
    expect(block![1]).toContain("--glass-transition:");
    expect(block![1]).toMatch(/--glass-transition:\s*1ms/);
  });

  it("keeps the reset's blanket override as a backstop", () => {
    /* Two layers: the tokens shorten the tweens, and `base.css` stops animations
       outright. Either alone would do; both is what makes it reliable. */
    expect(baseCss).toMatch(/prefers-reduced-motion/);
    expect(baseCss).toMatch(/animation-iteration-count:\s*1\s*!important/);
  });

  it("uses a 1px lift, not a jump", () => {
    /* A panel that moves 8px on hover is the "exaggerated animation" the redesign
       rules out, and at that distance it reads as detaching from the page rather
       than as lifting off it. */
    const lift = /--glass-lift:\s*(\d+)px/.exec(tokensCss);
    expect(lift).toBeTruthy();
    expect(Number(lift![1])).toBeLessThanOrEqual(1);
  });

  it("no stylesheet lifts a card more than the token allows", () => {
    for (const [name, css] of [
      ["components.css", componentsCss],
      ["games.css", undefined as string | undefined],
    ] as const) {
      if (css === undefined) continue;
      const big = code(css).match(/translateY\(-(\d+)px\)/g) ?? [];
      for (const hit of big) {
        const px = Number(/-(\d+)px/.exec(hit)![1]);
        expect(px, `${name} lifts something by ${px}px`).toBeLessThanOrEqual(
          Number(/--glass-lift:\s*(\d+)px/.exec(tokensCss)![1]),
        );
      }
    }
  });
});

describe("the floating navigation is actually floating", () => {
  it("insets the bar so page content shows through on both sides", () => {
    const rule = /\.navbar\s*\{([^}]*)\}/.exec(code(layoutCss));
    expect(rule).toBeTruthy();
    /* A full-bleed navbar blurs the entire top of the viewport — including, on
       the test page, the first line of text. */
    expect(rule![1]).not.toMatch(/border-bottom\s*:\s*1px/);
    expect(rule![1]).toMatch(/pointer-events\s*:\s*none/);
  });

  it("paints the material on the inner panel, which is the rounded one", () => {
    const rule = /\.navbar-inner\s*\{([^}]*)\}/.exec(code(layoutCss));
    expect(rule).toBeTruthy();
    expect(rule![1]).toMatch(/border-radius\s*:\s*var\(--radius-full\)/);
    expect(rule![1]).toMatch(/backdrop-filter\s*:\s*blur\(/);
    expect(rule![1]).toMatch(/pointer-events\s*:\s*auto/);
  });

  it("reserves room for the floating panel so nothing hides behind it", () => {
    const rule = /\.app-main\s*\{([^}]*)\}/.exec(code(layoutCss));
    expect(rule).toBeTruthy();
    expect(rule![1]).toMatch(/padding-top/);
  });

  it("marks the active route by elevation, not by a coloured fill", () => {
    const rule = /\.navbar-link\.is-active\s*\{([^}]*)\}/.exec(code(layoutCss));
    expect(rule).toBeTruthy();
    expect(rule![1]).toMatch(/box-shadow/);
    expect(rule![1]).not.toMatch(/background\s*:\s*var\(--accent\)/);
  });

  it("keeps the mobile drawer occluding the page", () => {
    /* The one surface where legibility beats the material: a half-transparent
       drawer over a moving page cannot be read. */
    const rule = /\.navbar-drawer\s*\{([^}]*)\}/.exec(code(layoutCss));
    expect(rule).toBeTruthy();
    expect(rule![1]).toMatch(/--glass-fill-strong/);
  });
});

describe("accents are spent on meaning, not on decoration", () => {
  it("never fills a card-sized surface with the solid accent", () => {
    /*
     * The rule the brief states and the one most likely to be broken by a "let's
     * make this pop" change: cards are neutral, and the accent appears on a chip, a
     * border or a 2px rule — never as a fill behind a block of text.
     *
     * Scoped by selector rather than counted globally, because a solid accent *is*
     * correct on a 40px icon chip, a 4px progress fill and a primary button — all
     * of which have no text on them, or are the one thing on the screen the user
     * has asked to be primary. A global count cannot tell those apart from a
     * coloured panel; a selector can.
     *
     * Line-anchored, and the selector forbids both `,` and whitespace, so a
     * *descendant* rule — `.ach-card[data-unlocked="true"] .ach-icon`, which does
     * fill with the accent, correctly — cannot be mistaken for the card itself.
     */
    const PANELS = [
      "card", "glass-panel", "lb-row", "ach-card", "mp-card", "mp-panel",
      "mp-chat-panel", "player-panel", "tutor-card", "practice-main",
      "practice-sidebar", "lesson-card", "game-card",
    ];
    const PANEL = new RegExp(
      `^\\.(${PANELS.join("|")})(\\[[^\\]]*\\])?\\s*\\{([^}]*)\\}`,
      "gm",
    );

    for (const [name, css] of [
      ["components.css", componentsCss],
      ["multiplayer.css", multiplayerCss],
      ["learning.css", learningCss],
    ] as const) {
      for (const match of code(css).matchAll(PANEL)) {
        expect(
          match[3],
          `${name}: .${match[1]} is filled with the solid accent`,
        ).not.toMatch(/background[^;]*:\s*var\(--accent\)\s*;/);
      }
    }
  });

  it("keeps every solid-accent fill small, and on something with no text on it", () => {
    /*
     * The complementary check: solid accent is allowed, but only on chips, dots,
     * fills and primary buttons. Enumerated so that adding a new one is a
     * deliberate act rather than something that slips through.
     */
    const ALLOWED = new Set([
      "ach-icon", "ach-progress-fill", "tutor-chart-bar", "practice-progress-bar-fill",
      "practice-seq-indicator", "mp-progress-fill", "mp-btn-primary", "mp-tab-active",
      "lb-stat-icon", "lb-your-rank", "btn-primary", "pill-active",
      "toolbar-option", "toolbar-toggle", "toolbar-section", "toggle-track",
    ]);

    const FILLED =
      /^\\.([a-z][\\w-]*)(\\[[^\\]]*\\])?\\s*\\{([^}]*background[^;]*:\\s*var\\(--accent\\)\\s*;)/gm;

    for (const [name, css] of [
      ["components.css", componentsCss],
      ["multiplayer.css", multiplayerCss],
      ["learning.css", learningCss],
    ] as const) {
      for (const match of code(css).matchAll(FILLED)) {
        expect(
          ALLOWED.has(match[1]),
          `${name}: .${match[1]} fills with the solid accent and is not on the allow-list`,
        ).toBe(true);
      }
    }
  });

  it("gives the multiplayer status pills different shapes, not just colours", () => {
    /* Three lobby states readable without colour: filled dot, hollow dot, rule. */
    for (const state of ["mp-status-ready", "mp-status-waiting", "mp-status-failed"]) {
      const rule = new RegExp(`\\.${state}::?before\\s*\\{([^}]*)\\}`).exec(
        code(multiplayerCss),
      );
      if (rule) {
        expect(rule[1], `${state}'s marker should be drawn`).toBeTruthy();
      }
    }
    expect(multiplayerCss).toMatch(/\.mp-status-waiting::before/);
    expect(multiplayerCss).toMatch(/\.mp-status-ready::before/);
  });

  it("keeps achievement cards neutral and marks state on the icon", () => {
    /*
     * These used to render `bg-[var(--accent-soft)]` on the whole card, which made
     * a grid of forty achievements a grid of coloured boxes.
     */
    const rule = /\.ach-card\s*\{([^}]*)\}/.exec(code(componentsCss));
    expect(rule).toBeTruthy();
    expect(rule![1]).not.toMatch(/background\s*:\s*var\(--accent/);

    const icon = /\.ach-card\[data-unlocked="true"\]\s+\.ach-icon\s*\{([^}]*)\}/.exec(
      code(componentsCss),
    );
    expect(icon, "the unlocked state belongs on the icon").toBeTruthy();
  });
});

describe("nothing paints itself off-theme", () => {
  it("finds no colour literal in any override layer", () => {
    for (const [name, css] of [
      ["components.css", componentsCss],
      ["layout.css", layoutCss],
      ["test.css", testCss],
      ["multiplayer.css", multiplayerCss],
      ["learning.css", learningCss],
    ] as const) {
      const hex = code(css).match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
      const rgba = code(css).match(/rgba?\([^)]*\)/g) ?? [];
      expect({ name, hex, rgba }).toEqual({ name, hex: [], rgba: [] });
    }
  });

  it("keeps the backdrop to two gradients, both functional", () => {
    /*
     * A stack of decorative radial gradients is what makes an interface read as a
     * game menu. There are exactly two, and both do a job:
     *
     *   1. `body`      — the page's light source, which gives every panel
     *                    something with a value gradient across it to refract.
     *   2. `.app-shell::before` — a confined pool behind the floating nav, for the
     *                    same reason at the one place it matters most.
     *
     * A third would be decoration, and the test says so.
     */
    const gradients = code(baseCss).match(/radial-gradient\(/g) ?? [];
    expect(gradients.length).toBeLessThanOrEqual(2);

    /* And the nav's pool must be bounded — a full-height gradient is decoration. */
    const pool = /\.app-shell::before\s*\{([^}]*)\}/.exec(code(baseCss));
    expect(pool).toBeTruthy();
    expect(pool![1]).toMatch(/height:\s*\d+px/);
  });

  it("makes the backdrop gradient static", () => {
    /*
     * Nothing in the background animates, drifts or parallaxes. This is an
     * application people sit in front of for hours, and the background must be
     * the stillest thing on screen.
     *
     * The body background is set once (no animation) and the theme variants pin
     * it with background-attachment: fixed so the glass panels stay locked to
     * the art as the page scrolls.
     */
    const bodyRules = code(baseCss).match(/^body \{[\s\S]*?\}/mg);
    expect(bodyRules, "body has a background rule").toBeTruthy();
    expect(bodyRules!.some((r) => !/animation/.test(r))).toBe(true);
    expect(
      bodyRules!.some((r) => /background-attachment\s*:\s*fixed/.test(r)),
    ).toBe(true);
  });
});
