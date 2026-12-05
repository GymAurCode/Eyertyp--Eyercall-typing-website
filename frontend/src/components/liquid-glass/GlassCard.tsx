import type { ReactNode } from "react";

export interface GlassCardProps {
  children: ReactNode;
  className?: string;
  /** Padding variant. */
  padding?: "none" | "sm" | "md" | "lg";
  /** Stronger glass fill and blur for modals/critical surfaces. */
  strong?: boolean;
  /** Thin glass for subtle overlays. */
  thin?: boolean;
  /** Hover lift + shadow. Only for interactive surfaces that hold no body text. */
  hover?: boolean;
}

export function GlassCard({
  children,
  className = "",
  padding = "md",
  strong = false,
  thin = false,
  hover = false,
}: GlassCardProps) {
  const PADDING: Record<string, string> = {
    none: "p-0",
    sm: "p-4",
    md: "p-5",
    lg: "p-6",
  };

  const classes = [
    "glass",
    strong ? "glass-strong" : "",
    thin ? "glass-thin" : "",
    hover ? "glass-hover" : "",
    PADDING[padding],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <div className={classes}>{children}</div>;
}
