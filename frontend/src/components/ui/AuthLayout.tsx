import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import ThemeLogo from "../ThemeLogo";

/**
 * Shared chrome for the sign-in / sign-up screens. Keeps both forms on the same
 * width, spacing and heading hierarchy.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="page">
      <div className="container">
        <div className="mx-auto flex w-full max-w-sm flex-col">
          <div className="mb-8 flex flex-col items-center text-center">
            <span
              className="mb-4 flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)]"
              aria-hidden="true"
            >
              <ThemeLogo alt="" className="h-full w-full object-contain" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {subtitle && (
              <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
            )}
          </div>

          <div className="card">{children}</div>

          {footer && (
            <p className="mt-6 text-center text-sm text-[var(--text-muted)]">
              {footer}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Inline form-level error, wired to the form via role="alert". */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="notice notice-danger" role="alert">
      {message}
    </div>
  );
}

/** Footer line linking to the counterpart form. */
export function AuthSwitch({
  prefix,
  to,
  linkLabel,
}: {
  prefix: string;
  to: string;
  linkLabel: string;
}) {
  return (
    <>
      {prefix}{" "}
      <Link to={to} className="font-medium text-[var(--accent)] hover:underline">
        {linkLabel}
      </Link>
    </>
  );
}
