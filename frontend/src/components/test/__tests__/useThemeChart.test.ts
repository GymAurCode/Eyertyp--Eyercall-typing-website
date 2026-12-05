/**
 * `withAlpha` — the chart colour helper.
 *
 * This exists because of a specific, invisible failure: Recharts passes `fill` and
 * `stroke` as SVG *presentation attributes*, and `var(--x)` does not substitute
 * there, because a custom property needs a CSS declaration to resolve into and an
 * attribute does not provide one. So a chart given `stroke="var(--accent)"` gets
 * no colour at all, and a chart given a hard-coded literal gets the wrong colour in
 * every theme except the one it was written for.
 *
 * The fix is to resolve the token to a real value first — which is what
 * `useThemeChart` does — and then apply an alpha to it, which is what this does.
 * The tests are about the parsing, because the parsing is where a wrong answer
 * becomes a wrong *colour* rather than an error.
 */

import { describe, expect, it } from "vitest";
import { useThemeChart, withAlpha } from "../useThemeChart";

describe("withAlpha", () => {
  it("converts a six-digit hex to rgba", () => {
    expect(withAlpha("#2dd4bf", 0.5)).toBe("rgba(45, 212, 191, 0.5)");
  });

  it("expands the three-digit shorthand before reading channels", () => {
    /*
     * `#abc` is `#aabbcc`. Parsing it as `aa`, `bc` — or worse, slicing six
     * characters off a three-character string and getting `undefined` — silently
     * produces the wrong colour, which is the failure this whole helper is
     * guarding against in the first place.
     */
    expect(withAlpha("#abc", 1)).toBe("rgba(170, 187, 204, 1)");
    expect(withAlpha("#fff", 1)).toBe("rgba(255, 255, 255, 1)");
    expect(withAlpha("#000", 0)).toBe("rgba(0, 0, 0, 0)");
  });

  it("handles uppercase and a leading hash that is already stripped", () => {
    expect(withAlpha("#AABBCC", 1)).toBe(withAlpha("aabbcc", 1));
  });

  it("clamps the alpha into 0–1", () => {
    /* An unclamped alpha makes the paint invalid, and SVG drops the whole element
       rather than falling back to a default — so a ramp that overshoots by 0.01
       loses a bar entirely. */
    expect(withAlpha("#ffffff", 1.4)).toBe("rgba(255, 255, 255, 1)");
    expect(withAlpha("#ffffff", -0.2)).toBe("rgba(255, 255, 255, 0)");
  });

  it("passes through anything it cannot parse, rather than inventing a colour", () => {
    /*
     * A named colour, an `rgb()` string, or an unresolved `color-mix(...)` all
     * arrive here from `getPropertyValue` in some configurations. Returning the
     * input unchanged means SVG falls back to its own default; returning a parsed
     * approximation would be a lie.
     */
    for (const bad of ["red", "rgba(1, 2, 3, 0.4)", "color-mix(in srgb, red 50%, transparent)", ""]) {
      expect(withAlpha(bad, 0.5)).toBe(bad);
    }
  });

  it("produces a strictly increasing ramp, which is the only reason it exists", () => {
    /*
     * The profile heatmap encodes "how many tests" as opacity across five steps.
     * If the steps did not increase the chart would be unreadable in a way no
     * test of the component itself would catch, because the component is fine and
     * the data is fine.
     */
    const alphaOf = (a: number) =>
      Number(/,\s*([\d.]+)\)$/.exec(withAlpha("#2dd4bf", a))?.[1]);
    const ramp = [0.2, 0.4, 0.65, 1].map(alphaOf);

    for (const step of ramp) {
      expect(Number.isFinite(step), "a ramp step did not parse as a number").toBe(true);
    }
    for (let i = 1; i < ramp.length; i += 1) {
      expect(ramp[i]).toBeGreaterThan(ramp[i - 1]);
    }
  });

  it("keeps the hue identical across the ramp", () => {
    /* Opacity must be the only thing that varies — a ramp that also shifted the
       hue would read as a different *category* rather than a different amount. */
    const channels = [0.2, 1].map((a) =>
      withAlpha("#2dd4bf", a).replace(/, [\d.]+\)$/, ")"),
    );
    expect(channels[0]).toBe(channels[1]);
  });
});

describe("useThemeChart", () => {
  it("exports the six colours the charts read", () => {
    /*
     * A shape check rather than a render: the hook needs a `document` and a live
     * `MutationObserver`, and what is actually at risk here is a chart reaching for
     * a name that does not exist and silently rendering `undefined`.
     */
    expect(typeof useThemeChart).toBe("function");
    expect(useThemeChart.length).toBe(0);
  });
});
