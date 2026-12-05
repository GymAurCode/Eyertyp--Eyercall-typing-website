import type { InputHTMLAttributes, ReactNode } from "react";

export interface GlassInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
}

export function GlassInput({
  label,
  hint,
  error,
  hideLabel,
  ...rest
}: GlassInputProps) {
  const id = (rest as { id?: string }).id ?? `glass-input-${Math.random().toString(36).slice(2)}`;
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
      <input
        {...rest}
        id={id}
        className="lg-input"
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
      />
      {error && (
        <span className="field-error" id={errorId} role="alert">
          {error}
        </span>
      )}
      {hint && (
        <span className="field-hint" id={hintId}>{hint}</span>
      )}
    </div>
  );
}
