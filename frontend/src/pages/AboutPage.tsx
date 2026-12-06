import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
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

const PRACTICE_LINKS = [
  {
    title: "Typing test",
    to: "/test",
    text: "Timed runs of 15, 30, 60, or 120 seconds, fixed word counts, quotes, or your own text, in English or Urdu. Punctuation and numbers can be switched on when you want them.",
  },
  {
    title: "Structured lessons",
    to: "/learn",
    text: "Guided touch-typing lessons, key drills, and a final certification test, with your progress saved to your account.",
  },
  {
    title: "Urdu course",
    to: "/learn/urdu",
    text: "A separate course that introduces the Urdu keyboard one row at a time, with drills for the letters you will use most.",
  },
  {
    title: "Leaderboard",
    to: "/leaderboard",
    text: "The best eligible result per player for each duration and language, with seasons and clearly marked AI opponents.",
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
            EyerType is a focused typing platform created by EyerCall. It brings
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

      <section
        className="public-about-practice"
        aria-labelledby="public-about-practice-title"
      >
        <header className="public-about-section-head">
          <p className="public-eyebrow">What you can do here</p>
          <h2 id="public-about-practice-title">
            One place for every part of typing practice.
          </h2>
          <p>
            EyerType combines a speed test, a structured course, and a
            leaderboard, so you can warm up, learn a new key, and measure the
            result without leaving the site. You can also race other typists in{" "}
            <Link to="/multiplayer">multiplayer rooms</Link>. Try the test, the
            lessons, and the boards without an account; signing in lets you save
            results, keep lesson progress, and appear on the leaderboard.
          </p>
        </header>

        <div className="public-about-practice-grid">
          {PRACTICE_LINKS.map((item) => (
            <Link
              key={item.title}
              to={item.to}
              className="pub-glass public-about-practice-card"
            >
              <h3>{item.title}</h3>
              <p>{item.text}</p>
              <span className="public-about-practice-link">
                Open {item.title}
                <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="public-about-notes" aria-label="About EyerType practice">
        <div className="public-about-note">
          <h2>Who it is for</h2>
          <p>
            EyerType is for anyone who wants to type more accurately with less
            effort — not only for people chasing leaderboard records.
          </p>
          <ul>
            <li>Beginners learning touch typing for the first time.</li>
            <li>
              Students and professionals who type essays, notes, or reports
              every day.
            </li>
            <li>
              Urdu typists who want structured practice on the Urdu keyboard.
            </li>
            <li>
              Anyone preparing for timed writing tasks who wants an honest
              measure of their speed.
            </li>
          </ul>
          <p className="public-about-note-aside">
            An IELTS practice area is marked &ldquo;Coming Soon&rdquo; in the
            app. It is not available yet, and EyerType does not currently
            provide IELTS preparation or an exam assessment.
          </p>
        </div>

        <div className="public-about-note">
          <h2>How your results are measured</h2>
          <dl className="public-about-definitions">
            <div>
              <dt>Speed (net WPM)</dt>
              <dd>
                Correct characters divided by five, divided by the minutes
                elapsed. Five characters count as one word, the usual typing
                convention.
              </dd>
            </div>
            <div>
              <dt>Raw WPM</dt>
              <dd>
                The same calculation over every printable keystroke, including
                mistakes, so you can see how much speed errors cost you.
              </dd>
            </div>
            <div>
              <dt>Accuracy</dt>
              <dd>
                Correct characters as a share of the characters you typed
                correctly or incorrectly. Backspacing over a mistake removes it
                from the run.
              </dd>
            </div>
            <div>
              <dt>Consistency</dt>
              <dd>
                How evenly your speed is spread across five-second chunks, from
                0 to 100. A steady pace scores higher than a bursty one.
              </dd>
            </div>
          </dl>
          <p className="public-about-note-aside">
            When a test finishes, the server replays your keystrokes to
            recalculate these numbers. Leaderboard results are never taken from
            the browser alone.
          </p>
        </div>
      </section>
    </div>
  );
}
