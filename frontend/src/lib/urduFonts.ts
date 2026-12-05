/**
 * Urdu font loading and application.
 *
 * Two independent choices the user makes:
 * - *which* Urdu face (Nastaliq, the traditional script, or Naskh, cleaner at
 *   small sizes) — this sets `--font-urdu-family`
 * - the webfonts themselves, which must be loaded before the words area renders
 *   or the first paint uses a fallback and the text visibly reflows
 *
 * Nastaliq needs roughly 2.2 line height because it descends steeply and stacks
 * letters vertically; Naskh needs about 1.9. Both are handled here rather than
 * in the component so no call site can forget.
 */

import type { UrduFontStyle } from "./types";

const NASTALIQ_URL =
  "https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;500;600;700&display=swap";

const NASKH_URL =
  "https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap";

/** Line height each face needs, so Nastaliq's descenders are not clipped. */
export const URDU_LINE_HEIGHT: Record<UrduFontStyle, number> = {
  nastaliq: 2.2,
  naskh: 1.9,
};

export const URDU_FONT_LABELS: Record<UrduFontStyle, string> = {
  nastaliq: "Nastaliq",
  naskh: "Naskh",
};

export const URDU_FONT_DESCRIPTIONS: Record<UrduFontStyle, string> = {
  nastaliq:
    "Noto Nastaliq Urdu — the traditional calligraphic script. Beautiful, but needs the most line height.",
  naskh: "Noto Naskh Arabic — a cleaner, more compact script. Easier to read at smaller sizes.",
};

const loaded = new Set<UrduFontStyle>();

/**
 * Injects the webfont link for a style.
 *
 * Idempotent and safe to call on every settings change: the browser and the
 * network both cache, and the `loaded` set keeps repeated calls free.
 */
export function loadUrduFont(style: UrduFontStyle): void {
  if (typeof document === "undefined") return;
  if (loaded.has(style)) return;
  loaded.add(style);

  const id = `urdu-font-${style}`;
  if (document.getElementById(id)) return;

  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = style === "nastaliq" ? NASTALIQ_URL : NASKH_URL;
  document.head.appendChild(link);
}

/**
 * Publishes the chosen face and its line height to CSS.
 *
 * Written as custom properties on `document.documentElement` so the words area,
 * the on-screen keyboard and the layout guide all pick it up from one place.
 */
export function applyUrduFont(style: UrduFontStyle): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  loadUrduFont(style);

  root.style.setProperty(
    "--font-urdu-family",
    style === "nastaliq" ? "var(--font-urdu)" : "var(--font-urdu-naskh)",
  );
  root.style.setProperty(
    "--urdu-line-height",
    String(URDU_LINE_HEIGHT[style]),
  );
  root.dataset.urduFont = style;
}

/** Test-only: forget which fonts were injected. */
export function resetUrduFontCache(): void {
  loaded.clear();
}
