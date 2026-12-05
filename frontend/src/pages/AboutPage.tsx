const FOCUS_AREAS = [
  {
    title: "Speed",
    text: "Build pace with focused, real-time practice.",
  },
  {
    title: "Accuracy",
    text: "Train precision, not just velocity.",
  },
  {
    title: "Learning",
    text: "Grow through clear, structured lessons.",
  },
] as const;

export default function AboutPage() {
  return (
    <div className="public-page public-about-page">
      <header className="public-about-hero">
        <p className="public-eyebrow">Our story</p>
        <h1 className="public-display">
          About <span className="public-display-accent">EyerType.</span>
        </h1>
        <p className="public-lede">
          EyerType is a focused typing platform created by eyeclal. It brings
          speed tests, structured learning and steady progress into one calm,
          uncluttered space.
        </p>
        <p className="public-about-byline">a product by eyercall</p>
      </header>

      <section className="public-about-statement" aria-labelledby="public-mission-title">
        <p className="public-eyebrow">Mission</p>
        <h2 id="public-mission-title">
          To make typing fluency feel simple, measurable and genuinely
          enjoyable — for first-time learners and experienced typists alike.
        </h2>
      </section>

      <dl className="public-about-focus" aria-label="What EyerType focuses on">
        {FOCUS_AREAS.map((area) => (
          <div key={area.title}>
            <dt>{area.title}</dt>
            <dd>{area.text}</dd>
          </div>
        ))}
      </dl>

      <section
        className="public-about-details"
        aria-label="About EyerCall and EyerType"
      >
        <div className="public-about-columns">
          <article className="public-about-info">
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
              className="public-text-link"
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

          <article className="public-about-info">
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

        <section className="public-about-mission">
          <p className="public-eyebrow">Our mission</p>
          <h2>Making Digital Skills Better</h2>
          <p>
            EyerType aims to make typing practice accessible, simple, engaging,
            and useful for everyone.
          </p>
        </section>
      </section>
    </div>
  );
}