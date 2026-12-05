/**
 * Typing Bubble Trouble — the page.
 *
 * The original game was one HTML document with a script at the bottom of it.
 * It is now a React page, and the split is deliberate:
 *
 *   - `engine.ts` holds the rules and knows nothing about the DOM.
 *   - `renderer.ts` holds the picture and knows nothing about React.
 *   - this file owns the parts that genuinely need a browser: the canvas, the
 *     animation frame, the keyboard, and the overlay.
 *
 * ## Lifecycle
 *
 * The engine is created once, in a lazy `useState` initialiser, so it survives
 * re-renders and is not rebuilt on every one. The animation frame and every
 * event listener are torn down when the page unmounts, so leaving the game —
 * for the games list, for another game, or for the back button — leaves
 * nothing running behind it.
 *
 * ## The keyboard
 *
 * Keystrokes are read from the window rather than from a hidden input, because
 * the game never shows a text field: the bubble *is* the text field. That has
 * one danger, which is that the game would steal keys from anything else on
 * the page, so letters are ignored when the event came from a form control,
 * and the game's own overlay handles its own Enter and Space.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Keyboard, Pause, Play } from "lucide-react";
import { BubbleTroubleEngine, PLAY_HEIGHT, PLAY_WIDTH } from "./engine";
import { renderBubbleTrouble } from "./renderer";
import { TUTORIAL } from "./words";
import { TouchKeyboard } from "./components/TouchKeyboard";
import type { EngineSnapshot } from "./types";
import { useGamesStore } from "../../stores/gamesStore";
import "./bubbleTrouble.css";

/** The id this game is filed under in the games store. */
const GAME_ID = "bubble-trouble";

/**
 * Whether the event came from something the player is typing into.
 *
 * The game is the only thing on its own page, but the rule is cheap and it
 * means the game can never take a key away from a control.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable === true
  );
}

/**
 * Whether the event came from a button, whose own activation must win.
 *
 * Pressing Enter on a focused button is the browser's business, not the
 * game's.
 */
export function isButtonTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.tagName === "BUTTON";
}

