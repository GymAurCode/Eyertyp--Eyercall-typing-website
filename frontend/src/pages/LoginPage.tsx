import { useCallback, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import {
  AuthShell,
  AuthSwitch,
  Button,
  FormError,
  Input,
} from "../components/ui";
import { TurnstileWidget } from "../components/auth/TurnstileWidget";
import { isTurnstileEnabled } from "../lib/turnstile";

export default function LoginPage() {
  const { login, error, clearError } = useAuthStore();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const handleToken = useCallback((token: string | null) => setTurnstileToken(token), []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (isTurnstileEnabled && !turnstileToken) {
      setLocalError("Please complete the security check first.");
      return;
    }
    setSubmitting(true);
    const ok = await login(identifier, password, turnstileToken);
    setSubmitting(false);
    if (ok) {
      navigate("/dashboard");
    } else {
      // A Turnstile token is single-use, so a failed attempt needs a new one.
      setResetSignal((value) => value + 1);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to save your results and track your progress."
      footer={<AuthSwitch prefix="New here?" to="/register" linkLabel="Create an account" />}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <FormError message={error ?? localError} />

        <Input
          label="Username or email"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            clearError();
            setLocalError(null);
          }}
          required
          autoFocus
          autoComplete="username"
          name="username"
        />

        <Input
          label="Password"
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearError();
            setLocalError(null);
          }}
          required
          autoComplete="current-password"
          name="password"
        />

        <TurnstileWidget
          action="login"
          onToken={handleToken}
          resetSignal={resetSignal}
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={submitting}
        >
          {submitting ? "Signing in…" : "Log in"}
        </Button>
      </form>
    </AuthShell>
  );
}
