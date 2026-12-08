import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, MailCheck, XCircle } from "lucide-react";
import { authApi } from "../api/endpoints";
import { useAuthStore } from "../stores/authStore";
import { AuthShell, Button, FormError } from "../components/ui";
import { TurnstileWidget } from "../components/auth/TurnstileWidget";
import { isTurnstileEnabled } from "../lib/turnstile";

type LinkState = "checking" | "success" | "error";

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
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
  const user = useAuthStore((state) => state.user);
  const refreshUser = useAuthStore((state) => state.refreshUser);

  const [linkState, setLinkState] = useState<LinkState>(token ? "checking" : "success");
  const [linkMessage, setLinkMessage] = useState("");
  const checkedRef = useRef("");

  const [email, setEmail] = useState(
    (location.state as { email?: string } | null)?.email ?? user?.email ?? "",
  );
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const handleToken = useCallback((value: string | null) => setTurnstileToken(value), []);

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
        setLinkState("success");
        setLinkMessage(result.message);
        // Best effort: the exchange above already succeeded server-side.
        if (user) {
          try {
            await refreshUser();
          } catch {
            /* keep the success screen */
          }
        }
      })
      .catch((e: Error) => {
        setLinkState("error");
        setLinkMessage(e.message);
      });
  }, [token, user, refreshUser]);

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
    if (!user) {
      navigate("/login");
      return;
    }
    if (isTurnstileEnabled && !turnstileToken) {
      setError("Please complete the security check first.");
      return;
    }
    setSending(true);
    setError(null);
    setSent(null);
    try {
      const result = await authApi.sendVerification(turnstileToken);
      setSent(`Verification email sent to ${result.email}`);
      setEmail(result.email);
      setCooldown(result.resend_available_seconds || 60);
      setResetSignal((value) => value + 1);
    } catch (e) {
      setError((e as Error).message);
      setResetSignal((value) => value + 1);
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

  if (linkState === "error") {
    return (
      <AuthShell
        title="Verification link problem"
        subtitle="The link may have expired, already been used, or belonged to a different address."
        footer={<Link to="/login">Back to log in</Link>}
      >
        <div className="verify-email-page">
          <p className="verify-email-page__status is-error" role="alert">
            <XCircle size={18} aria-hidden="true" />
            {linkMessage || "This verification link is invalid or has expired."}
          </p>
          <p className="verify-email__note">
            Sign in and request a new verification email from the account prompt.
          </p>
          <Button variant="primary" size="lg" block onClick={() => navigate("/login")}>
            Go to login
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (user?.is_email_verified) {
    return (
      <AuthShell
        title="Email verified"
        subtitle="Your account is fully unlocked - leaderboards, races and achievements are available."
      >
        <div className="verify-email-page">
          <p className="verify-email-page__status is-success" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            {linkMessage || "Your email address is verified."}
          </p>
          <Button
            variant="primary"
            size="lg"
            block
            onClick={() => navigate("/dashboard")}
          >
            Continue to dashboard
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Check your inbox"
      subtitle="We sent you a verification link. Click it to secure your account and unlock all features."
      footer={
        user ? (
          <Link to="/dashboard">Skip for now</Link>
        ) : (
          <>
            Already verified? <Link to="/login">Log in</Link>
          </>
        )
      }
    >
      <div className="verify-email-page">
        <div className="verify-email__address">
          <MailCheck size={16} aria-hidden="true" />
          <span>{email || "your email address"}</span>
        </div>

        {sent && (
          <div className="notice notice-success" role="status">
            {sent}
          </div>
        )}
        <FormError message={error} />

        {user ? (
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
              action="send_verification"
              onToken={handleToken}
              resetSignal={resetSignal}
            />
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
