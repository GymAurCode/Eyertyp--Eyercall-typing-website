import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Gauge,
  Keyboard,
  Target,
} from "lucide-react";
import { LottiePlayer } from "../components/liquid-glass";
import heroAnimation from "../assets/web-design-lottie.json";

const BENEFITS = [
  {
    icon: Keyboard,
    title: "Learn Typing",
    description:
      "Learn proper keyboard techniques. Improve finger placement and develop good typing habits.",
  },
  {
    icon: Target,
    title: "Improve Typing Accuracy",
    description:
      "Focus on precision and reduce typing mistakes. Track your accuracy and identify areas for improvement.",
  },
  {
    icon: Gauge,
    title: "Increase Typing Speed",
    description:
      "Build typing speed through consistent practice. Improve your WPM (Words Per Minute).",
  },
  {
    icon: BarChart3,
    title: "Track Your Progress",
    description:
      "Monitor your typing performance. Understand your improvements over time.",
  },
] as const;

const JOURNEY_STEPS = [
  "Start Practicing",
  "Improve Accuracy",
  "Build Speed",
  "Become a Confident Typist",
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
  const [journeyVisible, setJourneyVisible] = useState(false);
  const islandRef = useRef<HTMLDivElement>(null);
  const journeyRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | null>(null);
  const finishTimer = useRef<number | null>(null);
  const islandVisible = islandOpen || islandOut;

  useEffect(() => {
    const journey = journeyRef.current;
    if (!journey) return;

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      setJourneyVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setJourneyVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(journey);

    return () => observer.disconnect();
  }, []);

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
          <p className="public-eyebrow">Type · Learn · Improve</p>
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
            <Link to="/test" className="pub-glass pub-button pub-button--primary">
              <span>Start typing</span>
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>

          <ul className="public-hero-pills" aria-label="What you can practise">
            <li>Speed tests</li>
            <li>Structured lessons</li>
            <li>Live progress</li>
          </ul>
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

      <section className="public-products" aria-label="EyerType products">
        <Link
          to="/dashboard"
          className="public-product public-product-clickable pub-glass pub-glass--interactive"
          aria-labelledby="eyertype-product-title"
          aria-describedby="eyertype-product-description"
        >
          <div className="public-product-copy">
            <span className="public-product-kicker">Typing platform</span>
            <h2 className="public-product-title" id="eyertype-product-title">
              EyerType
            </h2>
            <p
              className="public-product-description"
              id="eyertype-product-description"
            >
              Build speed and accuracy with focused tests, lessons, and progress tracking.
            </p>
          </div>
          <span className="public-product-arrow" aria-hidden="true">
            <ArrowUpRight size={20} strokeWidth={1.8} />
          </span>
        </Link>

        <button
          type="button"
          className="public-product public-product-clickable public-product--soon pub-glass pub-glass--interactive"
          aria-labelledby="ielts-product-title"
          aria-describedby="ielts-product-description"
          onClick={showComingSoon}
        >
          <div className="public-product-copy">
            <span className="public-product-kicker">Coming soon</span>
            <h2 className="public-product-title" id="ielts-product-title">
              IELTS Practice
            </h2>
            <p
              className="public-product-description"
              id="ielts-product-description"
            >
              Prepare with timed writing drills and focused essay practice.
            </p>
          </div>
          <span className="public-product-arrow" aria-hidden="true">
            <ArrowUpRight size={20} strokeWidth={1.8} />
          </span>
        </button>
      </section>
    </div>

    <div className="public-home-content">
      <section className="public-benefits" aria-labelledby="public-benefits-title">
        <div className="public-section-intro">
          <p className="public-eyebrow">Practice with purpose</p>
          <h2 className="public-section-title" id="public-benefits-title">
            Everything You Need to Become a Better Typist
          </h2>
        </div>
        <div className="public-benefit-grid">
          {BENEFITS.map((benefit) => (
            <article
              className="public-benefit-card"
              key={benefit.title}
            >
              <span className="public-benefit-icon" aria-hidden="true">
                <benefit.icon size={21} strokeWidth={1.8} />
              </span>
              <h3>{benefit.title}</h3>
              <p>{benefit.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section
        ref={journeyRef}
        className={`public-journey${journeyVisible ? " is-visible" : ""}`}
        aria-labelledby="public-journey-title"
      >
        <div className="public-section-intro">
          <p className="public-eyebrow">A simple path forward</p>
          <h2 className="public-section-title" id="public-journey-title">
            Your Typing Journey
          </h2>
        </div>
        <ol className="public-journey-grid">
          {JOURNEY_STEPS.map((step, index) => (
            <li className="public-journey-step" key={step}>
              <span className="public-journey-checkpoint" aria-hidden="true" />
              <span className="public-journey-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{step}</h3>
            </li>
          ))}
        </ol>
      </section>

      <section className="public-home-cta">
        <div>
          <p className="public-eyebrow">Your next keystroke starts here</p>
          <h2>Ready to Take Your Typing Skills Further?</h2>
          <p>
            Start practicing today and take another step towards faster, more
            accurate typing.
          </p>
        </div>
        <Link to="/test" className="pub-glass pub-button pub-button--primary">
          <span>Start practicing</span>
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </Link>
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
