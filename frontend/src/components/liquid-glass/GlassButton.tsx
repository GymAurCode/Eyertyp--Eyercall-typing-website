import type { ButtonHTMLAttributes, ReactNode } from "react";
import { forwardRef } from "react";

export type GlassButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type GlassButtonSize = "sm" | "md" | "lg";

export interface GlassButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  iconOnly?: boolean;
  block?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

const VARIANT_CLASS: Record<GlassButtonVariant, string> = {
  primary: "lg-btn-primary",
  secondary: "lg-btn-secondary",
  ghost: "lg-btn-ghost",
  danger: "lg-btn-danger",
};

const SIZE_CLASS: Record<GlassButtonSize, string> = {
  sm: "lg-btn-sm",
  md: "",
  lg: "lg-btn-lg",
};

export const GlassButton = forwardRef<HTMLButtonElement, GlassButtonProps>(
  function GlassButton(
    {
      variant = "secondary",
      size = "md",
      iconOnly = false,
      block = false,
      loading = false,
      disabled,
      className = "",
      type = "button",
      children,
      ...rest
    },
    ref,
  ) {
    const classes = [
      "lg-btn lg-hover",
      VARIANT_CLASS[variant],
      SIZE_CLASS[size],
      iconOnly ? "lg-btn-icon" : "",
      block ? "w-full" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        ref={ref}
        type={type}
        className={classes}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...rest}
      >
        {loading && (
          <span className="lg-btn-loading" aria-hidden="true" />
        )}
        {!loading && children}
      </button>
    );
  },
);
