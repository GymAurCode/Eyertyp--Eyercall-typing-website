import { Link } from "react-router-dom";
import ThemeLogo from "../ThemeLogo";

const EXPLORE_LINKS = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
  { to: "/privacy", label: "Privacy Policy" },
  { to: "/terms", label: "Terms & Conditions" },
] as const;

const PRACTICE_LINKS = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/test", label: "Typing test" },
  { to: "/learn", label: "Structured lessons" },
] as const;

export default function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="public-footer-inner">
        <div className="public-footer-brand">
          <Link to="/" className="public-footer-logo" aria-label="EyerType home">
            <ThemeLogo />
            <span>EyerType</span>
          </Link>
          <p>
            A focused place to practise typing, read your results, and build
            speed without noise.
          </p>
        </div>

        <nav className="public-footer-column" aria-label="Practice links">
          <h2 className="public-footer-heading">Practice</h2>
          <ul>
            {PRACTICE_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="public-footer-column" aria-label="Company links">
          <h2 className="public-footer-heading">Explore</h2>
          <ul>
            {EXPLORE_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="public-footer-column public-footer-connect">
          <h2 className="public-footer-heading">Connect With Us</h2>
          <ul>
            <li>
              <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a>
            </li>
            <li>
              <a
                href="https://eyercall.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                eyercall.com
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="public-footer-bottom">
        <span>© 2026 EyerType. All rights reserved.</span>
        <span>A product by EyerCall</span>
      </div>
    </footer>
  );
}