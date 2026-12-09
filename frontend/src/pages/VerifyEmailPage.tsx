import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Clock, MailCheck, XCircle } from "lucide-react";
import { authApi } from "../api/endpoints";
import { useAuthStore } from "../stores/authStore";
import { AuthShell, Button, FormError } from "../components/ui";
import { TurnstileWidget } from "../components/auth/TurnstileWidget";
import { isTurnstileRequired } from "../lib/turnstile";
import { useTurnstileToken } from "../hooks/useTurnstileToken";
import { authReturnTo } from "../lib/authNavigation";
import { AuthSuccessAnimation } from "../components/auth/AuthSuccessAnimation";

type LinkState = "checking" | "success" | "error";

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
}

function maskEmail(value: string): string {
  const [local = "", domain = ""] = value.split("@");
  if (!local || !domain) return value || "your email address";
  const visibleLocal = local.length > 2
    ? `${local[0]}${"•".repeat(Math.min(local.length - 2, 5))}${local[local.length - 1]}`
    : `${local[0]}•`;
  return `${visibleLocal}@${domain}`;
}

/**
 * Email-link landing page and post-signup inbox screen.
 *
 * A token in the query string is exchanged exactly once; the page never treats
 * the browser's own "verified" state as proof.
 */
export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = authReturnTo(location.state, location.search);
  const routeState = location.state as {
    email?: string;
    returnTo?: string;
    googleVerification?: boolean;
    googleCredential?: string;
    resendAvailableSeconds?: number;
  } | null;
  const user = useAuthStore((state) => state.user);
  const googleLogin = useAuthStore((state) => state.googleLogin);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const setUser = useAuthStore((state) => state.setUser);

  const [linkState, setLinkState] = useState<LinkState>(token ? "checking" : "success");
  const [linkMessage, setLinkMessage] = useState("");
  const [googleSuccess, setGoogleSuccess] = useState(false);
  const checkedRef = useRef("");
  const redirectedRef = useRef(false);
  const finishVerification = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    navigate(returnTo, { replace: true });
  }, [navigate, returnTo]);

  const [email, setEmail] = useState(
    routeState?.email ?? user?.email ?? "",
  );
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(routeState?.resendAvailableSeconds ?? 0);
  const {
    token: turnstileToken,
    resetSignal,
    onToken: handleToken,
    reset: resetTurnstile,
    getFreshToken,
  } = useTurnstileToken();

  // Exchange the link token exactly once (StrictMode re-runs effects in
  // development). There is deliberately no cleanup that drops the result: the
  // token is consumed server-side, so discarding the response would leave the
  // page on "Verifying..." forever. A link that is still in flight is waited
  // for instead of being restarted.
  useEffect(() => {
    if (!token || checkedRef.current === token) return;
    checkedRef.current = token;
    authApi
      .verifyEmail(token)
      .then(async (result) => {
        if (!result.is_email_verified) {
          throw new Error("Email verification could not be confirmed.");
        }
        setLinkMessage(result.message);
        if (result.user) {
          setUser(result.user);
        } else if (user) {
          const updated = await refreshUser();
          if (!updated?.is_email_verified) setUser({ ...user, is_email_verified: true });
        }
        setLinkState("success");
      })
      .catch((e: Error) => {
        setLinkState("error");
        setLinkMessage(e.message);
      });
  }, [token, user, refreshUser, setUser]);

  useEffect(() => {
    if (user?.email) setEmail((current) => current || user.email);
  }, [user?.email]);

  useEffect(() => {
    if (!user || user.is_email_verified) return;
    let cancelled = false;
    authApi
      .verificationStatus()
      .then((status) => {
        if (!cancelled) setCooldown(status.resend_available_seconds);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const counting = cooldown > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counting]);

  const resend = async () => {
    if (routeState?.googleVerification) {
      if (!routeState.googleCredential) {
        setError("Sign in with Google again to request another verification email.");
        return;
      }
      if (isTurnstileRequired && !turnstileToken) {
        setError("Please complete the security check first.");
        return;
      }
      setSending(true);
      setError(null);
      setSent(null);
      try {
        const freshToken = isTurnstileRequired
          ? await getFreshToken()
          : turnstileToken;
        const result = await googleLogin(routeState.googleCredential, freshToken);
        if (!result) {
          setError(useAuthStore.getState().error ?? "Google sign-in could not be completed.");
        } else if ("access_token" in result) {
          setGoogleSuccess(true);
        } else {
          setSent(`Verification email sent to ${maskEmail(result.email)}`);
          setEmail(result.email);
          setCooldown(result.resend_available_seconds);
        }
      } catch (reason) {
        setError((reason as Error).message);
      } finally {
        setSending(false);
        resetTurnstile();
      }
      return;
    }
    if (!user) {
      navigate("/login", { state: { returnTo } });
      return;
    }
    if (isTurnstileRequired && !turnstileToken) {
      setError("Please complete the security check first.");
      return;
    }
    setSending(true);
    setError(null);
    setSent(null);
    try {
      const result = await authApi.sendVerification(turnstileToken);
      setSent(`Verification email sent to ${maskEmail(result.email)}`);
      setEmail(result.email);
      setCooldown(result.resend_available_seconds || 60);
      resetTurnstile();
    } catch (e) {
      setError((e as Error).message);
      resetTurnstile();
    } finally {
      setSending(false);
    }
  };

  if (linkState === "checking") {
    return (
      <AuthShell title="Verifying your email">
        <p className="verify-email-page__status" role="status">
          <Clock size={18} aria-hidden="true" />
          This takes a moment. Please keep the page open.
        </p>
      </AuthShell>
    );
  }

  if (googleSuccess) {
    return (
      <AuthShell title="Signing you in">
        <AuthSuccessAnimation
          title="You're All Set!"
          message="Your verified Google account is securely connected."
          onComplete={finishVerification}
        />
      </AuthShell>
    );
  }

  if (linkState === "error") {
    return (
      <AuthShell
        title="Verification link problem"
        subtitle="The link may have expired, already been used, or belonged to a different address."
        footer={<Link to="/login" state={{ returnTo }}>Back to log in</Link>}
      >
        <div className="verify-email-page">
          <p className="verify-email-page__status is-error" role="alert">
            <XCircle size={18} aria-hidden="true" />
            {linkMessage || "This verification link is invalid or has expired."}
          </p>
          <p className="verify-email__note">
            Sign in and request a new verification email from the account prompt.
          </p>
          <Button
            variant="primary"
            size="lg"
            block
            onClick={() => navigate("/login", { state: { returnTo } })}
          >
            Go to login
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (token && linkState === "success") {
    return (
      <AuthShell title="Email verified">
        <AuthSuccessAnimation
          title="Email Verified!"
          message="Your email address is confirmed. Your EyerType account is ready."
          onComplete={finishVerification}
        />
      </AuthShell>
    );
  }

  if (user?.is_email_verified) {
    return (
      <AuthShell title="Email verified" subtitle="Your email is confirmed. Your account is ready to use.">
        <div className="verify-email-page">
          <p className="verify-email-page__status is-success" role="status">
            Your email address is verified.
          </p>
          <Button variant="primary" size="lg" block onClick={finishVerification}>Continue</Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Check your inbox"
      subtitle="We sent you a verification link. Click it to secure your account and unlock all features."
      footer={
        user || routeState?.googleVerification ? (
          <Link to={returnTo}>Skip for now</Link>
        ) : (
          <>
            Already verified? <Link to="/login" state={{ returnTo }}>Log in</Link>
          </>
        )
      }
    >
      <div className="verify-email-page">
        <div className="verify-email__address">
          <MailCheck size={16} aria-hidden="true" />
          <span className="auth-email">{maskEmail(email)}</span>
        </div>

        {sent && (
          <div className="notice notice-success" role="status">
            {sent}
          </div>
        )}
        <FormError message={error} />

        {user || routeState?.googleVerification ? (
          <>
            <Button
              variant="primary"
              size="lg"
              block
              loading={sending}
              disabled={sending || cooldown > 0}
              onClick={() => void resend()}
            >
              {cooldown > 0 ? (
                <>
                  <Clock size={16} aria-hidden="true" />
                  Resend in {formatCountdown(cooldown)}
                </>
              ) : (
                "Resend verification email"
              )}
            </Button>
            <TurnstileWidget
              action={routeState?.googleVerification ? "google" : "send_verification"}
              onToken={handleToken}
              resetSignal={resetSignal}
            />
            {routeState?.googleVerification && (
              <p className="verify-email__note">
                For security, use the same Google account again if you need to resend the link.
              </p>
            )}
            <p className="verify-email__note">
              The link expires in 24 hours and can only be used once.
            </p>
          </>
        ) : (
          <p className="verify-email__note">
            Opening the link on this device verifies your account automatically.
          </p>
        )}
      </div>
    </AuthShell>
  );
}
