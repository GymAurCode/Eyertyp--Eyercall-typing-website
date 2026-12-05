import type { ReactNode } from "react";

export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps {
  children: ReactNode;
  className?: string;
  padding?: CardPadding;
  /** Adds a hover border highlight — use for clickable cards. */
  interactive?: boolean;
}

const PADDING: Record<CardPadding, string> = {
  none: "card-flush",
  sm: "!p-4",
  md: "!p-5",
  lg: "!p-6",
};

export function Card({
  children,
  className = "",
  padding = "md",
  interactive = false,
}: CardProps) {
  const classes = [
    "card",
    PADDING[padding],
    interactive ? "transition-colors duration-150 hover:border-[var(--border-strong)]" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <div className={classes}>{children}</div>;
}

export interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function CardHeader({ title, subtitle, actions }: CardHeaderProps) {
  return (
    <div className="card-header">
      <div className="min-w-0">
        <h2 className="card-title">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
