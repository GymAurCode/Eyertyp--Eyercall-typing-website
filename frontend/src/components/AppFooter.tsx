import { Link } from "react-router-dom";
import ThemeLogo from "./ThemeLogo";

const LINKS = [
  { to: "/about", label: "About" },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/dashboard", label: "Dashboard" },
  { to: "/settings", label: "Settings" },
];

export default function AppFooter() {
  return (
    <footer className="border-t border-[var(--glass-border)] bg-[var(--surface)] py-6 backdrop-blur-[var(--glass-blur-sm)]">
      <div className="max-w-[var(--container-max)] mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <ThemeLogo alt="" className="h-6 w-6" />
          <span className="font-medium text-[var(--text)]">EyerType</span>
        </div>
        <nav className="flex gap-4 flex-wrap" aria-label="Footer">
          {LINKS.map((link) => (
            <Link key={link.to} to={link.to} className="footer-link hover:text-[var(--text)] transition-colors">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
