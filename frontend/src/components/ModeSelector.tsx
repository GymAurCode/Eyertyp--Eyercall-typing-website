import { useTestConfig, type TestMode, TIME_PRESETS, WORD_PRESETS, CUSTOM, TIME_MIN, TIME_MAX, WORDS_MIN, WORDS_MAX } from "../stores/testConfigStore";
import { useSettingsStore } from "../stores/settingsStore";
import { Clock, Hash, Quote } from "lucide-react";

const MODE_ICONS: Partial<Record<TestMode, React.ReactNode>> = {
  time: <Clock size={14} />,
  words: <Hash size={14} />,
  quote: <Quote size={14} />,
};

interface ModeSelectorProps {
  disabled?: boolean;
}

export default function ModeSelector({ disabled }: ModeSelectorProps) {
  const config = useTestConfig();
  const settings = useSettingsStore((s) => s.settings);

  const modeBtn = (m: TestMode, label: string) => (
    <button
      key={m}
      disabled={disabled}
      onClick={() => config.setMode(m)}
      className={`pill ${config.mode === m ? "pill-active" : "pill-inactive"}`}
    >
      {MODE_ICONS[m] ?? <Hash size={14} />}
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-6 py-2">
      <div className="flex items-center gap-1">
        {modeBtn("time", "Time")}
        {modeBtn("words", "Words")}
        {modeBtn("quote", "Quote")}
      </div>

      <div className="flex items-center gap-1">
        {config.mode === "time" && (
          <>
            {TIME_PRESETS.map((t) => (
              <button
                key={t}
                disabled={disabled}
                onClick={() => config.setTimePreset(t)}
                className={`pill ${config.timePreset === t ? "pill-active" : "pill-inactive"}`}
              >
                {t}
              </button>
            ))}
            <button
              disabled={disabled}
              onClick={() => config.setTimePreset(CUSTOM)}
              className={`pill ${config.timePreset === CUSTOM ? "pill-active" : "pill-inactive"}`}
            >
              Custom
            </button>
            {config.timePreset === CUSTOM && (
              <div className="flex items-center gap-1.5 ml-1">
                <input
                  type="number"
                  min={TIME_MIN}
                  max={TIME_MAX}
                  step={1}
                  value={config.customTime}
                  onChange={(e) => config.setCustomTime(e.target.value)}
                  placeholder={`${TIME_MIN}-${TIME_MAX}`}
                  disabled={disabled}
                  className="w-20 px-2.5 py-1.5 rounded-pill text-sm text-center outline-none"
                  style={{
                    background: "var(--card-bg)",
                    border: "1px solid var(--card-border)",
                    color: "var(--main)",
                  }}
                />
                <span className="text-xs" style={{ color: "var(--sub)" }}>sec</span>
              </div>
            )}
          </>
        )}

        {config.mode === "words" && (
          <>
            {WORD_PRESETS.map((w) => (
              <button
                key={w}
                disabled={disabled}
                onClick={() => config.setWordPreset(w)}
                className={`pill ${config.wordPreset === w ? "pill-active" : "pill-inactive"}`}
              >
                {w}
              </button>
            ))}
            <button
              disabled={disabled}
              onClick={() => config.setWordPreset(CUSTOM)}
              className={`pill ${config.wordPreset === CUSTOM ? "pill-active" : "pill-inactive"}`}
            >
              Custom
            </button>
            {config.wordPreset === CUSTOM && (
              <div className="flex items-center gap-1.5 ml-1">
                <input
                  type="number"
                  min={WORDS_MIN}
                  max={WORDS_MAX}
                  step={1}
                  value={config.customWords}
                  onChange={(e) => config.setCustomWords(e.target.value)}
                  placeholder={`${WORDS_MIN}-${WORDS_MAX}`}
                  disabled={disabled}
                  className="w-20 px-2.5 py-1.5 rounded-pill text-sm text-center outline-none"
                  style={{
                    background: "var(--card-bg)",
                    border: "1px solid var(--card-border)",
                    color: "var(--main)",
                  }}
                />
                <span className="text-xs" style={{ color: "var(--sub)" }}>words</span>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Toggle
          label="punctuation"
          enabled={config.punctuation}
          disabled={disabled}
          onChange={config.setPunctuation}
        />
        <Toggle label="numbers" enabled={config.numbers} disabled={disabled} onChange={config.setNumbers} />
        <Toggle
          label="stop on error"
          enabled={config.stopOnError}
          disabled={disabled}
          onChange={config.setStopOnError}
        />
      </div>

      {settings.sound_enabled && <span style={{ color: "var(--sub-alt)" }}>🔊</span>}
    </div>
  );
}

interface ToggleProps {
  label: string;
  enabled: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}

export function Toggle({ label, enabled, disabled, onChange }: ToggleProps) {
  return (
    <button
      disabled={disabled}
      onClick={() => onChange(!enabled)}
      className={`pill ${enabled ? "pill-active" : "pill-inactive"}`}
    >
      {label}
    </button>
  );
}
