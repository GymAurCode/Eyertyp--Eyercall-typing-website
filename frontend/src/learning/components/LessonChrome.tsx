import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Menu, RefreshCw, Settings } from "lucide-react";

interface LessonChromeProps {
  title: string;
  language?: "english" | "urdu";
  /** 0–100. */
  progress: number;
  /** e.g. "Exercise 2 of 4" — shown as the topbar eyebrow and in the footer. */
  stepLabel?: string;
  onBack: () => void;
  onRestart: () => void;
  onSkip?: () => void;
  children: ReactNode;
}

export default function LessonChrome({
  title,
  language = "english",
  progress,
  stepLabel,
  onBack,
  onRestart,
  onSkip,
  children,
}: LessonChromeProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const clamped = Math.max(0, Math.min(100, progress));

  return (
    <div className="learn-shell">
      <header className="learn-topbar">
        <div className="learn-topbar-left">
          <button
            type="button"
            className="learn-icon-btn"
            onClick={onBack}
            aria-label="Back to lessons"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="learn-topbar-heading">
            {stepLabel ? (
              <span className="learn-topbar-eyebrow">{stepLabel}</span>
            ) : null}
            <span className="learn-topbar-title" dir="auto">
              {title}
            </span>
          </div>
        </div>

        <div className="learn-topbar-right" ref={menuRef}>
          <button
            type="button"
            className="learn-icon-btn"
            onClick={onRestart}
            aria-label="Restart exercise"
          >
            <RefreshCw size={18} />
          </button>
          <Link
            to="/settings"
            className="learn-icon-btn"
            aria-label="Settings"
          >
            <Settings size={19} />
          </Link>
          <button
            type="button"
            className="learn-icon-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Lesson menu"
            aria-expanded={menuOpen}
          >
            <Menu size={22} />
          </button>

          {menuOpen && (
            <div className="learn-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="learn-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  onRestart();
                }}
              >
                Restart exercise
              </button>
              {onSkip && (
                <button
                  type="button"
                  role="menuitem"
                  className="learn-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onSkip();
                  }}
                >
                  Skip exercise
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="learn-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  onBack();
                }}
              >
                Exit lesson
              </button>
              <div className="learn-menu-divider" />
              <div className="learn-menu-label">Course language</div>
              <Link
                to="/learn"
                role="menuitem"
                className={`learn-menu-item ${language === "english" ? "is-current" : ""}`}
                onClick={() => setMenuOpen(false)}
              >
                English
              </Link>
              <Link
                to="/learn/urdu"
                role="menuitem"
                className={`learn-menu-item learn-menu-item-urdu ${language === "urdu" ? "is-current" : ""}`}
                onClick={() => setMenuOpen(false)}
              >
                اردو
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className="learn-stage">{children}</main>

      <footer className="learn-footer">
        <div
          className="learn-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(clamped)}
          aria-label="Exercise progress"
        >
          <div
            className="learn-progress-fill"
            style={{ width: `${clamped}%` }}
          />
        </div>
        <span className="learn-footer-value">{Math.round(clamped)}%</span>
      </footer>
    </div>
  );
}