import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { authApi } from "../api/endpoints";
import { TurnstileWidget } from "../components/auth/TurnstileWidget";
import { AuthShell, Button, FormError, Input } from "../components/ui";
import { isTurnstileRequired } from "../lib/turnstile";
import { authReturnTo } from "../lib/authNavigation";

export default function ForgotPasswordPage() {
  const location = useLocation();
  const returnTo = authReturnTo(location.state, location.search);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!event.currentTarget.checkValidity()) {
      setError("Enter a valid email address.");
      return;
    }
    if (isTurnstileRequired && !turnstileToken) {
      setError("Please complete the security check first.");
      return;
    }

    setSubmitting(true);
    try {
      await authApi.requestPasswordReset({
        email: email.trim(),
        turnstile_token: turnstileToken,
      });
      setSent(true);
      setResetSignal((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the reset link.");
      setResetSignal((value) => value + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={sent ? "Check your inbox" : "Reset your password"}
      subtitle={
        sent
          ? "If an account matches that email, a secure reset link is on its way."
          : "Enter the email address on your account and we’ll send a secure reset link."
      }
      footer={<Link to="/login" state={{ returnTo }}>Back to log in</Link>}
    >
      {sent ? (
        <div className="auth-success">
          <CheckCircle2 className="auth-success__icon" size={25} aria-hidden="true" />
          <p className="verify-email-page__status" role="status">
            Check your inbox and spam folder. For your security, we don’t reveal whether an
            address has an EyerType account.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form flex flex-col" noValidate>
          <FormError message={error} />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            required
            autoComplete="email"
            name="email"
            disabled={submitting}
          />
          <TurnstileWidget
            action="password_reset_request"
            onToken={setTurnstileToken}
            resetSignal={resetSignal}
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            loading={submitting}
            disabled={submitting}
          >
            {submitting ? "Sending link…" : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
