import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Canonical palette — always reach for these rather than raw hex.
        bg: "var(--bg)",
        "bg-secondary": "var(--bg-secondary)",
        surface: "var(--surface)",
        "surface-raised": "var(--surface-raised)",
        "surface-hover": "var(--surface-hover)",
        border: "var(--border)",
        "border-strong": "var(--border-strong)",
        text: "var(--text)",
        "text-muted": "var(--text-muted)",
        "text-subtle": "var(--text-subtle)",
        accent: "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "accent-soft": "var(--accent-soft)",
        correct: "var(--correct)",
        incorrect: "var(--incorrect)",
        extra: "var(--extra)",
        caret: "var(--caret)",
        warning: "var(--warning)",
        overlay: "var(--overlay)",

        /* Legacy aliases — kept so unmigrated pages keep compiling. */
        main: "var(--main)",
        sub: "var(--sub)",
        "sub-alt": "var(--sub-alt)",
        ink: "var(--ink)",
        "ink-soft": "var(--ink-soft)",
        "card-bg": "var(--card-bg)",
        "card-border": "var(--card-border)",
        "bg-alt": "var(--bg-alt)",
        panel: "var(--panel)",
        "sidebar-bg": "var(--sidebar-bg)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
      fontSize: {
        "2xs": ["var(--text-2xs)", { lineHeight: "1.4" }],
        xs: ["var(--text-xs)", { lineHeight: "1.45" }],
        sm: ["var(--text-sm)", { lineHeight: "1.5" }],
        base: ["var(--text-base)", { lineHeight: "1.5" }],
        md: ["var(--text-md)", { lineHeight: "1.5" }],
        lg: ["var(--text-lg)", { lineHeight: "1.35" }],
        xl: ["var(--text-xl)", { lineHeight: "1.25" }],
        "2xl": ["var(--text-2xl)", { lineHeight: "1.2" }],
        "3xl": ["var(--text-3xl)", { lineHeight: "1.1" }],
        typing: "var(--font-size)",
      },
      spacing: {
        0.5: "var(--space-1)",
        1: "var(--space-2)",
        1.5: "var(--space-3)",
        2: "var(--space-4)",
        3: "var(--space-5)",
        4: "var(--space-6)",
        5: "var(--space-7)",
        6: "var(--space-8)",
        7: "var(--space-9)",
        8: "var(--space-10)",
      },
      borderRadius: {
        DEFAULT: "var(--radius)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        pill: "var(--radius-full)",
        full: "var(--radius-full)",
      },
      transitionDuration: {
        DEFAULT: "160ms",
        fast: "120ms",
        slow: "220ms",
      },
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      boxShadow: {
        popover: "0 8px 28px hsl(var(--shadow-color) / 0.22)",
      },
      keyframes: {
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        shimmer: "skeletonShimmer 1.4s infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