export default function BubbleTroublePage() {
  const navigate = useNavigate();
  const updateProgress = useGamesStore((s) => s.updateProgress);

  /* One engine for the life of the page. */
  const [engine] = useState(() => new BubbleTroubleEngine());
  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() =>
    engine.snapshot(),
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  /** The score has been written to the store once per finished game. */
  const recordedRef = useRef(false);

  /** The canvas' size on screen, in CSS pixels. */
  const [frame, setFrame] = useState({ w: 0, h: 0 });

  /**
   * The on-screen keyboard.
   *
   * It is on by default wherever there is no physical keyboard to type on,
   * and can be toggled from the header on any device.
   */
  const [showKeys, setShowKeys] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches
    );
  });

  /* ── The engine, and the score the store keeps ──────────────────── */

  useEffect(() => {
    const unsubscribe = engine.subscribe((next) => {
      setSnapshot(next);

      if (next.phase === "over") {
        if (!recordedRef.current) {
          recordedRef.current = true;
          if (next.score > 0) updateProgress(GAME_ID, next.score);
        }
      } else {
        recordedRef.current = false;
      }
    });

    setSnapshot(engine.snapshot());

    return () => {
      unsubscribe();
    };
  }, [engine, updateProgress]);

  /* ── Sizing the canvas ──────────────────────────────────────────── */

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const GAP = 12;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      const availableW = Math.max(0, rect.width - GAP * 2);
      const availableH = Math.max(0, rect.height - GAP * 2);
      if (!availableW || !availableH) return;

      const scale = Math.min(availableW / PLAY_WIDTH, availableH / PLAY_HEIGHT);
      const w = Math.floor(PLAY_WIDTH * scale);
      const h = Math.floor(PLAY_HEIGHT * scale);
      setFrame((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    measure();

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measure())
        : null;
    observer?.observe(stage);
    window.addEventListener("resize", measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  /* ── The animation frame ────────────────────────────────────────── */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let disposed = false;

    /*
     * The canvas is drawn in the game's own 900 × 520 units. The backing
     * store is the canvas' real size on screen multiplied by the device pixel
     * ratio, and the transform maps the game's units onto it. The logical
     * coordinate system never changes, and the picture stays sharp.
     */
    const fit = () => {
      const cssW = frame.w || PLAY_WIDTH;
      const cssH = frame.h || PLAY_HEIGHT;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.max(1, Math.round(cssW * dpr));
      const pixelH = Math.max(1, Math.round(cssH * dpr));

      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      /* One uniform scale, so the play area is never stretched. */
      const scale = Math.min(pixelW / PLAY_WIDTH, pixelH / PLAY_HEIGHT);
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        (pixelW - PLAY_WIDTH * scale) / 2,
        (pixelH - PLAY_HEIGHT * scale) / 2,
      );
    };

    const tick = () => {
      if (disposed) return;
      fit();
      engine.update();
      renderBubbleTrouble(ctx, engine);
      raf = requestAnimationFrame(tick);
    };

    /* Size the canvas before the first frame, so it is never a flash of
       nothing while the layout settles. */
    fit();
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, [engine, frame.w, frame.h]);

  /* ── The keyboard ───────────────────────────────────────────────── */

  const typeLetter = useCallback(
    (key: string) => {
      engine.handleKey(key);
    },
    [engine],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      /* The overlay handles its own Enter and Space. */
      const target = event.target;
      if (
        overlayRef.current &&
        target instanceof Node &&
        overlayRef.current.contains(target)
      ) {
        return;
      }

      /* Never take a key away from a control the player is using. */
      if (isTypingTarget(event.target)) return;

      if (event.key === "Enter" || event.key === "Escape") {
        if (isButtonTarget(event.target)) return;
        event.preventDefault();
        if (engine.phase === "play") {
          engine.pause();
        } else {
          engine.advance();
        }
        return;
      }

      if (engine.phase !== "play") return;

      /*
       * Space and the arrow keys scroll the page. The game owns the keyboard
       * while it is being played, so they are swallowed rather than allowed
       * to move the page under the player.
       */
      if (
        event.key === " " ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight"
      ) {
        event.preventDefault();
        return;
      }

      if (!/^[a-z]$/i.test(event.key)) return;

      event.preventDefault();
      engine.handleKey(event.key);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [engine]);

  /* ── The pointer ────────────────────────────────────────────────── */

  /**
   * Clicking the red button in the top-right corner of the canvas pauses,
   * exactly as it does in the original.
   */
  const handleCanvasClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas || engine.phase !== "play") return;
      const rect = canvas.getBoundingClientRect();
      if (
        event.clientX > rect.right - rect.width * 0.1 &&
        event.clientY < rect.top + rect.height * 0.2
      ) {
        engine.pause();
      }
    },
    [engine],
  );

  const handleOverlayClick = useCallback(() => {
    engine.advance();
  }, [engine]);

  const handleOverlayKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      /*
       * The overlay owns Enter, Space and Escape while it is up: it is the
       * one thing on the screen, and the global handler stands down for
       * anything inside it.
       */
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "Escape"
      ) {
        event.preventDefault();
        event.stopPropagation();
        engine.advance();
      }
    },
    [engine],
  );

  const togglePause = useCallback(() => {
    if (engine.phase === "play") engine.pause();
    else if (engine.phase === "pause") engine.resume();
  }, [engine]);

  /* ── The overlay's contents ─────────────────────────────────────── */

  const overlay = (() => {
    switch (snapshot.phase) {
      case "menu":
        return (
          <>
            <h1 className="bt-overlay-title">Typing Bubble Trouble</h1>
            <p className="bt-overlay-text">
              Type the word written on a bubble — the chain fires and pops the
              bubble!
            </p>
            <p className="bt-overlay-text">Pause: Esc / Enter</p>
            <p className="bt-overlay-text bt-overlay-hint">
              Click or press Enter to start
            </p>
          </>
        );

      case "tutorial": {
        const step = TUTORIAL[snapshot.tutorialStep] ?? TUTORIAL[0];
        const last = snapshot.tutorialStep >= TUTORIAL.length - 1;
        return (
          <>
            <h1 className="bt-overlay-title">{step[0]}</h1>
            <p className="bt-overlay-text">{step[1]}</p>
            <p className="bt-overlay-text bt-overlay-count">
              {snapshot.tutorialStep + 1} / {TUTORIAL.length}
            </p>
            <p className="bt-overlay-text bt-overlay-hint">
              {last ? "Play! ▶" : "Next →"} (click or Enter)
            </p>
          </>
        );
      }

      case "pause":
        return (
          <>
            <h1 className="bt-overlay-title">Paused</h1>
            <p className="bt-overlay-text">Press Enter or click to resume</p>
          </>
        );

      case "over":
        return (
          <>
            <h1 className="bt-overlay-title">Game Over</h1>
            <p className="bt-overlay-text">
              Score: {snapshot.score} | Level: {snapshot.level}
            </p>
            <p className="bt-overlay-text bt-overlay-hint">
              Click or press Enter to play again
            </p>
          </>
        );

      default:
        return null;
    }
  })();

  const inPlay = snapshot.phase === "play" || snapshot.phase === "pause";

  return (
    <div className="bt-game" data-phase={snapshot.phase}>
      {/* ── Header ── */}
      <div className="bt-top-bar">
        <button
          type="button"
          className="bt-back"
          onClick={() => navigate("/games")}
          aria-label="Back to games"
        >
          ← Back
        </button>

        <div className="bt-top-title">TYPING BUBBLE TROUBLE</div>

        <div className="bt-top-right">
          <div className="bt-score">{snapshot.score.toLocaleString()}</div>
          <button
            type="button"
            className="bt-icon-btn"
            onClick={() => setShowKeys((v) => !v)}
            title="On-screen keyboard"
            aria-label="Toggle the on-screen keyboard"
            aria-pressed={showKeys}
          >
            <Keyboard size={16} aria-hidden="true" />
          </button>
          {inPlay && (
            <button
              type="button"
              className="bt-icon-btn"
              onClick={togglePause}
              title={snapshot.phase === "pause" ? "Resume" : "Pause"}
              aria-label={snapshot.phase === "pause" ? "Resume" : "Pause"}
            >
              {snapshot.phase === "pause" ? (
                <Play size={16} aria-hidden="true" />
              ) : (
                <Pause size={16} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* ── The game ── */}
      <div className="bt-stage" ref={stageRef}>
        <div
          className="bt-frame"
          style={{
            width: frame.w ? `${frame.w}px` : undefined,
            height: frame.h ? `${frame.h}px` : undefined,
          }}
        >
          <canvas
            ref={canvasRef}
            className="bt-canvas"
            width={PLAY_WIDTH}
            height={PLAY_HEIGHT}
            onClick={handleCanvasClick}
            aria-label="Typing Bubble Trouble"
          />

          {snapshot.phase !== "play" && (
            <div
              ref={overlayRef}
              className="bt-overlay"
              role="button"
              tabIndex={0}
              onClick={handleOverlayClick}
              onKeyDown={handleOverlayKeyDown}
            >
              {overlay}
            </div>
          )}
        </div>
      </div>

      {/* ── On-screen keyboard ── */}
      {showKeys && <TouchKeyboard onKey={typeLetter} />}
    </div>
  );
}
