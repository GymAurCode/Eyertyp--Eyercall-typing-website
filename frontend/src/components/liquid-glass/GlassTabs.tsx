import type { ReactNode } from "react";

export interface GlassTabsProps {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: ReactNode; disabled?: boolean }>;
  className?: string;
  /** Required when there is no visible label for the group. */
  ariaLabel: string;
}

export function GlassTabs({
  value,
  onChange,
  options,
  className = "",
  ariaLabel,
}: GlassTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`lg-tabs ${className}`.trim()}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            role="tab"
            type="button"
            aria-selected={active}
            aria-disabled={opt.disabled || undefined}
            disabled={opt.disabled}
            onClick={() => !opt.disabled && onChange(opt.value)}
            className={`lg-tab${active ? " is-active" : ""} ${opt.disabled ? " opacity-40 cursor-not-allowed" : ""}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface GlassTabPanelProps {
  value: string;
  children: ReactNode;
}

export function GlassTabPanel({ value, children }: GlassTabPanelProps) {
  return <div hidden={value === ""}>{children}</div>;
}
