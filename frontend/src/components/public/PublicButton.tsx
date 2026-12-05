import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

export type PublicButtonVariant = "primary" | "secondary" | "ghost";

interface SharedProps {
  variant?: PublicButtonVariant;
  children: ReactNode;
  className?: string;
  icon?: ReactNode;
  iconAfter?: ReactNode;
  small?: boolean;
}

export type PublicButtonProps = SharedProps &
  ButtonHTMLAttributes<HTMLButtonElement>;

export type PublicLinkButtonProps = SharedProps & LinkProps;

function classesFor(
  variant: PublicButtonVariant,
  className: string,
  small: boolean,
) {
  return [
    "pub-button",
    "pub-glass",
    `pub-button--${variant}`,
    small ? "pub-button--small" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The shared public-site button, styled as a translucent glass control. */
export function PublicButton({
  variant = "primary",
  children,
  className = "",
  icon,
  iconAfter,
  small = false,
  type = "button",
  ...props
}: PublicButtonProps) {
  return (
    <button
      type={type}
      className={classesFor(variant, className, small)}
      {...props}
    >
      {icon && (
        <span className="pub-button-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
      {iconAfter && (
        <span className="pub-button-icon" aria-hidden="true">
          {iconAfter}
        </span>
      )}
    </button>
  );
}

/** Link variant of the same button, for in-app navigation. */
export function PublicLinkButton({
  variant = "primary",
  children,
  className = "",
  icon,
  iconAfter,
  small = false,
  to,
  ...props
}: PublicLinkButtonProps) {
  return (
    <Link to={to} className={classesFor(variant, className, small)} {...props}>
      {icon && (
        <span className="pub-button-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
      {iconAfter && (
        <span className="pub-button-icon" aria-hidden="true">
          {iconAfter}
        </span>
      )}
    </Link>
  );
}
