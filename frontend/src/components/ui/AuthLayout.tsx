import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link } from "react-router-dom";
import ThemeLogo from "../ThemeLogo";
import { Field } from "./Input";

/**
 * Focused, viewport-sized chrome shared by every authentication screen.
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
    <main className="auth-page">
      <div className="auth-atmosphere" aria-hidden="true">
        <div className="auth-orbit auth-orbit--one" />
        <div className="auth-orbit auth-orbit--two" />
      </div>
      <header className="auth-topbar">
        <Link to="/" className="auth-brand" aria-label="EyerType home">
          <span className="auth-brand-mark" aria-hidden="true">
            <ThemeLogo alt="" className="h-full w-full object-contain" variant="light" />
          </span>
          <span>EyerType</span>
        </Link>
        <Link to="/dashboard" className="auth-back-link">Back to dashboard</Link>
      </header>

      <section className="auth-content" aria-labelledby="auth-title">
        <div className="auth-panel">
          <div className="auth-heading">
            <span className="auth-eyebrow">EYERTYPE ACCOUNT</span>
            <h1 id="auth-title">{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>

          <div className="auth-card">{children}</div>

          {footer && <p className="auth-footer">{footer}</p>}
        </div>
      </section>
    </main>
  );
}

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
}

export function PasswordInput({ label, hint, error, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <span className="auth-password-control">
          <input
            {...props}
            id={id}
            type={visible ? "text" : "password"}
            className="input"
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          />
          <button
            type="button"
            className="auth-password-toggle"
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        </span>
      )}
    </Field>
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
  state,
}: {
  prefix: string;
  to: string;
  linkLabel: string;
  state?: { returnTo: string };
}) {
  return (
    <>
      {prefix}{" "}
      <Link to={to} state={state} className="font-medium text-[var(--accent)] hover:underline">
        {linkLabel}
      </Link>
    </>
  );
}
