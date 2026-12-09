import { useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { authApi } from "../api/endpoints";
import { AuthShell, Button, FormError, PasswordInput } from "../components/ui";
import { authReturnTo } from "../lib/authNavigation";

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const returnTo = authReturnTo(location.state, location.search);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmError = confirm && confirm !== password ? "Passwords do not match." : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, password });
      setComplete(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not reset your password.");
    } finally {
      setSubmitting(false);
    }
  };

  const invalidLink = !token;

  return (
    <AuthShell
      title={complete ? "Password updated" : invalidLink ? "Reset link unavailable" : "Choose a new password"}
      subtitle={
        complete
          ? "Your password has been changed. Sign in with your new password to continue."
          : invalidLink
            ? "This reset link is missing or invalid. Request a fresh link to continue."
            : "Use at least 8 characters for your new password."
      }
      footer={<Link to="/login" state={{ returnTo }}>Back to log in</Link>}
    >
      {complete ? (
        <div className="auth-success">
          <CheckCircle2 className="auth-success__icon" size={25} aria-hidden="true" />
          <Link
            className="btn btn-primary btn-lg btn-block"
            to="/login"
            state={{ returnTo }}
          >
            Log in
          </Link>
        </div>
      ) : invalidLink ? (
        <div className="auth-success">
          <Link className="auth-inline-link" to="/forgot-password" state={{ returnTo }}>
            Request a new reset link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form flex flex-col" noValidate>
          <FormError message={error} />
          {error && (
            <Link className="auth-inline-link" to="/forgot-password" state={{ returnTo }}>
              Request a fresh reset link
            </Link>
          )}
          <PasswordInput
            label="New password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            name="new-password"
            disabled={submitting}
            hint="At least 8 characters."
          />
          <PasswordInput
            label="Confirm new password"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              setError(null);
            }}
            required
            autoComplete="new-password"
            name="confirm-password"
            error={confirmError ?? undefined}
            disabled={submitting}
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            loading={submitting}
            disabled={submitting || Boolean(confirmError)}
          >
            {submitting ? "Updating password…" : "Update password"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
