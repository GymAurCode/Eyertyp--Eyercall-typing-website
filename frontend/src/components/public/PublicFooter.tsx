import { Link } from "react-router-dom";
import ThemeLogo from "../ThemeLogo";

const QUICK_LINKS = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export default function PublicFooter() {
  return (
    <footer className="pub-glass public-footer">
      <div className="public-footer-brand">
        <Link to="/" className="public-footer-logo" aria-label="EyerType home">
          <ThemeLogo />
          EyerType
        </Link>
        <p>Practice smarter. Type faster. Improve every day.</p>
      </div>

      <nav className="public-footer-links" aria-label="Footer quick links">
        <h2 className="public-footer-heading">Quick Links</h2>
        <ul>
          {QUICK_LINKS.map((item) => (
            <li key={item.to}>
              <Link to={item.to}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="public-footer-connect">
        <h2 className="public-footer-heading">Connect With Us</h2>
        <ul>
          <li>
            <span>Email:</span>{" "}
            <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a>
          </li>
          <li>
            <span>Website:</span>{" "}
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

      <div className="public-footer-bottom">
        <span>© 2026 EyerType. All rights reserved.</span>
        <span>
          Powered by{" "}
          <a
            href="https://eyercall.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            EyerCall
          </a>
        </span>
      </div>
    </footer>
  );
}
