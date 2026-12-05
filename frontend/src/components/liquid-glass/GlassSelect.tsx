import type { SelectHTMLAttributes, ReactNode } from "react";

export interface GlassSelectOption {
  value: string;
  label: string;
}

export interface GlassSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "className"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  options: GlassSelectOption[];
}

export function GlassSelect({
  label,
  hint,
  error,
  hideLabel,
  options,
  ...rest
}: GlassSelectProps) {
  const id = (rest as { id?: string }).id ?? `glass-select-${Math.random().toString(36).slice(2)}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field">
      {label && (
        <label className={hideLabel ? "sr-only" : "field-label"} htmlFor={id}>
          {label}
        </label>
      )}
      <select {...rest} id={id} className="lg-select" aria-describedby={describedBy}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <span className="field-error" id={errorId} role="alert">{error}</span>
      )}
      {hint && (
        <span className="field-hint" id={hintId}>{hint}</span>
      )}
    </div>
  );
}
