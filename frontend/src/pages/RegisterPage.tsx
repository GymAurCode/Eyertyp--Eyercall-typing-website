import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
import { useTurnstileToken } from "../hooks/useTurnstileToken";

const MIN_PASSWORD_LENGTH = 8;

/** Rough strength signal for the meter; never sent to the server. */
function scorePassword(value: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!value) return { score: 0, label: "" };

  let score = 0;
  if (value.length >= MIN_PASSWORD_LENGTH) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z0-9]/.test(value)) score += 1;

  const label = ["Too short", "Weak", "Good", "Strong"][score];
  return { score: Math.min(score, 3) as 0 | 1 | 2 | 3, label };
}

const STRENGTH_TONE = ["", "incorrect", "warning", "correct"] as const;

export default function RegisterPage() {
  const { register, googleLogin, error, clearError } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = authReturnTo(location.state, location.search);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const {
    token: turnstileToken,
    resetSignal,
    onToken: handleToken,
    reset: resetTurnstile,
    getFreshToken,
  } = useTurnstileToken();
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const redirectedRef = useRef(false);

  const finishGoogleSignup = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    navigate(returnTo, { replace: true });
  }, [navigate, returnTo]);

  const handleGoogleCredential = useCallback(async (credential: string) => {
    if (submittingGoogle) return;
    setLocalError(null);
    setSubmittingGoogle(true);
    if (isTurnstileRequired && !turnstileToken) {
      setSubmittingGoogle(false);
      setLocalError("Complete the security check before continuing with Google.");
      return;
    }
    let freshToken = turnstileToken;
    if (isTurnstileRequired) {
      try {
        freshToken = await getFreshToken();
      } catch {
        setSubmittingGoogle(false);
        setLocalError("The security check could not be refreshed. Please try again.");
        return;
      }
    }
    const result = await googleLogin(credential, freshToken);
    setSubmittingGoogle(false);
    resetTurnstile();
    if (result && "access_token" in result) {
      setSuccessMessage("Your verified Google account is ready. Welcome to EyerType.");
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
      setLocalError(useAuthStore.getState().error ?? "Google sign-up could not be completed.");
    }
  }, [googleLogin, submittingGoogle, turnstileToken, getFreshToken, resetTurnstile, navigate, returnTo]);

  const strength = useMemo(() => scorePassword(password), [password]);
  const confirmError =
    confirm && confirm !== password ? "Passwords do not match." : null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);

    if (!e.currentTarget.checkValidity()) {
      setLocalError("Check your username and email address, then try again.");
      return;
    }
    if (password !== confirm) {
      setLocalError("Passwords do not match.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setLocalError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (isTurnstileRequired && !turnstileToken) {
      setLocalError("Please complete the security check first.");
      return;
    }

    setSubmitting(true);
    const ok = await register(username, email, password, turnstileToken);
    setSubmitting(false);
    if (ok) {
      // The account exists but is unverified; the inbox screen can resend.
      navigate("/verify-email", { state: { email: email.trim(), returnTo } });
    } else {
      resetTurnstile();
    }
  };

  if (successMessage) {
    return (
      <AuthShell title="Creating your account">
        <AuthSuccessAnimation
          title="You're All Set!"
          message={successMessage}
          onComplete={finishGoogleSignup}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Save your tests, climb the leaderboard and earn achievements."
      footer={
        <AuthSwitch
          prefix="Already registered?"
          to="/login"
          linkLabel="Log in"
          state={{ returnTo }}
        />
      }
    >
      <form onSubmit={handleSubmit} className="auth-form flex flex-col" noValidate>
        <FormError message={error ?? localError} />

        <Input
          label="Username"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            clearError();
            setLocalError(null);
          }}
          required
          minLength={3}
          maxLength={32}
          autoComplete="username"
          name="username"
          hint="3–32 characters."
        />

        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearError();
            setLocalError(null);
          }}
          required
          autoComplete="email"
          name="email"
        />

        <div>
          <PasswordInput
            label="Password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError();
              setLocalError(null);
            }}
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            name="password"
          />

          {strength.label && (
            <div className="mt-2 flex items-center gap-2">
              <div className="flex flex-1 gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="h-1 flex-1 rounded-full transition-colors"
                    style={{
                      background:
                        strength.score > i
                          ? `var(--${STRENGTH_TONE[strength.score]})`
                          : "var(--border)",
                    }}
                  />
                ))}
              </div>
              <span
                className="text-2xs"
                style={{
                  color: `var(--${STRENGTH_TONE[strength.score]})`,
                }}
              >
                {strength.label}
              </span>
            </div>
          )}
        </div>

        <PasswordInput
          label="Confirm password"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            clearError();
            setLocalError(null);
          }}
          required
          autoComplete="new-password"
          name="confirm-password"
          error={confirmError ?? undefined}
        />

        <TurnstileWidget
          action="register"
          onToken={handleToken}
          resetSignal={resetSignal}
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={submitting}
          disabled={Boolean(confirmError)}
        >
          {submitting ? "Creating account…" : "Sign up"}
        </Button>
        <div className="auth-divider" aria-hidden="true"><span>or sign up with</span></div>
        <GoogleAuthButton onCredential={handleGoogleCredential} busy={submittingGoogle} />
        {submittingGoogle && <span className="auth-google-status" role="status">Confirming your Google account…</span>}
      </form>
    </AuthShell>
  );
}
