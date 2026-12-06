import { apiAssetUrl } from "../api/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import ThemeLogo from "./ThemeLogo";
import {
  Award,
  BarChart3,
  Gamepad2,
  GraduationCap,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Settings as SettingsIcon,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAuthStore } from "../stores/authStore";
import { TitleBadge } from "./title-visuals";
import { useSettingsStore } from "../stores/settingsStore";
import { Button } from "./ui";
import type { ThemeKey } from "../themes";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Test", icon: Zap, end: true },
  { to: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { to: "/learn", label: "Learn", icon: GraduationCap },
  { to: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { to: "/multiplayer", label: "Multiplayer", icon: Users },
  /*
   * Games opens the racing game directly.
   *
   * The game has its mode selector inside it, so there is nothing between the
   * nav and the game. The other games are still on the games list, which the
   * racing game's own "Back to games" button leads to.
   */
  { to: "/games/car-race", label: "Games", icon: Gamepad2 },
  { to: "/stats", label: "Statistics", icon: BarChart3 },
  { to: "/achievements", label: "Achievements", icon: Award },
];

/** Closes a floating element on outside click or Escape. */
function useDismissable(
  ref: React.RefObject<HTMLElement | null>,
  onDismiss: () => void,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onDismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [active, onDismiss, ref]);
}

function ThemeIconButton() {
  const theme = useSettingsStore((s) => s.settings.theme);
  const set = useSettingsStore((s) => s.set);

  // Only offer a light/dark flip from the navbar; the full set lives in
  // Settings -> Appearance.
  const isDark = theme !== "light";
  const next: ThemeKey = isDark ? "light" : "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <button
      type="button"
      onClick={() => set({ theme: next })}
      title={label}
      aria-label={label}
      className="navbar-icon-btn"
    >
      {isDark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

function Avatar({ username, avatarUrl }: { username: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    return (
      <span className="navbar-avatar">
        <img src={apiAssetUrl(avatarUrl) ?? undefined} alt="" />
      </span>
    );
  }
  return (
    <span className="navbar-avatar" aria-hidden="true">
      {username.charAt(0).toUpperCase()}
    </span>
  );
}

function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useRef<HTMLDivElement>(null);
  useDismissable(ref, close, open);

  if (!user) {
    return (
      <div className="hidden items-center gap-2 sm:flex">
        <Link to="/login" className="btn btn-sm btn-ghost">
          <LogIn size={14} />
          Log in
        </Link>
        <Link to="/register" className="btn btn-sm btn-primary">
          Sign up
        </Link>
      </div>
    );
  }

  const items = [
    { to: `/profile/${user.username}`, icon: UserIcon, label: "Profile" },
    { to: "/history", icon: BarChart3, label: "History" },
    { to: "/stats", icon: Trophy, label: "Statistics" },
    { to: "/settings", icon: SettingsIcon, label: "Settings" },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="navbar-user-btn"
      >
        <Avatar username={user.username} avatarUrl={user.avatar_url} />
        <span className="navbar-user-identity">
          <span className="navbar-user-name">{user.username}</span>
          {user.title && <TitleBadge title={user.title} size="xs" />}
        </span>
      </button>

      {open && (
        <div role="menu" className="menu">
          <div className="menu-header">
            <Avatar username={user.username} avatarUrl={user.avatar_url} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate text-sm font-medium text-[var(--text)]">
                  {user.username}
                </span>
                {user.title && <TitleBadge title={user.title} size="xs" />}
              </div>
              <div className="truncate text-xs text-[var(--text-subtle)]">
                {user.email}
              </div>
            </div>
          </div>

          {items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              role="menuitem"
              onClick={close}
              className="menu-item"
            >
              <item.icon size={15} />
              {item.label}
            </Link>
          ))}

          <div className="menu-sep" />

          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              close();
              await logout();
              navigate("/");
            }}
            className="menu-item"
          >
            <LogOut size={15} />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

export default function TopNavbar() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const headerRef = useRef<HTMLElement>(null);
  useDismissable(headerRef, closeMobile, mobileOpen);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  return (
    <header ref={headerRef} className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand" onClick={closeMobile}>
          <span className="navbar-brand-mark" aria-hidden="true">
            <ThemeLogo />
          </span>
          <span>TypeMaster</span>
        </Link>

        <nav className="navbar-links" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `navbar-link${isActive ? " is-active" : ""}`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon size={15} aria-hidden="true" />
                  <span>{item.label}</span>
                  {isActive && <span className="sr-only">(current page)</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="navbar-actions">
          <ThemeIconButton />
          <Link
            to="/settings"
            title="Settings"
            aria-label="Settings"
            className="navbar-icon-btn"
          >
            <SettingsIcon size={17} />
          </Link>
          <AccountMenu />
          <Button
            variant="ghost"
            iconOnly
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="navbar-burger"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </Button>
        </div>
      </div>

      {mobileOpen && (
        <>
          <button
            type="button"
            className="navbar-backdrop"
            aria-label="Close menu"
            onClick={closeMobile}
          />
          <div id="mobile-nav" className="navbar-drawer">
            <nav aria-label="Mobile" className="flex flex-col gap-0.5">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeMobile}
                  className={({ isActive }) =>
                    `navbar-drawer-link${isActive ? " is-active" : ""}`
                  }
                >
                  <item.icon size={16} aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}

              <div className="navbar-drawer-sep" />

              {user ? (
                <>
                  <Link
                    to={`/profile/${user.username}`}
                    onClick={closeMobile}
                    className="navbar-drawer-link"
                  >
                    <UserIcon size={16} aria-hidden="true" />
                    Profile
                  </Link>
                  <Link
                    to="/history"
                    onClick={closeMobile}
                    className="navbar-drawer-link"
                  >
                    <BarChart3 size={16} aria-hidden="true" />
                    History
                  </Link>
                  <Link
                    to="/settings"
                    onClick={closeMobile}
                    className="navbar-drawer-link"
                  >
                    <SettingsIcon size={16} aria-hidden="true" />
                    Settings
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      closeMobile();
                      await useAuthStore.getState().logout();
                      navigate("/");
                    }}
                    className="navbar-drawer-link w-full"
                  >                    <LogOut size={16} aria-hidden="true" />
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={closeMobile}
                    className="navbar-drawer-link"
                  >
                    <LogIn size={16} aria-hidden="true" />
                    Log in
                  </Link>
                  <Link
                    to="/register"
                    onClick={closeMobile}
                    className="navbar-drawer-link"
                  >
                    Log in to save results
                  </Link>
                </>
              )}
            </nav>
          </div>
        </>
      )}
    </header>
  );
}