import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trophy } from "lucide-react";
import type { PersonalBestCelebration } from "../lib/types";
import { CelebrationCanvas } from "../lib/celebration";

interface PBCelebrationProps {
  celebration: PersonalBestCelebration;
  onAnimationComplete: () => void;
}

export default function PBCelebration({ celebration, onAnimationComplete }: PBCelebrationProps) {
  const [visible, setVisible] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const canvasRef = useRef<CelebrationCanvas | null>(null);

  // Start the animation once per mount. Uses a `cancelled` flag so the
  // effect is safe under React StrictMode's setup->cleanup->setup cycle
  // (a fresh canvas is created on the second setup instead of being skipped).
  useEffect(() => {
    let cancelled = false;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      // Skip animation, just show static message
      setVisible(true);
      setShowMessage(true);
      const timer = setTimeout(() => {
        if (!cancelled) onAnimationComplete();
      }, 4000);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }

    const canvas = new CelebrationCanvas(() => {
      if (!cancelled) onAnimationComplete();
    });
    canvasRef.current = canvas;

    // Show overlay and start particles immediately
    setVisible(true);
    canvas.start();

    // Show message with slight delay for dramatic effect
    const messageTimer = setTimeout(() => {
      if (!cancelled) setShowMessage(true);
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(messageTimer);
      canvas.stop();
      canvasRef.current = null;
    };
  }, [onAnimationComplete]);

  if (!visible) return null;

  const {
    is_new_record,
    is_match,
    is_first_result,
    new_wpm,
    previous_wpm,
    wpm_diff,
    mode_label,
  } = celebration;

  const overlay = (
    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
      {/* Backdrop glow — a single soft silver pool, no hue. */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background: "radial-gradient(circle at center, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.62) 100%)",
          opacity: showMessage ? 1 : 0,
        }}
      />

      {/* Message card */}
      <div
        className="relative z-10 flex flex-col items-center px-10 py-8 rounded-3xl max-w-md mx-4"
        style={{
          background: "linear-gradient(145deg, rgba(28,28,32,0.96) 0%, rgba(15,15,18,0.97) 100%)",
          border: "1px solid rgba(255,255,255,0.16)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.18), 0 0 90px rgba(255,255,255,0.08), 0 40px 90px -30px rgba(0,0,0,0.95)",
          transform: showMessage ? "translateY(0) scale(1)" : "translateY(40px) scale(0.8)",
          opacity: showMessage ? 1 : 0,
          transition: "all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
      >
        {/* Trophy icon with glow */}
        <div
          className="mb-4 relative"
          style={{
            transform: showMessage ? "scale(1) rotate(0deg)" : "scale(0.5) rotate(-20deg)",
            opacity: showMessage ? 1 : 0,
            transition: "all 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)",
            transitionDelay: "100ms",
          }}
        >
          <div
            className="absolute inset-0 blur-xl"
            style={{ background: "rgba(255,255,255,0.18)" }}
          />
          <Trophy size={56} style={{ color: "#F4F4F7", position: "relative" }} />
        </div>

        {/* Title */}
        <h2
          className="text-2xl font-bold mb-1"
          style={{
            color: "#FFFFFF",
            textShadow: "0 0 24px rgba(255,255,255,0.28)",
            transform: showMessage ? "translateY(0)" : "translateY(15px)",
            opacity: showMessage ? 1 : 0,
            transition: "all 0.5s ease-out",
            transitionDelay: "200ms",
            textAlign: "center",
          }}
        >
          {is_first_result ? "FIRST SCORE — NEW PERSONAL BEST" : is_new_record ? "NEW RECORD!" : "RECORD MATCHED"}
        </h2>

        {/* Mode label */}
        {mode_label && (
          <div
            className="text-sm font-semibold mb-2"
            style={{
              color: "var(--sub)",
              transform: showMessage ? "translateY(0)" : "translateY(15px)",
              opacity: showMessage ? 1 : 0,
              transition: "all 0.5s ease-out",
              transitionDelay: "260ms",
            }}
          >
            {mode_label}
          </div>
        )}

        {/* WPM display */}
        <div
          className="flex items-baseline gap-2 mb-3"
          style={{
            transform: showMessage ? "translateY(0)" : "translateY(15px)",
            opacity: showMessage ? 1 : 0,
            transition: "all 0.5s ease-out",
            transitionDelay: "300ms",
          }}
        >
          <span
            className="stat-value text-5xl"
            style={{
              color: "var(--main)",
              textShadow: "0 0 30px rgba(255,255,255,0.3)",
            }}
          >
            {new_wpm}
          </span>
          <span className="text-xl" style={{ color: "var(--sub)" }}>WPM</span>
        </div>

        {/* Previous best and improvement */}
        {is_new_record && previous_wpm !== null && (
          <div
            className="flex flex-col items-center gap-2"
            style={{
              transform: showMessage ? "translateY(0)" : "translateY(15px)",
              opacity: showMessage ? 1 : 0,
              transition: "all 0.5s ease-out",
              transitionDelay: "400ms",
            }}
          >
            <span className="text-sm" style={{ color: "var(--sub)" }}>
              Previous: {previous_wpm} WPM
            </span>
            {wpm_diff > 0 && (
              <span
                className="text-lg font-bold px-3 py-1 rounded-lg"
                style={{
                  color: "#F5F5F7",
                  background: "rgba(255,255,255,0.1)",
                  border: "1px solid rgba(255,255,255,0.16)",
                  boxShadow: "0 0 20px rgba(255,255,255,0.08)",
                }}
              >
                +{wpm_diff} WPM
              </span>
            )}
          </div>
        )}

        {/* First result note */}
        {is_first_result && (
          <span
            className="text-sm text-center"
            style={{
              color: "var(--sub)",
              transform: showMessage ? "translateY(0)" : "translateY(10px)",
              opacity: showMessage ? 1 : 0,
              transition: "all 0.5s ease-out",
              transitionDelay: "400ms",
            }}
          >
            This is your first recorded result for {mode_label}.
          </span>
        )}

        {is_match && (
          <span
            className="text-sm"
            style={{
              color: "var(--sub)",
              transform: showMessage ? "translateY(0)" : "translateY(10px)",
              opacity: showMessage ? 1 : 0,
              transition: "all 0.5s ease-out",
              transitionDelay: "400ms",
            }}
          >
            You matched your all-time best!
          </span>
        )}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}