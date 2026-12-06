import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { LottiePlayer } from "../components/liquid-glass";
import heroAnimation from "../assets/web-design-lottie.json";

const FEATURE_CARDS = [
  {
    title: "Typing Test",
    description:
      "60-second typing tests with words from different languages. Improve your typing speed and accuracy.",
    to: "/test",
    image: "/eyertype-assets/illustrations/feature-badges/typing-test.webp",
    alt: "Typing Test badge with a stopwatch, checklist and keyboard",
  },
  {
    title: "Competition",
    description:
      "See how your speed stacks up against other typists on the EyerType leaderboard.",
    to: "/leaderboard",
    image: "/eyertype-assets/illustrations/feature-badges/competition.webp",
    alt: "Typing Competition badge with checkered flags, trophies and a stopwatch",
  },
  {
    title: "Multiplayer",
    description:
      "Race against other players in real-time typing battles and challenge typists worldwide.",
    to: "/multiplayer",
    image: "/eyertype-assets/illustrations/feature-badges/multiplayer.webp",
    alt: "Multiplayer badge with two typists facing off across a globe",
  },
  {
    title: "Text Practice",
    description:
      "Practice with your own text, from short passages to longer content. Build consistency at your own pace.",
    to: "/learn",
    image: "/eyertype-assets/illustrations/feature-badges/text-practice.webp",
    alt: "Text Practice badge with a keyboard, practice page and letter keys",
  },
  {
    title: "Custom Mode",
    description:
      "Create personalized typing tests by selecting your own duration and words.",
    to: "/test",
    image: "/eyertype-assets/illustrations/feature-badges/custom-mode.webp",
    alt: "Custom Mode badge with sliders, a gear and a pencil",
  },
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
              one keystroke at a time. No noise, no pressure, just steady
              progress you can measure.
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

              <ul
                className="public-hero-pills"
                aria-label="What you can improve"
              >
                <li>Speed</li>
                <li>Accuracy</li>
                <li>Consistency</li>
              </ul>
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
          className="public-feature-list"
          aria-label="More ways to practise typing"
        >
          <div className="public-feature-rows">
            {FEATURE_CARDS.map((card) => (
              <Link
                key={card.title}
                className="public-feature-row"
                to={card.to}
              >
                <span className="public-feature-thumb">
                  <img src={card.image} alt={card.alt} loading="lazy" />
                </span>
                <span className="public-feature-copy">
                  <span className="public-feature-title">{card.title}</span>
                  <span className="public-feature-description">
                    {card.description}
                  </span>
                </span>
                <span className="public-feature-arrow" aria-hidden="true">
                  <ArrowRight size={18} strokeWidth={1.8} />
                </span>
              </Link>
            ))}
          </div>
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