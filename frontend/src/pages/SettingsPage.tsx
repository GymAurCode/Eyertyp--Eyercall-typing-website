import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Award,
  Monitor,
  MousePointer2,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useSettingsStore } from "../stores/settingsStore";
import { fontStack, TYPING_FONTS } from "../lib/fonts";
import { THEME_OPTIONS } from "../themes";
import { WORD_LIST_META, isWordListKey, type WordListKey } from "../lib/wordlists";
import { getAccessToken } from "../api/client";
import { useAuthStore } from "../stores/authStore";
import type { CaretStyle } from "../lib/types";
import { GlassSlider } from "../components/liquid-glass";
import TitleStudio from "../components/TitleStudio";
import {
  Button,
  Card,
  Modal,
  Segmented,
  Select,
  SwitchRow,
} from "../components/ui";

type SectionId =
  | "themes"
  | "cursor"
  | "appearance"
  | "test"
  | "text"
  | "sound"
  | "titles"
  | "account";

interface Section {
  id: SectionId;
  label: string;
  icon: ReactNode;
}

const SECTIONS: Section[] = [
  { id: "themes", label: "Themes", icon: <Palette size={15} /> },
  { id: "cursor", label: "Cursor", icon: <MousePointer2 size={15} /> },
  { id: "appearance", label: "Appearance", icon: <Monitor size={15} /> },
  { id: "test", label: "Test behaviour", icon: <SlidersHorizontal size={15} /> },
  { id: "text", label: "Text & language", icon: <Sparkles size={15} /> },
  { id: "sound", label: "Sound", icon: <Volume2 size={15} /> },
  { id: "titles", label: "Title Studio", icon: <Award size={15} /> },
  { id: "account", label: "Account", icon: <Save size={15} /> },
];

const CARET_OPTIONS: Array<{ value: CaretStyle; label: string }> = [
  { value: "line", label: "Line" },
  { value: "thin-line", label: "Thin" },
  { value: "thick-line", label: "Thick" },
  { value: "block", label: "Block" },
  { value: "underline", label: "Underline" },
];

const BLINK_OPTIONS = [
  { value: "slow" as const, label: "Slow" },
  { value: "normal" as const, label: "Normal" },
  { value: "fast" as const, label: "Fast" },
];

const CURSOR_COLOR_OPTIONS = [
  { value: "theme" as const, label: "Theme" },
  { value: "custom" as const, label: "Custom" },
];

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 28, 32];
const FONT_WEIGHTS = [400, 500, 600, 700];

/** The real character state classes, so the preview uses the live palette. */
function TypingSample({
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
}: {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
}) {
  return (
    <div
      className="settings-type-sample"
      style={{
        fontFamily: fontStack(fontFamily),
        fontSize: Math.min(fontSize, 24),
        fontWeight,
        lineHeight,
      }}
      aria-label="Typing colour preview"
    >
      <span className="tchar correct">The quick brown </span>
      <span className="tchar incorrect">foxx</span>
      <span className="tchar"> jumps over the </span>
      <span className="tchar current">lazy</span>
      <span className="tchar"> dog.</span>
    </div>
  );
}

function CursorPreview({
  style,
  blink,
  speed,
  color,
}: {
  style: CaretStyle;
  blink: boolean;
  speed: "slow" | "normal" | "fast";
  color: string;
}) {
  const block = style === "block";
  const underline = style === "underline";
  const width =
    style === "thin-line" ? 1 : style === "thick-line" ? 4 : block || underline ? 12 : 2;
  const height = block ? 28 : underline ? 2 : 28;
  const duration = speed === "slow" ? "1.45s" : speed === "fast" ? "0.62s" : "1s";
  return (
    <div className="settings-cursor-preview" aria-label="Cursor preview">
      <span className="tchar correct">type</span>
      <span
        className="settings-cursor-preview__caret"
        style={{
          width,
          height,
          background: color,
          alignSelf: underline ? "flex-end" : "center",
          marginBottom: underline ? 4 : 0,
          opacity: block ? 0.55 : 1,
          animation: blink ? `caretBlink ${duration} steps(1) infinite` : undefined,
        }}
      />
      <span className="tchar current">h</span>
      <span className="tchar">ere</span>
    </div>
  );
}

