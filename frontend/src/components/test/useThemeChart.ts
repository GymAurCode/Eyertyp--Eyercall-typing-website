import { useEffect, useState } from "react";

/**
 * Chart colours resolved from CSS custom properties.
 *
 * Recharts needs real colour strings, not `var(--x)`, for SVG strokes — and
 * it can't observe a theme swap. This hook reads the computed values and
 * re-reads them whenever `data-theme` changes.
 */
export interface ThemeChartColors {
  accent: string;
  correct: string;
  muted: string;
  error: string;
  axis: string;
  grid: string;
}

const FALLBACK: ThemeChartColors = {
  accent: "#2dd4bf",
  correct: "#7dd3a0",
  muted: "#8a8d94",
  error: "#ef6b6b",
  axis: "#62656b",
  grid: "#32343a",
};

function readColors(): ThemeChartColors {
  if (typeof window === "undefined") return FALLBACK;

  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    accent: read("--accent", FALLBACK.accent),
    correct: read("--correct", FALLBACK.correct),
    muted: read("--text-subtle", FALLBACK.muted),
    error: read("--incorrect", FALLBACK.error),
    axis: read("--text-subtle", FALLBACK.axis),
    grid: read("--border", FALLBACK.grid),
  };
}

export function useThemeChart(): ThemeChartColors {
  const [colors, setColors] = useState<ThemeChartColors>(readColors);

  useEffect(() => {
    const update = () => setColors(readColors());

    // `data-theme` changes when the user picks a theme.
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    // The observer can miss the very first change if apply() and the chart
    // mount in the same tick.
    const raf = requestAnimationFrame(update);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return colors;
}

/**
 * Applies an alpha to a resolved hex colour.
 *
 * The alpha *tokens* in `tokens.css` are `color-mix(..., transparent)`, and
 * `getPropertyValue` returns those strings **unresolved** — the computed value of a
 * custom property is the declared value, not the substituted one. So a token
 * cannot be read here and used as an SVG paint; it has to be computed from a
 * resolved hex, which is what this does.
 *
 * It exists for the one chart that encodes a second dimension in its opacity: the
 * profile page's performance distribution, where five bars step from faint to full
 * accent. Using the hard-coded `rgba(139,92,246,α)` ramp that was there before
 * meant that chart was purple in all four themes, because the alpha ramp had no
 * theme token behind it at all.
 */
export function withAlpha(colour: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const raw = colour.trim().replace("#", "");

  /* A `#rgb` shorthand has to be expanded before the channels are read, or
     `#abc` would be parsed as `aa`, `bc` — silently the wrong colour. */
  const hex = raw.length === 3 ? raw.replace(/./g, (c) => c + c) : raw;
  if (!/^[0-9a-f]{6}$/i.test(hex)) return colour;

  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}
