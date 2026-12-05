import type { ReactNode } from "react";

export interface GlassProgressProps {
  value: number;
  max?: number;
  className?: string;
  /** Accessible label. */
  label?: string;
}

export function GlassProgress({
  value,
  max = 100,
  className = "",
  label,
}: GlassProgressProps) {
  const percent = Math.min(100, Math.max(0, (value / max) * 100));

  return (
    <div className={`lg-progress ${className}`.trim()} role="progressbar">
      <div
        className="lg-progress-fill"
        style={{ width: `${percent}%` }}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label}
      />
    </div>
  );
}

export interface GlassStatProps {
  label: ReactNode;
  value: ReactNode;
  size?: "sm" | "md";
  tone?: "default" | "muted" | "accent" | "correct" | "incorrect";
  className?: string;
}

const STAT_TONE: Record<
  NonNullable<GlassStatProps["tone"]>,
  string | undefined
> = {
  default: undefined,
  muted: "text-[var(--text-muted)]",
  accent: "text-[var(--accent)]",
  correct: "text-[var(--correct)]",
  incorrect: "text-[var(--incorrect)]",
};

export function GlassStat({
  label,
  value,
  size = "md",
  tone = "default",
  className = "",
}: GlassStatProps) {
  return (
    <div className={`lg-stat ${size === "sm" ? "text-sm" : ""} ${className}`.trim()}>
      <span className="lg-stat-label">{label}</span>
      <span className={`lg-stat-value ${STAT_TONE[tone] ?? ""}`.trim()}>
        {value}
      </span>
    </div>
  );
}

export interface GlassBadgeProps {
  children: ReactNode;
  tone?: "accent" | "success" | "danger" | "warning" | "neutral";
  className?: string;
}

export function GlassBadge({
  children,
  tone = "neutral",
  className = "",
}: GlassBadgeProps) {
  return <span className={`lg-badge lg-badge-${tone} ${className}`.trim()}>{children}</span>;
}

export interface GlassEmptyStateProps {
  icon?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}

export function GlassEmptyState({
  icon,
  title,
  body,
  action,
}: GlassEmptyStateProps) {
  return (
    <div className="lg-empty">
      {icon && <div className="lg-empty-icon">{icon}</div>}
      <p className="lg-empty-title">{title}</p>
      {body && <p className="lg-empty-body">{body}</p>}
      {action}
    </div>
  );
}