export default function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const set = useSettingsStore((s) => s.set);
  const patch = useSettingsStore((s) => s.patch);
  const reset = useSettingsStore((s) => s.reset);
  const load = useSettingsStore((s) => s.load);

  const user = useAuthStore((s) => s.user);

  const [section, setSection] = useState<SectionId>("themes");
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Re-read on mount: another tab or the server may have newer values.
  useEffect(() => {
    void load();
  }, [load]);

  // Surface "Saved" briefly after a change, then let it fade.
  useEffect(() => {
    if (savedAt === null) return;
    const t = window.setTimeout(() => setSavedAt(null), 1600);
    return () => window.clearTimeout(t);
  }, [savedAt]);

  const markSaved = () => setSavedAt(Date.now());

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const last = SECTIONS.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = index === last ? 0 : index + 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = index === 0 ? last : index - 1;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = last;
    }

    if (next === null) return;
    event.preventDefault();
    setSection(SECTIONS[next].id);
    tabRefs.current[next]?.focus();
  };

  const wordListOptions = useMemo(
    () =>
      WORD_LIST_META.map((w) => ({
        value: w.key,
        label: `${w.label} (${w.size} words)`,
      })),
    [],
  );

  const currentList = WORD_LIST_META.find((w) => w.key === settings.word_list);

  const saveToAccount = async () => {
    setSaving(true);
    // Sends the full current server-owned subset so a change made before this
    // button existed is not left behind on the server.
    await patch({});
    setSaving(false);
    markSaved();
  };

  return (
    <div className="page">
      <div className="container">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              <span className="page-title-icon">
                <Monitor size={22} aria-hidden="true" />
              </span>
              Settings
            </h1>
            <p className="page-subtitle">
              Changes apply immediately. Signed-in preferences sync to your account.
            </p>
          </div>
          <div className="page-actions">
            {savedAt && (
              <span
                className="text-xs"
                style={{ color: "var(--correct)" }}
                role="status"
              >
                Saved
              </span>
            )}
            {user && (
              <Button variant="secondary" loading={saving} onClick={saveToAccount}>
                Sync to account
              </Button>
            )}
            <Button variant="ghost" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} aria-hidden="true" />
              Reset to defaults
            </Button>
          </div>
        </header>

        <div
          className="settings-tabs"
          role="tablist"
          aria-label="Settings sections"
        >
          {SECTIONS.map((s, index) => {
            const active = s.id === section;
            return (
              <button
                key={s.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`settings-tab-${s.id}`}
                aria-selected={active}
                aria-controls="settings-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => setSection(s.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`settings-tab${active ? " is-active" : ""}`}
              >
                {s.icon}
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        <div
          className="settings-panel min-w-0"
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${section}`}
          tabIndex={0}
        >
            {section === "themes" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="card-title">Themes</h2>
                    <span className="text-xs text-[var(--text-subtle)]">
                      20 themes · applies instantly
                    </span>
                  </div>
                  <p className="mb-4 mt-1 text-xs text-[var(--text-muted)]">
                    Every palette defines backgrounds, surfaces, text, correct and
                    incorrect characters, cursor, accent, borders and buttons.
                  </p>
                  <div className="settings-theme-grid">
                    {THEME_OPTIONS.map((theme) => {
                      const active = settings.theme === theme.key;
                      return (
                        <button
                          key={theme.key}
                          type="button"
                          onClick={() => void patch({ theme: theme.key })}
                          aria-pressed={active}
                          title={theme.description}
                          className={`settings-theme-card${active ? " is-active" : ""}`}
                        >
                          <span
                            className="settings-theme-preview"
                            style={{ background: theme.preview.bg }}
                          >
                            <span
                              className="settings-theme-preview__surface"
                              style={{ background: theme.preview.surface }}
                            >
                              <span
                                className="settings-theme-preview__line"
                                style={{ background: theme.preview.text }}
                              />
                              <span
                                className="settings-theme-preview__line settings-theme-preview__line--accent"
                                style={{ background: theme.preview.accent }}
                              />
                              <span className="settings-theme-preview__marks">
                                <i style={{ background: theme.preview.correct }} />
                                <i style={{ background: theme.preview.incorrect }} />
                                <i style={{ background: theme.preview.accent }} />
                              </span>
                            </span>
                          </span>
                          <span className="settings-theme-card__label">
                            {theme.label}
                            {active && (
                              <span aria-hidden="true" className="settings-theme-card__check">
                                ✓
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Card>

                <Card>
                  <h2 className="card-title">Live typing preview</h2>
                  <p className="mb-3 mt-1 text-xs text-[var(--text-muted)]">
                    Correct, incorrect, untyped and current characters use the
                    selected theme exactly as they do in a test.
                  </p>
                  <TypingSample
                    fontFamily={settings.font_family}
                    fontSize={settings.font_size}
                    fontWeight={settings.font_weight}
                    lineHeight={settings.line_height}
                  />
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-subtle)]">
                    <span><i className="settings-colour-dot" style={{ background: "var(--correct)" }} /> correct</span>
                    <span><i className="settings-colour-dot" style={{ background: "var(--incorrect)" }} /> incorrect</span>
                    <span><i className="settings-colour-dot" style={{ background: "var(--accent)" }} /> current</span>
                    <span><i className="settings-colour-dot" style={{ background: "var(--text-muted)" }} /> untyped</span>
                  </div>
                </Card>
              </div>
            )}

            {section === "cursor" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <h2 className="card-title">Cursor</h2>
                  <p className="mb-3 mt-1 text-xs text-[var(--text-muted)]">
                    Applies to the real typing test and race immediately.
                  </p>
                  <CursorPreview
                    style={settings.caret_style}
                    blink={settings.cursor_blink}
                    speed={settings.cursor_blink_speed}
                    color={
                      settings.cursor_color_mode === "custom"
                        ? settings.cursor_color
                        : "var(--cursor)"
                    }
                  />

                  <div className="mt-4">
                    <span className="field-label mb-2 block">Cursor style</span>
                    <div className="settings-cursor-grid">
                      {CARET_OPTIONS.map((option) => {
                        const selected = settings.caret_style === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => void patch({ caret_style: option.value })}
                            aria-pressed={selected}
                            className={`settings-cursor-option${selected ? " is-active" : ""}`}
                          >
                            <span
                              className="settings-cursor-option__mark"
                              style={{
                                width:
                                  option.value === "thin-line"
                                    ? 1
                                    : option.value === "thick-line"
                                      ? 4
                                      : option.value === "line"
                                        ? 2
                                        : 12,
                                height:
                                  option.value === "block"
                                    ? 22
                                    : option.value === "underline"
                                      ? 2
                                      : 22,
                                borderRadius: option.value === "block" ? 2 : 1,
                                background: "var(--cursor)",
                                opacity: option.value === "block" ? 0.55 : 1,
                              }}
                            />
                            <span>{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col divide-y divide-[var(--border)]">
                    <SwitchRow
                      label="Blink cursor"
                      description="Turn blinking off for a steady cursor."
                      checked={settings.cursor_blink}
                      onChange={(v) => void patch({ cursor_blink: v })}
                    />
                    <div className={`py-3${settings.cursor_blink ? "" : " opacity-50"}`}>
                      <span className="field-label mb-2 block">Blink speed</span>
                      <Segmented
                        ariaLabel="Cursor blink speed"
                        value={settings.cursor_blink_speed}
                        onChange={(v) => void patch({ cursor_blink_speed: v })}
                        options={BLINK_OPTIONS}
                      />
                    </div>
                    <SwitchRow
                      label="Smooth cursor"
                      description="Animate the cursor between characters."
                      checked={settings.smooth_caret}
                      onChange={(v) => set({ smooth_caret: v })}
                    />
                  </div>
                </Card>

                <Card>
                  <h2 className="card-title">Cursor colour</h2>
                  <p className="mb-3 mt-1 text-xs text-[var(--text-muted)]">
                    Theme uses each palette's own cursor token. Custom keeps a
                    single colour across all themes.
                  </p>
                  <Segmented
                    ariaLabel="Cursor colour source"
                    value={settings.cursor_color_mode}
                    onChange={(v) => void patch({ cursor_color_mode: v })}
                    options={CURSOR_COLOR_OPTIONS}
                  />
                  {settings.cursor_color_mode === "custom" && (
                    <div className="mt-3 flex items-center gap-3">
                      <input
                        type="color"
                        aria-label="Custom cursor colour"
                        value={settings.cursor_color}
                        onChange={(e) =>
                          void patch({ cursor_color: e.target.value })
                        }
                        className="settings-colour-input"
                      />
                      <code className="text-xs text-[var(--text-muted)]">
                        {settings.cursor_color}
                      </code>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {section === "appearance" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <h2 className="card-title">Typing font</h2>
                  <div className="mt-4 flex flex-col gap-4">
                    <Select
                      label="Font family"
                      value={settings.font_family}
                      onChange={(e) => set({ font_family: e.target.value })}
                      options={TYPING_FONTS.map((f) => ({
                        value: f.label,
                        label: f.label,
                      }))}
                    />

                    <div>
                      <span className="field-label mb-2 block">Font size</span>
                      <Segmented
                        ariaLabel="Font size"
                        value={settings.font_size}
                        onChange={(v) => set({ font_size: v })}
                        options={FONT_SIZES.map((s) => ({
                          value: s,
                          label: `${s}`,
                        }))}
                      />
                    </div>

                    <div>
                      <span className="field-label mb-2 block">Font weight</span>
                      <Segmented
                        ariaLabel="Font weight"
                        value={settings.font_weight}
                        onChange={(v) => set({ font_weight: v })}
                        options={FONT_WEIGHTS.map((w) => ({
                          value: w,
                          label: String(w),
                        }))}
                      />
                    </div>

                    <div>
                      <GlassSlider
                        id="line-height"
                        label="Line height"
                        min={1.2}
                        max={2}
                        step={0.1}
                        value={settings.line_height}
                        onChange={(value) => set({ line_height: value })}
                        formatValue={(value) => value.toFixed(1)}
                      />
                    </div>

                    <TypingSample
                      fontFamily={settings.font_family}
                      fontSize={settings.font_size}
                      fontWeight={settings.font_weight}
                      lineHeight={settings.line_height}
                    />
                  </div>
                </Card>

                <Card>
                  <h2 className="card-title">Accessibility</h2>
                  <div className="mt-2">
                    <SwitchRow
                      label="Blind mode"
                      description="Hide the characters; the cursor still tracks your position."
                      checked={settings.blind_mode}
                      onChange={(v) => set({ blind_mode: v })}
                    />
                  </div>
                </Card>
              </div>
            )}

            {section === "test" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <h2 className="card-title">Live statistics</h2>
                  <p className="mb-2 mt-1 text-xs text-[var(--text-muted)]">
                    Choose which values appear above the typing area. Your WPM
                    and accuracy preferences sync to your account when signed in.
                  </p>
                  <div className="flex flex-col divide-y divide-[var(--border)]">
                    <SwitchRow
                      label="Show timer"
                      description="Countdown for time tests, and words typed for word tests."
                      checked={settings.show_timer}
                      onChange={(v) => set({ show_timer: v })}
                    />
                    <SwitchRow
                      label="Show WPM"
                      checked={settings.show_wpm}
                      onChange={(v) => void patch({ show_wpm: v })}
                    />
                    <SwitchRow
                      label="Show Accuracy"
                      checked={settings.show_accuracy}
                      onChange={(v) => void patch({ show_accuracy: v })}
                    />
                  </div>
                </Card>

                <Card>
                  <h2 className="card-title">Test behaviour</h2>
                  <div className="mt-2 flex flex-col divide-y divide-[var(--border)]">
                    <SwitchRow
                      label="Show on-screen keyboard"
                      description="A QWERTY layout below the typing area. Hidden automatically on small screens."
                      checked={settings.show_keyboard}
                      onChange={(v) => set({ show_keyboard: v })}
                    />
                    <SwitchRow
                      label="Stop on error"
                      description="The cursor blocks on a wrong character until you correct it."
                      checked={settings.stop_on_error}
                      onChange={(v) => set({ stop_on_error: v })}
                    />
                    <SwitchRow
                      label="Restart with Enter"
                      description="Tab+Enter and Escape always restart, whatever this is set to."
                      checked={settings.restart_with_enter}
                      onChange={(v) => set({ restart_with_enter: v })}
                    />
                  </div>
                </Card>
              </div>
            )}

            {section === "text" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <h2 className="card-title">Word list</h2>
                  <p className="mb-4 mt-1 text-xs text-[var(--text-muted)]">
                    {currentList?.description ??
                      "Choose which vocabulary your tests are drawn from."}
                  </p>
                  <Select
                    label="Language"
                    value={
                      isWordListKey(settings.word_list)
                        ? settings.word_list
                        : "en_1k"
                    }
                    onChange={(e) =>
                      set({ word_list: e.target.value as WordListKey })
                    }
                    options={wordListOptions}
                    hint="Applies when the test runs offline. Signed-in tests use the server's word list."
                  />
                </Card>

                <Card>
                  <h2 className="card-title">Text modifiers</h2>
                  <p className="mb-2 mt-1 text-xs text-[var(--text-muted)]">
                    These are the defaults for new tests. You can also toggle
                    them from the test page before you start.
                  </p>
                  <div className="flex flex-col divide-y divide-[var(--border)]">
                    <SwitchRow
                      label="Punctuation"
                      checked={settings.punctuation}
                      onChange={(v) => set({ punctuation: v })}
                    />
                    <SwitchRow
                      label="Numbers"
                      checked={settings.numbers}
                      onChange={(v) => set({ numbers: v })}
                    />
                  </div>
                </Card>
              </div>
            )}

            {section === "sound" && (
              <Card>
                <h2 className="card-title">Sound</h2>
                <div className="mt-2 flex flex-col divide-y divide-[var(--border)]">
                  <SwitchRow
                    label="Keypress sound"
                    description="Play a click as you type."
                    checked={settings.sound_enabled}
                    onChange={(v) => set({ sound_enabled: v })}
                  />
                  <SwitchRow
                    label="Completion sound"
                    description="Play a sound when the test finishes."
                    checked={settings.completion_sound}
                    onChange={(v) => set({ completion_sound: v })}
                    disabled={!settings.sound_enabled}
                  />
                </div>

                {settings.sound_enabled && (
                  <div className="mt-4">
                    <GlassSlider
                      id="volume"
                      label="Volume"
                      min={0}
                      max={100}
                      step={5}
                      value={settings.sound_volume}
                      onChange={(value) => set({ sound_volume: value })}
                      formatValue={(value) => `${value}%`}
                    />
                  </div>
                )}
              </Card>
            )}

            {section === "titles" && <TitleStudio />}

            {section === "account" && (
              <div className="flex flex-col gap-4">
                <Card>
                  <h2 className="card-title">Profile visibility</h2>
                  <p className="mb-4 mt-1 text-xs text-[var(--text-muted)]">
                    {settings.profile_visibility === "public"
                      ? "Your stats are visible to other players on the leaderboard."
                      : "Your stats are hidden from other players. You still appear on leaderboards."}
                  </p>
                  <Segmented
                    ariaLabel="Profile visibility"
                    value={settings.profile_visibility}
                    onChange={(v) => set({ profile_visibility: v })}
                    options={[
                      { value: "public" as const, label: "Public" },
                      { value: "private" as const, label: "Private" },
                    ]}
                  />
                </Card>

                <Card>
                  <h2 className="card-title">Where settings are stored</h2>
                  <p className="text-sm text-[var(--text-muted)]">
                    {getAccessToken() ? (
                      <>
                        You are signed in. Appearance and test preferences are
                        saved in this browser and can be synced to your account
                        with <strong>Sync to account</strong>.
                      </>
                    ) : (
                      <>
                        Settings are saved in this browser only.{" "}
                        <strong>Sync to account</strong> becomes available once
                        you sign in.
                      </>
                    )}
                  </p>
                  <p className="mt-3 text-xs text-[var(--text-subtle)]">
                    On-screen keyboard, blind mode and word list are stored
                    locally only — the server settings API has no field for them
                    yet.
                  </p>
                </Card>
              </div>
            )}
        </div>
      </div>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset all settings?"
        description="Every preference returns to its default. This cannot be undone."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                reset();
                setConfirmReset(false);
                markSaved();
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset everything
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-1.5 text-sm text-[var(--text-muted)]">
          <li>· Theme, font and caret preferences</li>
          <li>· Live statistics and test behaviour</li>
          <li>· Sound and profile visibility</li>
        </ul>
      </Modal>
    </div>
  );
}
