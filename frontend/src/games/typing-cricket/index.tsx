import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { TypingCricketGame } from "./TypingCricketGame";
import "./typingCricket.css";

/**
 * Typing Cricket's route.
 *
 * The page owns only the way out and the mount point. The match itself lives in
 * `TypingCricketGame`, which is created inside the effect and destroyed with it
 * — including timers, the resize listener, the animation frame and the r128
 * renderer.
 */
export default function TypingCricketPage() {
  const navigate = useNavigate();
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const game = new TypingCricketGame();
    game.mount(host);
    return () => game.destroy();
  }, []);

  return (
    <div className="tc-page">
      <div className="tc-topbar">
        <button
          type="button"
          className="tc-app-back"
          onClick={() => navigate("/games")}
          aria-label="Back to games"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Games
        </button>
        <span className="tc-app-title">Typing Cricket</span>
      </div>
      <div className="tc-root" ref={hostRef} />
    </div>
  );
}
