import { BookOpen, Gauge, Target } from "lucide-react";
import { lazy, Suspense } from "react";
import { PublicSurface } from "../components/public";

const EyercallLogo3D = lazy(
  () => import("../components/public/EyercallLogo3D"),
);

const HIGHLIGHTS = [
  {
    icon: Gauge,
    title: "Speed",
    text: "Build pace with focused, real-time practice.",
  },
  {
    icon: Target,
    title: "Accuracy",
    text: "Train precision, not just velocity.",
  },
  {
    icon: BookOpen,
    title: "Learning",
    text: "Grow through clear, structured lessons.",
  },
];

export default function AboutPage() {
  return (
    <>
    <div className="public-page public-about-page">
      <section className="pub-glass public-about">
        <div className="public-about-copy">
          <p className="public-eyebrow">Our story</p>
          <h1 className="public-display">
            About <span className="public-display-accent">EyerType.</span>
          </h1>
          <p className="public-lede">
            EyerType is a focused typing platform created by eyeclal. It brings
            speed tests, structured learning and steady progress into one calm,
            uncluttered space.
          </p>

          <div className="pub-glass public-about-section public-mission">
            <span className="public-section-label">Mission</span>
            <p>
              To make typing fluency feel simple, measurable and genuinely
              enjoyable — for first-time learners and experienced typists alike.
            </p>
          </div>

          <ul className="public-highlights" aria-label="What EyerType focuses on">
            {HIGHLIGHTS.map((item) => (
              <li key={item.title}>
                <PublicSurface
                  className="public-highlight"
                  depth="raised"
                >
                  <span className="public-highlight-icon" aria-hidden="true">
                    <item.icon size={17} strokeWidth={1.8} />
                  </span>
                  <span className="public-highlight-copy">
                    <strong>{item.title}</strong>
                    <span>{item.text}</span>
                  </span>
                </PublicSurface>
              </li>
            ))}
          </ul>

          <p className="public-about-product">a product by eyercall</p>
        </div>

        <div className="public-about-art">
          <Suspense
            fallback={
              <div
                className="public-main-logo public-main-logo--3d"
                data-about-logo="3d"
                aria-hidden="true"
              >
                <span
                  className="public-3d-logo__placeholder"
                  aria-hidden="true"
                />
              </div>
            }
          >
            <EyercallLogo3D />
          </Suspense>
        </div>
      </section>
    </div>

      <section
        className="public-about-details"
        aria-label="About EyerCall and EyerType"
      >
        <div className="public-about-company-grid">
          <article className="pub-glass public-about-info">
            <p className="public-eyebrow">The company</p>
            <h2>About EyerCall</h2>
            <p>
              EyerCall is a technology-focused platform dedicated to building
              useful digital products and web applications that make everyday
              tasks easier and more productive.
            </p>
            <p>
              Through innovative ideas and practical technology, EyerCall
              develops digital experiences designed around usability,
              accessibility, and continuous improvement.
            </p>
            <a
              className="public-about-website"
              href="https://eyercall.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              eyercall.com
              <span aria-hidden="true">↗</span>
            </a>
            <div className="public-about-relationship">
              <strong>EyerCall</strong>
              <span>Company / Technology Platform</span>
            </div>
          </article>

          <article className="pub-glass public-about-info">
            <p className="public-eyebrow">The product</p>
            <h2>Meet EyerType</h2>
            <p>
              EyerType is a typing practice web application developed by
              EyerCall. It helps users improve their typing speed, accuracy,
              and overall keyboard skills through focused typing practice and
              performance tracking.
            </p>
            <p>
              Whether you are a beginner learning to type or someone looking
              to increase your typing speed, EyerType provides a convenient
              environment to practice and improve.
            </p>
            <div className="public-about-relationship">
              <strong>EyerType</strong>
              <span>Typing Practice Web Application</span>
            </div>
          </article>
        </div>

        <section className="pub-glass public-about-mission">
          <p className="public-eyebrow">Our mission</p>
          <h2>Making Digital Skills Better</h2>
          <p>
            EyerType aims to make typing practice accessible, simple, engaging,
            and useful for everyone.
          </p>
        </section>
      </section>
    </>
  );
}