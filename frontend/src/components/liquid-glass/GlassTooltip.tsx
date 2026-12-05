import type { ReactNode } from "react";

export interface GlassTooltipProps {
  content: string;
  children: ReactNode;
}

export function GlassTooltip({ content, children }: GlassTooltipProps) {
  return (
    <span className="lg-tooltip" aria-label={content}>
      {children}
      <span role="tooltip" className="lg-tooltip-content">
        {content}
      </span>
    </span>
  );
}
