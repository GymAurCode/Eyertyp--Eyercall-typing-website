import type { CSSProperties, InputHTMLAttributes, ReactNode } from "react";

export interface GlassSliderProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "className" | "type" | "value" | "defaultValue" | "onChange"
  > {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  label?: ReactNode;
  hint?: ReactNode;
  hideLabel?: boolean;
  /** Turns the raw number into the value shown beside the label. */
  formatValue?: (value: number) => string;
}

/**
 * A range control in the same material as the rest of the glass system. The
 * filled portion is a gradient whose stop comes from `--lg-slider-progress`, so
 * the track follows the value without a second DOM node or a re-render per
 * pixel of thumb travel.
 */
export function GlassSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  label,
  hint,
  hideLabel,
  formatValue,
  ...rest
}: GlassSliderProps) {
  const id = rest.id ?? `glass-slider-${Math.random().toString(36).slice(2)}`;
  const span = max - min || 1;
  const percent = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div className="field">
      {label && (
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <label className={hideLabel ? "sr-only" : "field-label"} htmlFor={id}>
            {label}
          </label>
          {formatValue && (
            <span className="text-sm font-semibold text-[var(--accent)]">
              {formatValue(value)}
            </span>
          )}
        </div>
      )}
      <input
        {...rest}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-describedby={hintId}
        onChange={(event) => onChange(Number(event.target.value))}
        className="lg-slider range"
        style={{ "--lg-slider-progress": `${percent}%` } as CSSProperties}
      />
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
