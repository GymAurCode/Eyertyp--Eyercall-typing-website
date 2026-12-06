import { ArrowUpRight } from "lucide-react";
import EyercallLogo3D from "../components/public/EyercallLogo3D";

const ABOUT_CARDS = [
  {
    title: "Our Mission",
    text: "EyerType is built to help you type faster, make fewer mistakes, and stay consistent. Every session is designed to strengthen accuracy and confidence at the keyboard, so progress feels clear and achievable.",
  },
  {
    title: "Our Vision",
    text: "We are working toward an accessible, engaging typing platform where anyone can practise with ease — regardless of age, skill level, or device. EyerType should feel welcoming from the very first word.",
  },
] as const;

export default function AboutPage() {
  return (
    <div className="public-page public-about-page">
      <header className="public-about-hero">
        <div className="public-about-hero-copy">
          <p className="public-eyebrow">Our story</p>
          <h1 className="public-display">
            About <span className="public-display-accent">EyerType.</span>
          </h1>
          <p className="public-lede">
            EyerType is a focused typing platform created by eyeclal. It brings
            speed tests, structured learning and steady progress into one calm,
            uncluttered space.
          </p>
          <p className="public-about-detail">
            The idea is simple: practise in short, deliberate sessions, see the
            numbers after every run, and let small gains add up. No noisy
            dashboards, no gimmicks — just the tools that make typing feel easier
            week after week.
          </p>

          <a
            className="pub-button pub-button--primary public-about-cta"
            href="https://eyercall.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>Explore EyerCall</span>
            <span className="pub-button-icon" aria-hidden="true">
              <ArrowUpRight size={16} strokeWidth={2} />
            </span>
          </a>

          <p className="public-about-byline">a product by eyercall</p>
        </div>

        {/* The EyerCall mark turns slowly on the right, balancing the copy. */}
        <div className="public-about-hero-art">
          <EyercallLogo3D />
        </div>
      </header>

      <section
        className="public-about-intro"
        aria-labelledby="public-about-intro-title"
      >
        <h2 id="public-about-intro-title">
          A calmer way to build real typing confidence.
        </h2>
        <p>
          Practice should feel focused, not overwhelming. EyerType keeps the
          essentials close at hand and gives you clear feedback, so every
          session moves you steadily forward.
        </p>
      </section>

      <section
        className="public-about-cards"
        aria-label="EyerType mission and vision"
      >
        {ABOUT_CARDS.map((card) => (
          <article className="pub-glass public-about-card" key={card.title}>
            <h2>{card.title}</h2>
            <p>{card.text}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
