import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  PageTransition,
  PublicFooter,
  PublicLinkButton,
  PublicThemeToggle,
} from "../components/public";
import { adPlacementsFor } from "../config/ads";
import AdSidebar from "../components/ads/AdSidebar";
import ThemeLogo from "../components/ThemeLogo";
import { useSettingsStore } from "../stores/settingsStore";
import { isLightTheme, resolveTheme } from "../themes";
import { useReleaseUpdates } from "../components/releases/ReleaseUpdatesProvider";

const PUBLIC_LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About", end: false },
  { to: "/contact", label: "Contact", end: false },
  { to: "/whats-new", label: "What's New", end: false },
] as const;

export default function PublicLayout() {
  const { pathname } = useLocation();
  const { unreadCount } = useReleaseUpdates();
  const theme = useSettingsStore((s) => s.settings.theme);
  const publicScheme = isLightTheme(resolveTheme(theme)) ? "light" : "dark";
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markUnavailable = useCallback((placementId: string) => {
    setUnavailableIds((current) => new Set(current).add(placementId));
  }, []);

  useEffect(() => {
    setUnavailableIds(new Set());
  }, [pathname]);

  const placements = adPlacementsFor(pathname);
  const leftAd = placements.find(
    (placement) =>
      placement.position === "left" && !unavailableIds.has(placement.id),
  );
  const rightAd = placements.find(
    (placement) =>
      placement.position === "right" && !unavailableIds.has(placement.id),
  );
  const sideMode =
    leftAd && rightAd ? "both" : leftAd ? "left" : rightAd ? "right" : undefined;

  return (
    <div className="public-shell" data-public-theme={publicScheme}>
      <div className="public-atmosphere" aria-hidden="true">
        <span className="public-mesh-layer" />
        <span className="public-mesh-layer" />
      </div>

      <header className="public-nav-wrap">
        <nav className="public-nav" aria-label="Public navigation">
          <Link to="/" className="public-brand" aria-label="EyerType home">
            <span className="public-brand-mark" aria-hidden="true">
              <ThemeLogo />
            </span>
            <span className="public-brand-name">EyerType</span>
          </Link>

          <div className="public-nav-links">
            {PUBLIC_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `public-nav-link${isActive ? " is-active" : ""}`
                }
              >
                <>
                  {item.label}
                  {item.to === "/whats-new" && unreadCount > 0 && (
                    <>
                      <span className="public-nav-release-dot" aria-hidden="true" />
                      <span className="sr-only">{unreadCount} unread updates</span>
                    </>
                  )}
                </>
              </NavLink>
            ))}
          </div>

          <div className="public-nav-actions">
            <PublicThemeToggle />
            <PublicLinkButton
              to="/dashboard"
              variant="primary"
              small
              className="public-nav-cta"
              iconAfter={<ArrowUpRight size={14} strokeWidth={2} />}
            >
              Open App
            </PublicLinkButton>
          </div>
        </nav>
      </header>

      <main
        key={pathname}
        className="public-main"
        data-ads={sideMode}
      >
        {leftAd && (
          <AdSidebar
            placementId={leftAd.id}
            className="public-ad-rail"
            onUnavailable={markUnavailable}
          />
        )}
        <div className="public-main-content">
          <PageTransition key={pathname}>
            <Outlet />
          </PageTransition>
        </div>
        {rightAd && (
          <AdSidebar
            placementId={rightAd.id}
            className="public-ad-rail"
            onUnavailable={markUnavailable}
          />
        )}
      </main>

      {/* The marketing footer is a full-width stage, not a card inside the
          page column. It remains separate from the application footer. */}
      <PublicFooter />
    </div>
  );
}