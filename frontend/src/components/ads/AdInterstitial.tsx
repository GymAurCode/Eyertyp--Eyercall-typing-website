import { useCallback, useEffect, useRef, useState } from "react";
import { AD_LABEL, adPlacementById } from "../../config/ads";
import AdSlot from "./AdSlot";

export default function AdInterstitial({
  placementId,
  countdownSeconds,
  onClose,
}: {
  placementId: string;
  countdownSeconds: number;
  onClose: () => void;
}) {
  const placement = adPlacementById(placementId);
  const [remaining, setRemaining] = useState(countdownSeconds);
  const dialog = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const handleUnavailable = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    previouslyFocused.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.current?.focus();
    return () => {
      if (previouslyFocused.current?.isConnected) {
        previouslyFocused.current.focus();
      }
    };
  }, []);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(
      () => setRemaining((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [remaining]);

  useEffect(() => {
    if (remaining === 0) closeButton.current?.focus();
  }, [remaining]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && remaining === 0) {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const element = dialog.current;
      if (!element) return;
      const focusable = Array.from(
        element.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        element.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!element.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, remaining]);

  if (!placement || !placement.enabled || placement.type !== "interstitial") {
    return null;
  }

  return (
    <div className="ad-interstitial-backdrop">
      <section
        ref={dialog}
        className="ad-interstitial"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ad-interstitial-title"
        tabIndex={-1}
      >
        <h2 id="ad-interstitial-title">{AD_LABEL}</h2>
        <AdSlot
          placementId={placementId}
          className="ad-interstitial-slot"
          onUnavailable={handleUnavailable}
          showPlaceholder
        />
        <p className="ad-interstitial-countdown" aria-live="polite">
          {remaining > 0
            ? `This ad can be closed in ${remaining} seconds.`
            : "This ad can now be closed."}
        </p>
        <button
          ref={closeButton}
          type="button"
          className="ad-interstitial-close"
          disabled={remaining > 0}
          onClick={onClose}
        >
          {remaining > 0 ? `Close in ${remaining}s` : "Close advertisement"}
        </button>
      </section>
    </div>
  );
}
