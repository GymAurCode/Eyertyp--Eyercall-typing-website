import type { ReactNode } from "react";

export interface GlassToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  children?: ReactNode;
}

export function GlassToggle({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  children,
}: GlassToggleProps) {
  const name = ariaLabel ?? label ?? "Toggle";
  const control = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? (children ? undefined : name)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="toggle"
      data-state={checked ? "on" : "off"}
    >
      <span className="toggle-thumb" />
    </button>
  );

  if (!children) return control;

  return (
    <div className="flex items-center justify-between gap-6">
      <label
        className="cursor-pointer text-sm text-[var(--text)] select-none"
      >
        {children}
      </label>
      {control}
    </div>
  );
}

export interface GlassSwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

export function GlassSwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: GlassSwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-6 py-3.5">
      <div className="min-w-0">
        <div className="text-sm text-[var(--text)]">{label}</div>
        {description && (
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
            {description}
          </div>
        )}
      </div>
      <GlassToggle
        checked={checked}
        onChange={onChange}
        ariaLabel={label}
        disabled={disabled}
      />
    </div>
  );
}
