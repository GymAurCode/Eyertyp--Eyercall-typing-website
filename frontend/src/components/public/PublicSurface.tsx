import type { HTMLAttributes } from "react";

export type PublicSurfaceDepth = "flat" | "raised" | "inset";
export type PublicSurfaceTone = "neutral" | "teal" | "yellow";

export interface PublicSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /** How far the panel sits above the atmospheric background. */
  depth?: PublicSurfaceDepth;
  /** Which brand light catches the panel's edge. */
  tone?: PublicSurfaceTone;
  /** Adds the shared hover lift and brighter specular edge. */
  interactive?: boolean;
}

/**
 * The public site's reusable glass primitive.
 *
 * Home, About and Contact all build their panels from this one material so a
 * change to the lighting, radius or edge is made once in `public.css` rather
 * than being patched onto each page.
 */
export function PublicSurface({
  depth = "raised",
  tone = "neutral",
  interactive = false,
  className = "",
  ...props
}: PublicSurfaceProps) {
  const classes = [
    "pub-glass",
    `pub-glass--${depth}`,
    tone !== "neutral" ? `pub-glass--${tone}` : "",
    interactive ? "pub-glass--interactive" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <div className={classes} {...props} />;
}
