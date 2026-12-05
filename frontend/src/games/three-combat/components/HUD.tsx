import { Pause } from "lucide-react";
import type { GameState } from "../types";

/**
 * The combat HUD.
 *
 * Five things and nothing else: which encounter, the speed being aimed at, how
 * many hostiles are left, how much health, and the pause control. Score is kept
 * because it is the game's headline number, but it is the smallest thing here.
 *
 * It is a strip in normal flow above the 3D stage, not an overlay on top of it,
 * so it cannot ever cover a character or the active target.
 */
interface HUDProps {
  state: GameState;
  /** Hostiles left, from the engine's own roster arithmetic. */
  enemiesRemaining: number;
  onPause: () => void;
}

export function HUD({ state, enemiesRemaining, onPause }: HUDProps) {
  const hpPercent = Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100));
  const hpTone = hpPercent > 55 ? "ok" : hpPercent > 25 ? "warn" : "crit";

  /*
   * Pace against the target.
   *
   * The target and the live speed are different numbers and the player needs
   * both: one is the goal, the other is the reading. Showing only one of them
   * is what made "target speed" feel like a decorative label before.
   */
  const pace = state.liveWpm - state.targetWpm;
  const paceLabel = pace >= 0 ? `+${pace}` : `${pace}`;
  const paceTone = pace >= 0 ? "ok" : pace <= -6 ? "crit" : "warn";

  return (
    <header className="dc-hud">
      <div className="dc-hud-group">
        <Stat label="Encounter" value={String(state.encounter).padStart(2, "0")} />
        <Stat
          label="Target"
          value={`${state.targetWpm}`}
          unit="wpm"
          hint={`live ${state.liveWpm}`}
        />
        <div className="dc-hud-pace" data-tone={paceTone} title="Live speed against target">
          {paceLabel}
        </div>
      </div>

      <div className="dc-hud-hostiles" role="status" aria-live="polite">
        <span className="dc-hud-hostiles-value">{enemiesRemaining}</span>
        <span className="dc-hud-label">
          {enemiesRemaining === 1 ? "hostile" : "hostiles"}
        </span>
        <div className="dc-hud-pips" aria-hidden="true">
          {Array.from({ length: Math.min(state.encounterEnemies, 14) }, (_, i) => (
            <span key={i} className="dc-hud-pip" data-dead={i < state.encounterKills} />
          ))}
        </div>
      </div>

      <div className="dc-hud-group dc-hud-group--end">
        <Stat label="Score" value={state.score.toLocaleString()} />
        <div className="dc-hud-health" data-tone={hpTone}>
          <div className="dc-hud-health-row">
            <span className="dc-hud-label">Health</span>
            <span className="dc-hud-health-value">{Math.round(state.hp)}</span>
          </div>
          <div
            className="dc-hud-health-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={state.maxHp}
            aria-valuenow={Math.round(state.hp)}
            aria-label="Health"
          >
            <span className="dc-hud-health-fill" style={{ width: `${hpPercent}%` }} />
          </div>
        </div>
        <button type="button" className="dc-icon-btn" onClick={onPause} aria-label="Pause">
          <Pause size={16} />
        </button>
      </div>
    </header>
  );
}

function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
}) {
  return (
    <div className="dc-stat">
      <span className="dc-hud-label">{label}</span>
      <span className="dc-stat-value">
        {value}
        {unit && <span className="dc-stat-unit">{unit}</span>}
      </span>
      {hint && <span className="dc-stat-hint">{hint}</span>}
    </div>
  );
}