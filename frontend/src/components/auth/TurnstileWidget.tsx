import { useCallback, useEffect, useRef, useState } from "react";
// The token callback is a stable identity: Turnstile re-invokes it from its own
// callbacks, and a new function identity on every render would tear the widget
// down and rebuild the challenge in a loop.
import {
  isTurnstileEnabled,
  isTurnstileRequired,
  loadTurnstileScript,
  turnstileSiteKey,
  turnstileTheme,
} from "../../lib/turnstile";
import { Button } from "../ui";

export interface TurnstileWidgetProps {
  /** Turnstile action name; the backend checks it when configured. */
  action: string;
  onToken: (token: string | null) => void;
  /** Increment to invalidate a consumed token after a failed submit. */
  resetSignal?: number;
  className?: string;
}

/**
 * Cloudflare Turnstile widget with explicit rendering.
 *
 * Renders nothing when VITE_TURNSTILE_SITE_KEY is unset (local development),
 * and shows a retryable message if the script or the challenge fails so the
 * form never becomes a dead end.
 */
export function TurnstileWidget({
  action,
  onToken,
  resetSignal = 0,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(isTurnstileEnabled);

  // Keep the parent callback in a ref so the effect below depends on the
  // action (what actually changes the challenge), not on function identity.
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  const clearToken = useCallback(() => onTokenRef.current(null), []);

  useEffect(() => {
    if (!isTurnstileEnabled) {
      clearToken();
      setLoading(false);
      setError(
        isTurnstileRequired
          ? "Security verification is not configured. Please contact support."
          : null,
      );
      return;
    }

    let cancelled = false;
    setError(null);
    setLoading(true);

    loadTurnstileScript()
      .then(() => {
        if (cancelled) return;
        if (!containerRef.current || !window.turnstile) {
          clearToken();
          setLoading(false);
          setError("The security check could not be initialized.");
          return;
        }
        try {
          containerRef.current.innerHTML = "";
          widgetRef.current = window.turnstile.render(containerRef.current, {
            sitekey: turnstileSiteKey(),
            action,
            theme: turnstileTheme(),
            size: "flexible",
            callback: (token: string) => {
              setError(null);
              onTokenRef.current(token);
            },
            "expired-callback": () => {
              clearToken();
              setError("The security check expired. Please complete it again.");
            },
            "error-callback": () => {
              clearToken();
              setError("The security check failed to load.");
              return true;
            },
          });
          setLoading(false);
        } catch {
          clearToken();
          setLoading(false);
          setError("The security check could not be displayed.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearToken();
          setLoading(false);
          setError("The security check could not be loaded.");
        }
      });

    return () => {
      cancelled = true;
      if (widgetRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetRef.current);
        } catch {
          /* widget already disposed */
        }
      }
      widgetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see onTokenRef
  }, [action, attempt, clearToken]);

  // A Turnstile token is single-use: reset the widget after every submit.
  useEffect(() => {
    if (!resetSignal || !widgetRef.current || !window.turnstile) return;
    try {
      window.turnstile.reset(widgetRef.current);
    } catch {
      /* ignore */
    }
    onTokenRef.current(null);
  }, [resetSignal]);

  if (!isTurnstileRequired) return null;

  return (
    <div className={className ? `turnstile ${className}` : "turnstile"}>
      <div ref={containerRef} className="turnstile__widget" />
      {loading && <p className="turnstile__status" role="status">Loading security check…</p>}
      {error && (
        <div className="turnstile__error" role="alert">
          <span>{error}</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}
