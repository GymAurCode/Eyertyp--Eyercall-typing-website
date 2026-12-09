import { useCallback, useEffect, useState } from "react";
import { Clock, Mail, Pencil, ShieldCheck } from "lucide-react";
import { authApi, type SendVerificationResult } from "../../api/endpoints";
import { useAuthStore } from "../../stores/authStore";
import { Button, FormError, Input, Modal } from "../ui";
import { TurnstileWidget } from "./TurnstileWidget";
import { isTurnstileRequired } from "../../lib/turnstile";

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export interface VerifyEmailModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Verification prompt for signed-in, unverified accounts.
 *
 * Verification is only ever read from the server. The modal polls the status
 * endpoint while open, so clicking the link in another tab closes it here.
 */
export function VerifyEmailModal({ open, onClose }: VerifyEmailModalProps) {
  const user = useAuthStore((state) => state.user);
  const refreshUser = useAuthStore((state) => state.refreshUser);

  const [email, setEmail] = useState(user?.email ?? "");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const [showChange, setShowChange] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [changeToken, setChangeToken] = useState<string | null>(null);
  const [changeResetSignal, setChangeResetSignal] = useState(0);

  const handleToken = useCallback((token: string | null) => setTurnstileToken(token), []);
  const handleChangeToken = useCallback((token: string | null) => setChangeToken(token), []);

  useEffect(() => {
    if (user?.email) setEmail(user.email);
  }, [user?.email]);

  // Seed the countdown from the server so a refresh cannot skip the cooldown.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    authApi
      .verificationStatus()
      .then((status) => {
        if (!cancelled) {
          setCooldown(status.resend_available_seconds);
          setEmail(status.email);
        }
      })
      .catch(() => {
        /* the send button still reports real errors */
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const counting = cooldown > 0;
  useEffect(() => {
    if (!open || !counting) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, counting]);

  // Detect verification completed in another tab (the email link).
  useEffect(() => {
    if (!open) return;
    const check = async () => {
      try {
        const status = await authApi.verificationStatus();
        if (status.is_email_verified) await refreshUser();
      } catch {
        /* offline: retry on the next tick */
      }
    };
    const timer = window.setInterval(check, 12000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [open, refreshUser]);

  const applySent = (result: SendVerificationResult) => {
    setSent(`Verification email sent to ${result.email}`);
    setEmail(result.email);
    setCooldown(result.resend_available_seconds || 60);
    setResetSignal((value) => value + 1);
    setChangeResetSignal((value) => value + 1);
  };

  const send = async () => {
    if (isTurnstileRequired && !turnstileToken) {
      setError("Please complete the security check first.");
      return;
    }
    setSending(true);
    setError(null);
    setSent(null);
    try {
      applySent(await authApi.sendVerification(turnstileToken));
    } catch (e) {
      setError((e as Error).message);
      setResetSignal((value) => value + 1);
    } finally {
      setSending(false);
    }
  };

  const submitChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newEmail.trim()) {
      setChangeError("Enter the email address you want to use.");
      return;
    }
    if (isTurnstileRequired && !changeToken) {
      setChangeError("Please complete the security check first.");
      return;
    }
    setChanging(true);
    setChangeError(null);
    try {
      const result = await authApi.changeEmail({
        email: newEmail.trim(),
        password,
        turnstile_token: changeToken,
      });
      applySent(result);
      await refreshUser();
      setShowChange(false);
      setNewEmail("");
      setPassword("");
    } catch (e) {
      setChangeError((e as Error).message);
      setChangeResetSignal((value) => value + 1);
    } finally {
      setChanging(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Verify Your Email Address"
      description="Your email address has not been verified yet. Verify your email to secure your EyerType account and unlock all features."
      size="md"
    >
      <div className="verify-email">
        <div className="verify-email__address">
          <Mail size={16} aria-hidden="true" />
          <span>{email}</span>
        </div>

        {sent && (
          <div className="notice notice-success" role="status">
            {sent}
          </div>
        )}
        <FormError message={error} />

        {!showChange ? (
          <>
            <Button
              variant="primary"
              size="lg"
              block
              loading={sending}
              disabled={sending || cooldown > 0}
              onClick={() => void send()}
            >
              {cooldown > 0 ? (
                <>
                  <Clock size={16} aria-hidden="true" />
                  Resend in {formatCountdown(cooldown)}
                </>
              ) : (
                "Send Verification Email"
              )}
            </Button>

            <TurnstileWidget
              action="send_verification"
              onToken={handleToken}
              resetSignal={resetSignal}
            />

            <button
              type="button"
              className="verify-email__link"
              onClick={() => {
                setShowChange(true);
                setError(null);
              }}
            >
              <Pencil size={14} aria-hidden="true" />
              Change email address
            </button>

            <p className="verify-email__note">
              <ShieldCheck size={15} aria-hidden="true" />
              The link expires in 24 hours and works once. Check your spam
              folder if it does not arrive within a minute.
            </p>
          </>
        ) : (
          <form className="verify-email__change" onSubmit={submitChange}>
            <Input
              label="New email address"
              type="email"
              name="new-email"
              autoComplete="email"
              value={newEmail}
              onChange={(event) => {
                setNewEmail(event.target.value);
                setChangeError(null);
              }}
              required
            />
            <Input
              label="Current password"
              type="password"
              name="current-password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setChangeError(null);
              }}
              required
              hint="Confirms the change is really you."
            />
            <FormError message={changeError} />
            <TurnstileWidget
              action="change_email"
              onToken={handleChangeToken}
              resetSignal={changeResetSignal}
            />
            <div className="verify-email__actions">
              <Button
                variant="ghost"
                onClick={() => {
                  setShowChange(false);
                  setChangeError(null);
                }}
              >
                Back
              </Button>
              <Button type="submit" variant="primary" loading={changing}>
                Send verification email
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
