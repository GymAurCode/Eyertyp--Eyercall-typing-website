import { useState, type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, Globe } from "lucide-react";
import { LottiePlayer } from "../components/liquid-glass";
import growthAnimation from "../../assets/Growth Illustration.json";

type ContactFeedback =
  | { kind: "error"; message: string }
  | { kind: "ready"; message: string; mailto: string }
  | null;

export default function ContactPage() {
  const [feedback, setFeedback] = useState<ContactFeedback>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;

    if (!form.checkValidity()) {
      form.reportValidity();
      setFeedback({
        kind: "error",
        message: "Please complete all fields with a valid email address.",
      });
      return;
    }

    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const email = String(values.get("email") ?? "").trim();
    const message = String(values.get("message") ?? "").trim();

    if (!name || !email || !message) {
      setFeedback({
        kind: "error",
        message: "Please enter your name, email, and message.",
      });
      return;
    }

    const subject = `EyerType enquiry from ${name}`;
    const body = `Name: ${name}\nEmail: ${email}\n\n${message}`;
    const mailto = `mailto:eyercall@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    setFeedback({
      kind: "ready",
      message: "Your message is ready. Open your email app to send it.",
      mailto,
    });
  };

  return (
    <section className="public-page public-contact-page">
      <section className="public-contact-layout" aria-label="Contact EyerCall">
        <div className="public-contact-copy">
          <div className="public-contact-intro">
            <h1 className="public-display">
              Get in <span className="public-display-accent">touch.</span>
            </h1>
            <p className="public-lede">
              Questions about EyerType, feedback on your practice, or a
              collaboration idea? We would love to hear from you.
            </p>
          </div>

          <div
            className="public-growth-illustration"
            role="img"
            aria-label="Animated growth illustration"
          >
            <LottiePlayer
              data={growthAnimation}
              className="public-growth-lottie"
              loop
              autoplay
              style={{ display: "block", width: "100%", height: "100%" }}
            />
          </div>

        </div>

        <form
          className="pub-glass public-contact-card"
          aria-labelledby="public-contact-card-title"
          onSubmit={handleSubmit}
        >
          <p className="public-eyebrow">We are here to help</p>
          <h2 id="public-contact-card-title">Send a message</h2>

          <div className="public-contact-fields">
            <label className="public-contact-field" htmlFor="contact-name">
              <span>Name</span>
              <input
                autoComplete="name"
                id="contact-name"
                name="name"
                placeholder="Your name"
                required
                maxLength={100}
              />
            </label>

            <label className="public-contact-field" htmlFor="contact-email">
              <span>Email</span>
              <input
                autoComplete="email"
                id="contact-email"
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                maxLength={254}
              />
            </label>

            <label className="public-contact-field" htmlFor="contact-message">
              <span>Message</span>
              <textarea
                id="contact-message"
                name="message"
                placeholder="How can we help?"
                required
                minLength={5}
                maxLength={3000}
                rows={4}
              />
            </label>
          </div>

          <button
            className="pub-glass pub-button pub-button--primary public-contact-submit"
            type="submit"
          >
            <span>Send message</span>
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>

          {feedback && (
            <p
              className={`public-contact-feedback public-contact-feedback--${feedback.kind}`}
              role={feedback.kind === "error" ? "alert" : "status"}
            >
              {feedback.message}
              {feedback.kind === "ready" && (
                <a href={feedback.mailto}>Open email app</a>
              )}
            </p>
          )}

          <p className="public-contact-direct-email">
            Prefer email? <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a>
          </p>
        </form>
      </section>

      <a
        className="public-contact-website"
        href="https://eyercall.com"
        target="_blank"
        rel="noopener noreferrer"
      >
        <Globe size={16} strokeWidth={1.8} aria-hidden="true" />
        <span>https://eyercall.com</span>
        <ArrowUpRight size={15} strokeWidth={1.8} aria-hidden="true" />
      </a>
    </section>
  );
}
