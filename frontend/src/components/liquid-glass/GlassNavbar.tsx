import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import ThemeLogo from "../ThemeLogo";
import {
  Award,
  BarChart3,
  Check,
  Gamepad2,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Palette,
  Settings as SettingsIcon,
  Trophy,
  User as UserIcon,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAuthStore } from "../../stores/authStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { THEME_OPTIONS } from "../../themes";
import { GlassButton } from "./GlassButton";
import { GlassDropdown, GlassDropdownSeparator } from "./GlassDropdown";
import { TitleBadge } from "../title-visuals";
import "../../styles/theme-picker.css";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/test", label: "Test", icon: Zap },
  { to: "/learn", label: "Learn", icon: GraduationCap },
  { to: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { to: "/multiplayer", label: "Multiplayer", icon: Users },
  { to: "/games", label: "Games", icon: Gamepad2 },
  { to: "/achievements", label: "Achievements", icon: Award },
];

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
  const patch = useSettingsStore((s) => s.patch);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useRef<HTMLDivElement>(null);
  useDismissable(ref, close, open);

  const current = THEME_OPTIONS.find((option) => option.key === theme);
  const label = `Choose theme${current ? ` (${current.label})` : ""}`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="lg-navbar-icon-btn"
      >
        <Palette className="theme-icon" size={16} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Themes"
          className="lg-menu navbar-theme-picker"
        >
          <div role="presentation" className="navbar-theme-picker__header">
            <span className="navbar-theme-picker__title">Theme</span>
            <span className="navbar-theme-picker__current">
              {current?.label ?? "Monochrome"}
            </span>
          </div>

          <div role="group" aria-label="Theme options" className="navbar-theme-picker__grid">
            {THEME_OPTIONS.map((option) => {
              const active = theme === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  title={option.description}
                  onClick={() => {
                    void patch({ theme: option.key });
                    close();
                  }}
                  className="navbar-theme-option"
                >
                  <span
                    aria-hidden="true"
                    className="navbar-theme-preview"
                    style={{ background: option.preview.bg }}
                  >
                    <span
                      className="navbar-theme-preview__surface"
                      style={{ background: option.preview.surface }}
                    >
                      <i
                        className="navbar-theme-preview__line"
                        style={{ background: option.preview.text }}
                      />
                      <i
                        className="navbar-theme-preview__line navbar-theme-preview__line--accent"
                        style={{ background: option.preview.accent }}
                      />
                      <i
                        className="navbar-theme-preview__mark"
                        style={{ background: option.preview.correct }}
                      />
                      <i
                        className="navbar-theme-preview__mark navbar-theme-preview__mark--wrong"
                        style={{ background: option.preview.incorrect }}
                      />
                    </span>
                  </span>
                  <span className="navbar-theme-option__label">
                    <span>{option.label}</span>
                    {active && <Check size={11} aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ username, avatarUrl }: { username: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    return (
      <span className="lg-navbar-avatar">
        <img src={avatarUrl} alt="" />
      </span>
    );
  }
  return (
    <span className="lg-navbar-avatar" aria-hidden="true">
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
      <div className="hidden sm:flex items-center gap-2">
        <Link to="/login" className="lg-btn lg-btn-ghost lg-btn-sm">
          <LogIn size={14} />
          <span className="ml-1">Log in</span>
        </Link>
        <Link to="/register" className="lg-btn lg-btn-primary lg-btn-sm">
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
        className="lg-navbar-user-btn"
      >
        <Avatar username={user.username} avatarUrl={user.avatar_url} />
        <span className="navbar-user-identity">
          <span className="hidden sm:inline text-sm font-medium text-[var(--text)]">
            {user.username}
          </span>
          {user.title && <TitleBadge title={user.title} size="xs" />}
        </span>
      </button>

      {open && (
        <GlassDropdown open={open} onClose={close}>
          <div className="mb-2 flex items-center gap-2 px-2 py-2 border-b border-[var(--glass-border)]">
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
              onClick={close}
              role="menuitem"
              className="lg-menu-item"
            >
              <item.icon size={15} aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <GlassDropdownSeparator />
          <button
            type="button"
            role="menuitem"
            className="lg-menu-item"
            onClick={async () => {
              close();
              await logout();
              navigate("/");
            }}
          >
            <LogOut size={15} />
            Log out
          </button>
        </GlassDropdown>
      )}
    </div>
  );
}

export default function GlassNavbar() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const headerRef = useRef<HTMLElement>(null);
  useDismissable(headerRef, closeMobile, mobileOpen);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const { pathname } = useLocation();
  void pathname;

  return (
    <header ref={headerRef} className="lg-navbar fixed top-[var(--space-3)] left-1/2 -translate-x-1/2 z-[var(--z-navbar)] w-full max-w-[calc(var(--container-max)-var(--space-6))] h-[56px] pointer-events-auto">
      <div className="flex h-full items-center justify-between gap-3 px-4">
        <div className="lg-navbar-leading">
          <Link
            to="/"
            className="lg-navbar-home"
            title="Home"
            aria-label="Home"
          >
            <Home size={15} aria-hidden="true" />
          </Link>
          <Link to="/dashboard" className="lg-navbar-brand">
            <span className="lg-navbar-brand-mark" aria-hidden="true">
              <ThemeLogo />
            </span>
            <span className="hidden sm:inline">EyerType</span>
          </Link>
        </div>

        <nav className="lg-navbar-links" aria-label="Application">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `lg-navbar-link${isActive ? " is-active" : ""}`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon size={15} aria-hidden="true" />
                  <span className="ml-1.5">{item.label}</span>
                  {isActive && <span className="sr-only">(current page)</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="lg-navbar-actions flex items-center gap-1 flex-shrink-0">
          <ThemeIconButton />
          <Link
            to="/settings"
            title="Settings"
            aria-label="Settings"
            className="lg-navbar-icon-btn"
          >
            <SettingsIcon size={16} />
          </Link>
          <AccountMenu />
          <GlassButton
            variant="ghost"
            iconOnly
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="lg-navbar-icon-btn lg-navbar-burger"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </GlassButton>
        </div>
      </div>

      {mobileOpen && (
        <>
          <button
            type="button"
            className="navbar-backdrop fixed inset-0 z-[calc(var(--z-dropdown)-1)]"
            aria-label="Close menu"
            onClick={closeMobile}
          />
          <div id="mobile-nav" className="lg-navbar-drawer fixed top-[calc(var(--navbar-height)+var(--space-4))] left-[var(--space-3)] right-[var(--space-3)] z-[var(--z-dropdown)] max-w-[420px] max-h-[calc(100vh-var(--navbar-height)-var(--space-6))] overflow-y-auto p-3 pointer-events-auto">
            <nav aria-label="Mobile" className="flex flex-col gap-0.5">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeMobile}
                  className={({ isActive }) =>
                    `lg-navbar-drawer-link${isActive ? " is-active" : ""}`
                  }
                >
                  <item.icon size={16} aria-hidden="true" />
                  <span className="ml-3">{item.label}</span>
                </NavLink>
              ))}
              <div className="h-px mx-3 my-2 bg-[var(--glass-border)]" />
              {user ? (
                <>
                  <Link to={`/profile/${user.username}`} onClick={closeMobile} className="lg-navbar-drawer-link">
                    <UserIcon size={16} aria-hidden="true" />
                    <span className="ml-3">Profile</span>
                  </Link>
                  <Link to="/history" onClick={closeMobile} className="lg-navbar-drawer-link">
                    <BarChart3 size={16} aria-hidden="true" />
                    <span className="ml-3">History</span>
                  </Link>
                  <Link to="/settings" onClick={closeMobile} className="lg-navbar-drawer-link">
                    <SettingsIcon size={16} aria-hidden="true" />
                    <span className="ml-3">Settings</span>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      closeMobile();
                      await useAuthStore.getState().logout();
                      navigate("/");
                    }}
                    className="lg-navbar-drawer-link w-full"
                  >
                    <LogOut size={16} aria-hidden="true" />
                    <span className="ml-3">Log out</span>
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" onClick={closeMobile} className="lg-navbar-drawer-link">
                    <LogIn size={16} aria-hidden="true" />
                    <span className="ml-3">Log in</span>
                  </Link>
                  <Link to="/register" onClick={closeMobile} className="lg-navbar-drawer-link">
                    <span className="ml-3">Log in to save results</span>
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
