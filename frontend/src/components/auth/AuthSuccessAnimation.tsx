import { useEffect, useRef, useState } from "react";

export function AuthSuccessAnimation({
  message,
  onComplete,
  title = "Welcome to EyerType",
}: {
  message: string;
  onComplete: () => void;
  title?: string;
}) {
  const [complete, setComplete] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const redirectedRef = useRef(false);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const revealTimer = window.setTimeout(() => setComplete(true), reducedMotion ? 0 : 650);
    const redirectTimer = window.setTimeout(() => {
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      onCompleteRef.current();
    }, reducedMotion ? 500 : 2200);
    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(redirectTimer);
    };
  }, []);

  return (
    <div className="auth-success-scene" role="status" aria-live="polite" aria-atomic="true">
      <div className={`auth-success-orb${complete ? " is-complete" : ""}`} aria-hidden="true">
        <span className="auth-success-particle auth-success-particle--one" />
        <span className="auth-success-particle auth-success-particle--two" />
        <span className="auth-success-particle auth-success-particle--three" />
        <svg viewBox="0 0 64 64" className="auth-success-mark">
          <circle className="auth-success-ring" cx="32" cy="32" r="25" />
          <path className="auth-success-check" d="m20 33 8 8 17-18" />
        </svg>
      </div>
      <span className="auth-success-kicker">{complete ? "ACCESS CONFIRMED" : "SECURELY CONNECTING"}</span>
      <h2>{complete ? title : "One moment"}</h2>
      <p>{message}</p>
    </div>
  );
}
