import type { ReactNode } from "react";
import { useId } from "react";

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
  /** Screen-reader text when `label` is an icon or abbreviated. */
  srLabel?: string;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string | number> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Required when there is no visible label for the group. */
  ariaLabel: string;
  size?: "sm" | "md";
  /**
   * Lets the options wrap onto a second row instead of forcing the control
   * wider than the page.
   *
   * Off by default: a two- or three-option control should stay on one line
   * everywhere. A filter with more options than a phone is wide — the Games
   * page has five categories, 515px of them — opts in, because a single
   * `nowrap` row there is the only thing on the page that can push the document
   * sideways.
   */
  wrap?: boolean;
}

/**
 * Tab-like group of options rendered as a single `radiogroup`, so arrow keys
 * and screen readers treat it like one control.
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  disabled = false,
  ariaLabel,
  size = "md",
  wrap = false,
}: SegmentedProps<T>) {
  const name = useId();

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`segmented${wrap ? " segmented-wrap" : ""}`}
      data-size={size}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            name={name}
            aria-checked={active}
            aria-label={opt.srLabel}
            disabled={disabled || opt.disabled}
            data-active={active}
            onClick={() => onChange(opt.value)}
            className={`segmented-item${size === "sm" ? " !h-6 !px-2" : ""}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface BadgeProps {
  children: ReactNode;
  tone?: "accent" | "success" | "danger" | "warning" | "neutral";
  className?: string;
}

export function Badge({ children, tone = "neutral", className = "" }: BadgeProps) {
  return <span className={`badge badge-${tone} ${className}`.trim()}>{children}</span>;
}

export interface StatProps {
  label: ReactNode;
  value: ReactNode;
  size?: "sm" | "md";
  tone?: "default" | "muted" | "accent" | "correct" | "incorrect";
  className?: string;
}

const STAT_TONE: Record<NonNullable<StatProps["tone"]>, string | undefined> = {
  default: undefined,
  muted: "text-[var(--text-muted)]",
  accent: "text-[var(--accent)]",
  correct: "text-[var(--correct)]",
  incorrect: "text-[var(--incorrect)]",
};

export function Stat({
  label,
  value,
  size = "md",
  tone = "default",
  className = "",
}: StatProps) {
  return (
    <div className={`stat ${size === "sm" ? "stat-sm" : ""} ${className}`.trim()}>
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${STAT_TONE[tone] ?? ""}`.trim()}>{value}</span>
    </div>
  );
}

export interface SkeletonProps {
  className?: string;
  /** Pixel height of the placeholder bar. */
  height?: number;
}

export function Skeleton({ className = "", height }: SkeletonProps) {
  return (
    <div
      className={`skeleton ${className}`.trim()}
      style={height ? { height: `${height}px` } : undefined}
      aria-hidden="true"
    />
  );
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <p className="empty-title">{title}</p>
      {body && <p className="empty-body">{body}</p>}
      {action}
    </div>
  );
}

export interface TooltipProps {
  content: string;
  children: ReactNode;
}

export function Tooltip({ content, children }: TooltipProps) {
  return (
    <span className="tooltip" title={content}>
      {children}
      <span role="tooltip" className="tooltip-content">
        {content}
      </span>
    </span>
  );
}
