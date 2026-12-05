import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import {
  DEFAULT_SETTINGS,
  sanitizeCallsign,
  saveProfile,
} from "../game/persistence";
import type { Quality, Settings } from "../game/types";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";

interface SettingsScreenProps {
  onBack: () => void;
}

const QUALITIES: { key: Quality; label: string; note: string }[] = [
  { key: "low", label: "LOW", note: "1× pixels · no shadows" },
  { key: "medium", label: "MEDIUM", note: "1.5× pixels · soft shadows" },
  { key: "high", label: "HIGH", note: "2× pixels · full shadows" },
];

export function SettingsScreen({ onBack }: SettingsScreenProps) {
  const settings = useTacticalStore((state) => state.settings);
  const setSettings = useTacticalStore((state) => state.setSettings);
  const profile = useTacticalStore((state) => state.profile);
  const setProfile = useTacticalStore((state) => state.setProfile);
  const [callsign, setCallsign] = useState(profile.callsign);

  const patch = (next: Partial<Settings>) => {
    const merged = { ...settings, ...next };
    setSettings(merged);
    tacticalAudio.setSettings(merged);
  };

  const commitCallsign = () => {
    tacticalAudio.uiClick();
    const clean = sanitizeCallsign(callsign);
    setCallsign(clean);
    if (clean === profile.callsign) return;
    const next = { ...profile, callsign: clean, updatedAt: Date.now() };
    saveProfile(next);
    setProfile(next);
  };

  return (
    <div className="tt-screen tt-screen--page">
      <header className="tt-screen-head">
        <div>
          <button
            type="button"
            className="tt-back"
            onClick={() => {
              tacticalAudio.uiClick();
              onBack();
            }}
          >
            <ArrowLeft size={13} /> COMMAND HUB
          </button>
          <p className="tt-kicker" style={{ marginTop: 10 }}>
            SYSTEM CONFIGURATION // LOCAL PROFILE
          </p>
          <h1 className="tt-screen-title">
            FIELD <em>SETTINGS</em>
          </h1>
        </div>
        <div className="tt-screen-meta">
          {profile.callsign}
          <b>SAVED AUTOMATICALLY</b>
        </div>
      </header>

      <div className="tt-settings">
        <div className="tt-settings-card">
          <div className="tt-setting">
            <div>
              <h3>Graphics Quality</h3>
              <p>Render resolution, antialiasing and shadow detail.</p>
            </div>
            <div className="tt-seg" role="group" aria-label="Graphics quality">
              {QUALITIES.map((quality) => (
                <button
                  key={quality.key}
                  type="button"
                  className={settings.quality === quality.key ? "is-on" : ""}
                  onClick={() => {
                    tacticalAudio.uiClick();
                    patch({ quality: quality.key });
                  }}
                  title={quality.note}
                >
                  {quality.label}
                </button>
              ))}
            </div>
          </div>

          <div className="tt-setting">
            <div>
              <h3>Master Volume</h3>
              <p>Everything the audio graph produces.</p>
            </div>
            <div className="tt-range-wrap">
              <input
                className="tt-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.master * 100)}
                onChange={(event) =>
                  patch({ master: Number(event.target.value) / 100 })
                }
                aria-label="Master volume"
              />
              <span className="tt-range-value">
                {Math.round(settings.master * 100)}%
              </span>
            </div>
          </div>

          <div className="tt-setting">
            <div>
              <h3>Music</h3>
              <p>Adaptive score. Intensity rises with the threat level.</p>
            </div>
            <div className="tt-range-wrap">
              <input
                className="tt-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.music * 100)}
                onChange={(event) =>
                  patch({ music: Number(event.target.value) / 100 })
                }
                aria-label="Music volume"
              />
              <span className="tt-range-value">
                {Math.round(settings.music * 100)}%
              </span>
            </div>
          </div>

          <div className="tt-setting">
            <div>
              <h3>Effects</h3>
              <p>Gunfire, impacts, footsteps, typing and interface feedback.</p>
            </div>
            <div className="tt-range-wrap">
              <input
                className="tt-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.sfx * 100)}
                onChange={(event) =>
                  patch({ sfx: Number(event.target.value) / 100 })
                }
                aria-label="Effects volume"
              />
              <span className="tt-range-value">
                {Math.round(settings.sfx * 100)}%
              </span>
            </div>
          </div>

          <div className="tt-setting">
            <div>
              <h3>Screen Shake</h3>
              <p>Camera kick on fire, impacts and explosions.</p>
            </div>
            <Toggle
              on={settings.screenShake}
              label="Screen shake"
              onChange={(value) => patch({ screenShake: value })}
            />
          </div>

          <div className="tt-setting">
            <div>
              <h3>Show FPS</h3>
              <p>Prints the live frame rate in the score panel.</p>
            </div>
            <Toggle
              on={settings.showFps}
              label="Show FPS"
              onChange={(value) => patch({ showFps: value })}
            />
          </div>

          <div className="tt-setting">
            <div>
              <h3>High Contrast</h3>
              <p>Brighter borders and text for low-light displays.</p>
            </div>
            <Toggle
              on={settings.highContrast}
              label="High contrast"
              onChange={(value) => patch({ highContrast: value })}
            />
          </div>

          <div className="tt-setting">
            <div>
              <h3>Callsign</h3>
              <p>Displayed in the HUD and on every record.</p>
            </div>
            <div className="tt-callsign-row">
              <input
                className="tt-input"
                value={callsign}
                maxLength={14}
                onChange={(event) => setCallsign(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitCallsign();
                }}
                aria-label="Callsign"
              />
              <button
                type="button"
                className="tt-btn"
                style={{ minHeight: 32, padding: "4px 12px", fontSize: 13 }}
                onClick={commitCallsign}
              >
                <Check size={12} /> SET
              </button>
            </div>
          </div>
        </div>

        <div className="tt-settings-side">
          <div className="tt-settings-note">
            <b>Audio starts on your first click</b>
            <p>
              Browsers keep audio locked until a real gesture. Clicking or
              pressing any key arms the synthesised score, ambience and effects.
              All audio is generated in-browser—there are no sample files.
            </p>
          </div>
          <div className="tt-settings-note">
            <b>Keyboard required</b>
            <p>
              Type letters to fire. Space rolls. Escape pauses. Arrow keys strafe
              behind cover. The game never needs Enter.
            </p>
          </div>
          <button
            type="button"
            className="tt-btn tt-btn--ghost"
            onClick={() => {
              tacticalAudio.uiClick();
              patch({ ...DEFAULT_SETTINGS });
            }}
          >
            RESTORE DEFAULTS
          </button>
          <button
            type="button"
            className="tt-btn tt-btn--primary"
            onClick={() => {
              tacticalAudio.uiClick();
              onBack();
            }}
          >
            APPLY & RETURN
          </button>
        </div>
      </div>
    </div>
  );
}

function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`tt-toggle ${on ? "is-on" : ""}`}
      onClick={() => {
        tacticalAudio.uiClick();
        onChange(!on);
      }}
    />
  );
}
