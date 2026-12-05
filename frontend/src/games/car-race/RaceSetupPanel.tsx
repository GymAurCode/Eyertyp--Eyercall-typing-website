/**
 * The race setup panel: the mode selector and the settings that mean
 * something for the chosen mode.
 *
 * ## Why it lives here and not on a lobby page
 *
 * The game opens on the garage, and the garage's third tab is this panel. A
 * practice run has no opponents, so it has no difficulty; a multiplayer race's
 * difficulty is the *server's* business, so it has none either. Showing a
 * setting that does nothing is worse than not showing it.
 */

import { Bot, Plus, Shuffle, Users, Timer } from "lucide-react";
import { Button, Input, Segmented } from "../../components/ui";
import { averageWpm } from "./carRaceStore";
import {
  BOT_COUNT_MAX,
  BOT_COUNT_MIN,
  CAR_DURATIONS,
  CAR_RACE_MODES,
  CAR_TEXT_LENGTHS,
  type BotDifficulty,
  type CarLanguage,
  type CarRaceMode,
  type CarStopOnError,
  STOP_ON_ERROR_OPTIONS,
} from "./types";

export const DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  easy: "Easy · ~25 wpm",
  medium: "Medium · ~45 wpm",
  hard: "Hard · ~70 wpm",
  insane: "Insane · ~100 wpm",
  match: "Match my average",
};

const MODE_ICONS: Record<CarRaceMode, React.ReactNode> = {
  bot: <Bot size={16} aria-hidden="true" />,
  multiplayer: <Users size={16} aria-hidden="true" />,
  practice: <Timer size={16} aria-hidden="true" />,
};

const MODE_DESCRIPTIONS: Record<CarRaceMode, string> = {
  bot: "Race opponents simulated in your browser.",
  multiplayer: "A real room on the race server. Invite a friend or find a match.",
  practice: "A time trial on your own. No opponents, no pressure.",
};

export interface RaceSetupPanelProps {
  mode: CarRaceMode;
  onMode: (mode: CarRaceMode) => void;
  /** The settings the race will be started with. */
  botCount: number;
  onBotCount: (n: number) => void;
  difficulty: BotDifficulty;
  onDifficulty: (d: BotDifficulty) => void;
  wordCount: number;
  onWordCount: (n: number) => void;
  duration: number;
  onDuration: (n: number) => void;
  language: CarLanguage;
  onLanguage: (l: CarLanguage) => void;
  stopOnError: CarStopOnError;
  onStopOnError: (rule: CarStopOnError) => void;
  allowBots: boolean;
  onAllowBots: (v: boolean) => void;
  /** True when the race server is connected. Only multiplayer needs it. */
  online: boolean;
  /** The room code the player typed. */
  joinCode: string;
  onJoinCode: (code: string) => void;
  /** Joins a room by its code. */
  onJoin: () => void;
  /** Finds an open race. */
  onQuickMatch: () => void;
  /** Opens the create-room dialog. */
  onCreateRoom: () => void;
  /**
   * Whether the player has a usable nickname.
   *
   * A room needs a name for its racer, so the room controls stay disabled
   * until there is one.
   */
  canRace: boolean;
}

