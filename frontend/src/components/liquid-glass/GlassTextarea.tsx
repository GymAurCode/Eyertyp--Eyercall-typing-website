import type { TextareaHTMLAttributes, ReactNode } from "react";

export interface GlassTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "className"> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
}

export function GlassTextarea({
  label,
  hint,
  error,
  hideLabel,
  ...rest
}: GlassTextareaProps) {
  const id = (rest as { id?: string }).id ?? `glass-textarea-${Math.random().toString(36).slice(2)}`;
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
      <textarea
        {...rest}
        id={id}
        className="lg-textarea"
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
      />
      {error && (
        <span className="field-error" id={errorId} role="alert">{error}</span>
      )}
      {hint && (
        <span className="field-hint" id={hintId}>{hint}</span>
      )}
    </div>
  );
}
