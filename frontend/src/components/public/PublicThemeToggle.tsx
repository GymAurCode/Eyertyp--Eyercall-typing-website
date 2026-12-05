import { Moon, Sun } from "lucide-react";
import { useSettingsStore } from "../../stores/settingsStore";
import { resolveTheme, type ThemeKey } from "../../themes";

/**
 * Light/dark switch for the public shell.
 *
 * It writes through the same persisted settings store as the in-app settings
 * page, so the choice survives navigation, reloads and the server sync.
 */
export default function PublicThemeToggle() {
  const theme = useSettingsStore((s) => s.settings.theme);
  const set = useSettingsStore((s) => s.set);

  const isDark = resolveTheme(theme) !== "light";
  const next: ThemeKey = isDark ? "light" : "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <button
      type="button"
      className="pub-glass public-theme-toggle"
      onClick={() => set({ theme: next })}
      title={label}
      aria-label={label}
    >
      {isDark ? (
        <Sun className="theme-icon" size={16} strokeWidth={1.8} aria-hidden="true" />
      ) : (
        <Moon className="theme-icon" size={16} strokeWidth={1.8} aria-hidden="true" />
      )}
    </button>
  );
}
