import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import {
  AuthShell,
  AuthSwitch,
  Button,
  FormError,
  Input,
  PasswordInput,
} from "../components/ui";
import { TurnstileWidget } from "../components/auth/TurnstileWidget";
import { isTurnstileRequired } from "../lib/turnstile";
import { authReturnTo } from "../lib/authNavigation";
import { GoogleAuthButton } from "../components/auth/GoogleAuthButton";
import { AuthSuccessAnimation } from "../components/auth/AuthSuccessAnimation";

export default function LoginPage() {
  const { login, googleLogin, error, clearError } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = authReturnTo(location.state, location.search);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [successTitle, setSuccessTitle] = useState("Welcome Back!");
  const redirectedRef = useRef(false);

  const handleToken = useCallback((token: string | null) => setTurnstileToken(token), []);
  const finishLogin = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    navigate(returnTo, { replace: true });
  }, [navigate, returnTo]);

  const handleGoogleCredential = useCallback(async (credential: string) => {
    if (submitting) return;
    setLocalError(null);
    setSubmitting(true);
    if (isTurnstileRequired && !turnstileToken) {
      setSubmitting(false);
      setLocalError("Complete the security check before continuing with Google.");
      return;
    }
    const result = await googleLogin(credential, turnstileToken);
    setSubmitting(false);
    setResetSignal((value) => value + 1);
    if (result && "access_token" in result) {
      setSuccessTitle("You're All Set!");
      setSuccessMessage("Your Google account is securely connected. You’re ready to continue.");
    } else if (result?.status === "verification_required") {
      navigate("/verify-email", {
        state: {
          email: result.email,
          returnTo,
          googleVerification: true,
          resendAvailableSeconds: result.resend_available_seconds,
          googleCredential: credential,
        },
      });
    } else {
      setLocalError(useAuthStore.getState().error ?? "Google sign-in could not be completed.");
    }
  }, [googleLogin, submitting, turnstileToken, navigate, returnTo]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!identifier.trim() || !password) {
      setLocalError("Enter your username or email and password.");
      return;
    }
    if (isTurnstileRequired && !turnstileToken) {
      setLocalError("Please complete the security check first.");
      return;
    }
    setSubmitting(true);
    const ok = await login(identifier, password, turnstileToken);
    setSubmitting(false);
    if (ok) {
      setSuccessTitle("Welcome Back!");
      setSuccessMessage("Your account is ready. It’s good to have you back.");
    } else {
      setLocalError(useAuthStore.getState().error ?? "Unable to log in. Please check your credentials and try again.");
      // A Turnstile token is single-use, so a failed attempt needs a new one.
      setResetSignal((value) => value + 1);
    }
  };

  if (successMessage) {
    return (
      <AuthShell title="Signing you in">
        <AuthSuccessAnimation
          title={successTitle}
          message={successMessage}
          onComplete={finishLogin}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to save your results and track your progress."
      footer={
        <AuthSwitch
          prefix="New here?"
          to="/register"
          linkLabel="Create an account"
          state={{ returnTo }}
        />
      }
    >
      <form onSubmit={handleSubmit} className="auth-form flex flex-col" noValidate>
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
          autoComplete="username"
          name="username"
        />

        <PasswordInput
          label="Password"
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

        <div className="auth-form-links">
          <Link to="/forgot-password" state={{ returnTo }}>Forgot password?</Link>
        </div>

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
        <div className="auth-divider" aria-hidden="true"><span>or continue with</span></div>
        <GoogleAuthButton onCredential={handleGoogleCredential} busy={submitting} />
      </form>
    </AuthShell>
  );
}
