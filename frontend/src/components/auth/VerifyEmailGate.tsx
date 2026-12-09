import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import { useVerificationPromptStore } from "../../stores/verificationPrompt";
import { VerifyEmailModal } from "./VerifyEmailModal";

/** Routes that must not sit behind the verification prompt. */
const EXEMPT_PATHS = new Set([
  "/verify-email",
  "/resend-verification",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
]);

/**
 * Mounts the unverified-account prompt for the whole app.
 *
 * The flag is read from the authenticated user, never from a client-side hint,
 * so it cannot be spoofed and persists across refreshes until the database says
 * otherwise. Closing the dialog hides it for the session; a gated action
 * (races, leaderboard) can raise it again through the prompt store.
 */
export function VerifyEmailGate() {
  const user = useAuthStore((state) => state.user);
  const { pathname } = useLocation();
  const open = useVerificationPromptStore((state) => state.open);
  const dismissed = useVerificationPromptStore((state) => state.dismissed);
  const raise = useVerificationPromptStore((state) => state.raise);
  const dismiss = useVerificationPromptStore((state) => state.dismiss);
  const reset = useVerificationPromptStore((state) => state.reset);

  const unverified = Boolean(user && !user.is_email_verified);

  useEffect(() => {
    if (!unverified) {
      reset();
      return;
    }
    /*
      Re-runs only when verification state or dismissal changes, so an unrelated
      render never re-opens a prompt the user closed.
    */
    if (!dismissed) raise();
  }, [unverified, dismissed, raise, reset]);

  if (!unverified) return null;
  if (EXEMPT_PATHS.has(pathname.replace(/\/+$/, "") || "/")) return null;

  return <VerifyEmailModal open={open && !dismissed} onClose={dismiss} />;
}
