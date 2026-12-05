import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { LottiePlayer } from "../components/liquid-glass";
import heroAnimation from "../assets/web-design-lottie.json";

const PRACTICE_STEPS = [
  {
    title: "Choose a session",
    text: "Pick time, words, a quote, or your own text. Each option is one click away.",
  },
  {
    title: "Type at your pace",
    text: "Follow the live speed, accuracy, and timer readouts without leaving the page.",
  },
  {
    title: "Read the result",
    text: "See what changed in your pace and accuracy, then run the next attempt.",
  },
] as const;

const PRACTICE_MODES = [
  {
    name: "Time",
    detail: "15, 30, 60, or 120 seconds, plus a custom duration.",
  },
  {
    name: "Words",
    detail: "10 to 500 words, or set the exact count you want.",
  },
  {
    name: "Quote",
    detail: "Short, medium, long, or a mix of all three lengths.",
  },
  {
    name: "Custom",
    detail: "Paste your own passage, or choose a custom word count.",
  },
] as const;

const PROGRESS_METRICS = [
  { value: "WPM", label: "Words per minute, measured as you type." },
  { value: "Accuracy", label: "Correct keystrokes against the target text." },
  { value: "Results", label: "Each finished test, ready to review." },
  { value: "History", label: "Past runs kept together when you are signed in." },
] as const;

const keyboardPoster = (
  <img
    className="public-hero-poster"
    src="/eyertype-assets/illustrations/mechanical-keyboard.png"
    alt="Mechanical keyboard"
  />
);

export default function HomePage() {
  const [islandOpen, setIslandOpen] = useState(false);
  const [islandOut, setIslandOut] = useState(false);
  const islandRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const finishTimer = useRef<number | null>(null);
  const islandVisible = islandOpen || islandOut;

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      if (finishTimer.current !== null) window.clearTimeout(finishTimer.current);
    },
    [],
  );

  const showComingSoon = () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    if (finishTimer.current !== null) window.clearTimeout(finishTimer.current);
    setIslandOut(false);

    if (islandOpen) {
      const island = islandRef.current;
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (island && !reduceMotion && typeof island.animate === "function") {
        island.animate(
          [
            { transform: "translateX(-50%) scale(1)" },
            { transform: "translateX(-50%) scale(1.05)" },
            { transform: "translateX(-50%) scale(1)" },
          ],
          { duration: 300, easing: "ease-out" },
        );
      }
    } else {
      setIslandOpen(true);
    }

    closeTimer.current = window.setTimeout(() => {
      setIslandOpen(false);
      setIslandOut(true);
      closeTimer.current = null;
      finishTimer.current = window.setTimeout(() => {
        setIslandOut(false);
        finishTimer.current = null;
      }, 450);
    }, 2400);
  };

  return (
    <>
      <div className="public-page public-home">
        <section className="public-hero">
          <div className="public-hero-copy">
            <h1 className="public-display">
              Typing practice,
              <br />
              <span className="public-display-accent">made simple.</span>
            </h1>
            <p className="public-lede">
              A calm, focused place to build real typing speed and accuracy —
              one keystroke at a time.
            </p>

            <div className="public-hero-actions">
              <div
                className="public-hero-product-actions"
                aria-label="EyerType products"
              >
                <Link
                  to="/dashboard"
                  className="pub-button pub-button--primary"
                >
                  EyerType
                </Link>
                <button
                  type="button"
                  className="pub-button pub-button--secondary"
                  onClick={showComingSoon}
                >
                  IELTS
                </button>
              </div>

              <Link
                to="/test"
                className="pub-button pub-button--primary public-hero-start"
              >
                <span>Start typing</span>
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="public-hero-art">
            <div className="public-hero-animation">
              <LottiePlayer
                data={heroAnimation}
                className="public-hero-lottie"
                loop
                autoplay
                speed={1}
                style={{ display: "block", width: "100%", height: "100%" }}
                fallback={keyboardPoster}
              />
            </div>
          </div>
        </section>
      </div>

      <div className="public-home-content">
        <section
          className="public-practice-loop"
          aria-labelledby="public-practice-loop-title"
        >
          <div className="public-section-intro">
            <p className="public-eyebrow">How practice works</p>
            <h2 className="public-section-title" id="public-practice-loop-title">
              One loop, repeated until typing feels automatic.
            </h2>
            <p className="public-section-lede">
              Every session follows the same simple structure, so you can spend
              your attention on the keys instead of the interface.
            </p>
          </div>

          <ol className="public-loop-list">
            {PRACTICE_STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="public-loop-number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          className="public-practice-modes"
          aria-labelledby="public-practice-modes-title"
        >
          <div className="public-modes-copy">
            <p className="public-eyebrow">Practice modes</p>
            <h2 className="public-section-title" id="public-practice-modes-title">
              A session for the way you want to practise.
            </h2>
            <p className="public-section-lede">
              Switch modes without leaving the test. Your choice is remembered
              the next time you open it.
            </p>
            <Link to="/test" className="public-text-link">
              Open the typing test
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>

          <dl className="public-mode-list">
            {PRACTICE_MODES.map((mode) => (
              <div key={mode.name}>
                <dt>{mode.name}</dt>
                <dd>{mode.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          className="public-progress-section"
          aria-labelledby="public-progress-title"
        >
          <div className="public-progress-intro">
            <p className="public-eyebrow">Measure what matters</p>
            <h2 className="public-section-title" id="public-progress-title">
              Numbers that describe the run you just finished.
            </h2>
            <p className="public-section-lede">
              Speed and accuracy are shown together, because one without the
              other never tells the full story.
            </p>
          </div>

          <ul className="public-metric-row">
            {PROGRESS_METRICS.map((metric) => (
              <li key={metric.value}>
                <strong>{metric.value}</strong>
                <span>{metric.label}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {createPortal(
        <div
          ref={islandRef}
          className={`public-coming-island${islandOpen ? " open" : ""}${islandOut ? " out" : ""}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-hidden={!islandVisible}
        >
          {islandVisible && (
            <div className="public-coming-island-content">
              <span className="public-coming-island-dot" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#fff"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
              <span className="public-coming-island-label">Coming Soon</span>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}