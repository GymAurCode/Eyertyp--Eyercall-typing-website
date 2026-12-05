import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import "./ArcadeTypingGames.css";

/**
 * The original HTML games live as standalone files in `public/games/` so they
 * keep every byte of their existing functionality — sounds, key handling,
 * canvas drawing, local storage, the lot — without us re-implementing it.
 *
 * They are embedded in an `<iframe>` so the page chrome, the React tree and
 * the splash screen's keyboard handlers cannot reach into the game and the
 * game cannot leak its globals (CSS variables, `#field`, `#hud`, …) into the
 * site. Each instance is a single `IframeGame` with its own URL.
 */
type IframeGameProps = {
  src: string;
  title: string;
};

function IframeGame({ src, title }: IframeGameProps) {
  const navigate = useNavigate();
  const frameRef = useRef<HTMLIFrameElement>(null);

  /*
   * Each game owns its own key handling, but it lives inside the iframe, so
   * the React app would normally never see the events. We forward Escape from
   * the outer window into the iframe so the player has a single key that
   * always means "back / cancel", whichever surface they happen to be on.
   */
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const frame = frameRef.current?.contentWindow;
        if (frame) {
          frame.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
          );
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  return (
    <div className="arcade-game" role="group" aria-label={title}>
      <div className="arcade-iframe-bar">
        <button
          type="button"
          className="arcade-back"
          onClick={() => navigate("/games")}
          aria-label="Back to games"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to Games</span>
        </button>
        <span className="arcade-iframe-title">{title}</span>
      </div>
      <div className="arcade-iframe-stage">
        <iframe
          ref={frameRef}
          className="arcade-iframe-frame"
          src={src}
          title={title}
          /*
           * `allow-scripts` is needed because the games draw, animate and run
           * their own `requestAnimationFrame` loops. The games do not need
           * to escape the iframe (no `window.top` writes, no opener access),
           * so the rest of the sandbox is left at the default deny.
           */
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          allow="autoplay"
          loading="lazy"
        />
      </div>
    </div>
  );
}

export function WordStackPage() {
  return (
    <IframeGame src="/games/word-stack.html" title="Word Stack Typing" />
  );
}

export function BalloonPopPage() {
  return (
    <IframeGame src="/games/balloon-pop.html" title="Balloon Pop Typing" />
  );
}

export function CipherBreakerPage() {
  return (
    <IframeGame src="/games/cipher-breaker.html" title="Cipher Breaker Typing" />
  );
}
