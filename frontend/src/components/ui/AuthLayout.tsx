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
    <div className="auth-page">
      <div className="auth-frame">
        <section className="auth-showcase" aria-label="About EyerType">
          <Link to="/" className="auth-brand" aria-label="EyerType home">
            <span
              className="auth-brand-mark"
              aria-hidden="true"
            >
              <ThemeLogo alt="" className="h-full w-full object-contain" variant="light" />
            </span>
            <span>EyerType</span>
          </Link>

          <div className="auth-showcase-copy">
            <span className="auth-eyebrow">YOUR NEXT PERSONAL BEST</span>
            <h2>Make every<br />keystroke count.</h2>
            <p>Build your rhythm, measure your progress, and find your flow.</p>
          </div>

          <div className="auth-preview" aria-hidden="true">
            <div className="auth-preview-top">
              <span>YOUR TYPING JOURNEY</span>
              <span className="auth-live-dot" />
            </div>
            <div className="auth-preview-stat">
              <strong>01</strong>
              <span><b>Find your pace</b><small>One focused session at a time</small></span>
            </div>
            <div className="auth-preview-track"><span /></div>
            <div className="auth-preview-bottom"><span>Practice</span><span>Progress</span><span>Personal bests</span></div>
          </div>

          <p className="auth-showcase-note">A calmer way to get faster.</p>
        </section>

        <section className="auth-content">
          <div className="auth-heading">
            <span className="auth-eyebrow">WELCOME TO EYERTYPE</span>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>

          <div className="auth-card">{children}</div>

          {footer && <p className="auth-footer">{footer}</p>}
        </section>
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
