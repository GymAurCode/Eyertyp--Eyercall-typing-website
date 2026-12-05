import { useId, type ReactNode } from "react";

export interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name. Use `label` for the visible row text, or `aria-label`. */
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  children?: ReactNode;
}

/**
 * Switch built from a real `<button role="switch">` so it is reachable by
 * keyboard (Space/Enter) and announced correctly by screen readers.
 */
export function Toggle({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  children,
}: ToggleProps) {
  const name = ariaLabel ?? label ?? "Toggle";
  const id = useId();

  const control = (
    <button
      id={id}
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
        htmlFor={id}
        className="cursor-pointer text-sm text-[var(--text)] select-none"
      >
        {children}
      </label>
      {control}
    </div>
  );
}

export interface SwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

/** A settings row: label + optional description on the left, toggle on the right. */
export function SwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: SwitchRowProps) {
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
      <Toggle
        checked={checked}
        onChange={onChange}
        ariaLabel={label}
        disabled={disabled}
      />
    </div>
  );
}