export default function RaceSetupPanel({
  mode,
  onMode,
  botCount,
  onBotCount,
  difficulty,
  onDifficulty,
  wordCount,
  onWordCount,
  duration,
  onDuration,
  language,
  onLanguage,
  stopOnError,
  onStopOnError,
  allowBots,
  onAllowBots,
  online,
  joinCode,
  onJoinCode,
  onJoin,
  onQuickMatch,
  onCreateRoom,
  canRace,
}: RaceSetupPanelProps) {
  const avgWpm = averageWpm();

  return (
    <div className="crk-race-setup">
      {/* ── The mode selector ────────────────────────────────────── */}
      <div className="crk-setup-modes" role="radiogroup" aria-label="Race mode">
        {CAR_RACE_MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mode === m.value}
            className="crk-setup-mode"
            data-selected={mode === m.value ? "true" : undefined}
            onClick={() => onMode(m.value)}
          >
            <span className="crk-setup-mode-icon">{MODE_ICONS[m.value]}</span>
            <span className="crk-setup-mode-label">{m.label}</span>
            <span className="crk-setup-mode-desc">{MODE_DESCRIPTIONS[m.value]}</span>
          </button>
        ))}
      </div>

      {/* ── The settings for the chosen mode ──────────────────────── */}
      <div className="crk-setup-panel">
        {mode === "bot" && (
          <>
            <div className="crk-setup-field">
              <span className="crk-setup-label">Opponents</span>
              <div className="crk-stepper">
                <button
                  type="button"
                  className="crk-stepper-btn"
                  onClick={() => onBotCount(Math.max(BOT_COUNT_MIN, botCount - 1))}
                  disabled={botCount <= BOT_COUNT_MIN}
                  aria-label="Fewer opponents"
                >
                  −
                </button>
                <span className="crk-stepper-value" aria-live="polite">
                  {botCount}
                </span>
                <button
                  type="button"
                  className="crk-stepper-btn"
                  onClick={() => onBotCount(Math.min(BOT_COUNT_MAX, botCount + 1))}
                  disabled={botCount >= BOT_COUNT_MAX}
                  aria-label="More opponents"
                >
                  +
                </button>
                <span className="crk-stepper-unit">
                  opponent{botCount === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            <div className="crk-setup-field">
              <span className="crk-setup-label">Difficulty</span>
              <select
                className="select"
                value={difficulty}
                onChange={(e) => onDifficulty(e.target.value as BotDifficulty)}
                aria-label="Opponent difficulty"
              >
                {(Object.keys(DIFFICULTY_LABELS) as BotDifficulty[]).map((d) => (
                  <option key={d} value={d}>
                    {DIFFICULTY_LABELS[d]}
                    {d === "match" && avgWpm > 0 ? ` (${Math.round(avgWpm)})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {mode === "multiplayer" && (
          <div className="crk-setup-field crk-setup-field-wide">
            <span className="crk-setup-label">Room</span>
            <div className="crk-setup-room">
              <Button size="sm" variant="secondary" onClick={onCreateRoom} disabled={!canRace}>
                <Plus size={14} />
                Create a room
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={onQuickMatch}
                disabled={!canRace || !online}
                title={online ? undefined : "Needs the race server"}
              >
                <Shuffle size={14} />
                Find a match
              </Button>
              <div className="crk-setup-join">
                <Input
                  value={joinCode}
                  onChange={(e) => onJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="ABC123"
                  maxLength={6}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label="Room code"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onJoin}
                  disabled={!canRace || joinCode.length < 6}
                >
                  Join
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="crk-setup-field">
          <span className="crk-setup-label">Text length</span>
          <Segmented
            ariaLabel="Text length"
            value={wordCount}
            onChange={onWordCount}
            options={CAR_TEXT_LENGTHS.map((n) => ({ value: n, label: `${n} words` }))}
          />
        </div>

        <div className="crk-setup-field">
          <span className="crk-setup-label">Race duration</span>
          <Segmented
            ariaLabel="Race duration"
            value={duration}
            onChange={onDuration}
            options={CAR_DURATIONS.map((n) => ({ value: n, label: `${n}s` }))}
          />
        </div>

        <div className="crk-setup-field">
          <span className="crk-setup-label">Language</span>
          <Segmented
            ariaLabel="Language"
            value={language}
            onChange={onLanguage}
            options={[
              { value: "en", label: "English" },
              { value: "ur", label: "اردو" },
            ]}
          />
        </div>

        <div className="crk-setup-field">
          <span className="crk-setup-label">Stop on error</span>
          <select
            className="select"
            value={stopOnError}
            onChange={(e) => onStopOnError(e.target.value as CarStopOnError)}
            aria-label="Stop on error rule"
          >
            {STOP_ON_ERROR_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} title={opt.hint}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {mode === "multiplayer" && (
          <label className="crk-setup-check">
            <input
              type="checkbox"
              checked={allowBots}
              onChange={(e) => onAllowBots(e.target.checked)}
            />
            Fill empty seats with bots
          </label>
        )}
      </div>

      {!canRace && (
        <p className="crk-setup-warn" role="status">
          Enter a nickname to race.
        </p>
      )}
      {mode === "multiplayer" && !online && (
        <p className="crk-setup-warn" role="status">
          Multiplayer needs the race server. Start it with{" "}
          <code>npm start</code> in <code>/server</code>. VS Bot and Practice run
          here in the browser.
        </p>
      )}
    </div>
  );
}
