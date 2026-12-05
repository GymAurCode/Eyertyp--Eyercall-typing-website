import { Link } from "react-router-dom";
import ThemeLogo from "./ThemeLogo";

const FOOTER_GROUPS = [
  {
    heading: "Practice",
    links: [
      { to: "/test", label: "Typing test" },
      { to: "/learn", label: "Learn" },
      { to: "/dashboard", label: "Dashboard" },
      { to: "/leaderboard", label: "Leaderboard" },
    ],
  },
  {
    heading: "Your activity",
    links: [
      { to: "/history", label: "History" },
      { to: "/stats", label: "Statistics" },
      { to: "/settings", label: "Settings" },
    ],
  },
  {
    heading: "EyerType",
    links: [
      { to: "/about", label: "About" },
      { to: "/contact", label: "Contact" },
    ],
  },
] as const;

export default function AppFooter() {
  return (
    <footer className="app-footer">
      <div className="app-footer__inner">
        <div className="app-footer__brand">
          <Link to="/" className="app-footer__logo" aria-label="EyerType home">
            <ThemeLogo alt="" />
            <span>EyerType</span>
          </Link>
          <p>Focused typing practice, measured clearly.</p>
        </div>

        <nav className="app-footer__nav" aria-label="Footer">
          {FOOTER_GROUPS.map((group) => (
            <div className="app-footer__group" key={group.heading}>
              <h2>{group.heading}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className="footer-link">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="app-footer__bottom">
        <span>© 2026 EyerType</span>
        <span>Built by EyerCall</span>
      </div>
    </footer>
  );
}