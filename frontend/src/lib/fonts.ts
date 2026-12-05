export interface TypingFont {
  label: string;
  stack: string;
  googleFontsUrl?: string;
}

export const TYPING_FONTS: TypingFont[] = [
  {
    label: "Inter",
    stack: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
  },
  {
    label: "JetBrains Mono",
    stack: "'JetBrains Mono', 'Fira Code', monospace",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap",
  },
  {
    label: "Fira Code",
    stack: "'Fira Code', 'JetBrains Mono', monospace",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600;700&display=swap",
  },
  {
    label: "Roboto Mono",
    stack: "'Roboto Mono', 'JetBrains Mono', monospace",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400;500;600;700&display=swap",
  },
  {
    label: "Source Code Pro",
    stack: "'Source Code Pro', 'JetBrains Mono', monospace",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=Source+Code+Pro:wght@400;500;600;700&display=swap",
  },
  {
    label: "IBM Plex Mono",
    stack: "'IBM Plex Mono', 'JetBrains Mono', monospace",
    googleFontsUrl: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&display=swap",
  },
  {
    label: "System Default",
    stack: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
];

export const TYPING_FONT_LABELS: string[] = TYPING_FONTS.map((f) => f.label);

/**
 * The font stack for a typing font.
 *
 * Takes a label from the settings — "JetBrains Mono" — and returns the stack the
 * CSS and the canvas should both use.
 *
 * A stack is passed through untouched. The callers that build their own stack
 * (the Urdu one, say) need the canvas and the CSS to agree exactly, and a stack
 * that has been wrapped in quotes as though it were a label is not a font at
 * all: `ctx.font` rejects it, keeps whatever font it had before, and the
 * character measurements come back wrong. The symptom is a passage that refuses
 * to wrap — one very long line, running off both edges of the screen.
 */
export function fontStack(label: string): string {
  const found = TYPING_FONTS.find((f) => f.label === label);
  if (found) return found.stack;

  /* A stack, not a label. */
  if (label.includes(",")) return label;

  return `'${label}', 'JetBrains Mono', monospace`;
}

/**
 * The Urdu families, as a concrete stack.
 *
 * The stylesheet keeps them in a custom property, because that is where a
 * theme can change them. A canvas cannot read a custom property — `ctx.font`
 * takes a real font shorthand — so the value is resolved here and inlined.
 *
 * Returns an empty string when there is no document to read from, which is the
 * case in the test environment; the caller then falls back to the Latin stack.
 */
export function urduFontStack(): string {
  if (typeof window === "undefined" || !document?.documentElement) return "";
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--font-urdu");
  return raw.trim();
}

const loadedFonts = new Set<string>();

export function loadFont(label: string): void {
  const font = TYPING_FONTS.find((f) => f.label === label);
  if (!font?.googleFontsUrl || loadedFonts.has(label)) return;
  loadedFonts.add(label);
  if (!document.querySelector('link[data-typing-fonts]')) {
    const preconnect = document.createElement("link");
    preconnect.rel = "preconnect";
    preconnect.href = "https://fonts.gstatic.com";
    preconnect.crossOrigin = "anonymous";
    document.head.appendChild(preconnect);
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = font.googleFontsUrl;
  link.dataset.typingFonts = "true";
  document.head.appendChild(link);
}