import type { GameState } from "../types";

interface GameOverProps {
  state: GameState;
  onPlayAgain: () => void;
  onBackToGames: () => void;
}

/**
 * Defeat.
 *
 * Score first, then the run's stats, then the speed the run finished on — so
 * the number that answers "how did I do" is the largest thing on the card.
 */
export function GameOver({ state, onPlayAgain, onBackToGames }: GameOverProps) {
  return (
    <div className="dc-overlay">
      <div className="dc-dialog dc-dialog--wide">
        <span className="dc-choice-kicker dc-choice-kicker--crit">Mission failed</span>
        <h2 className="dc-dialog-title">
          {state.score.toLocaleString()}
          <span className="dc-dialog-title-unit">points</span>
        </h2>

        <dl className="dc-dialog-stats dc-dialog-stats--six">
          <Stat label="Encounters" value={String(state.encounter)} />
          <Stat label="Hostiles" value={String(state.enemiesDefeated)} />
          <Stat label="Target" value={`${state.targetWpm} wpm`} />
          <Stat label="WPM" value={String(state.wpm)} />
          <Stat label="Accuracy" value={`${state.accuracy}%`} />
          <Stat label="Best chain" value={`×${state.bestCombo}`} />
        </dl>

        <div className="dc-dialog-actions">
          <button type="button" className="dc-btn dc-btn-primary" onClick={onPlayAgain}>
            New mission
          </button>
          <button type="button" className="dc-btn dc-btn-ghost" onClick={onBackToGames}>
            Back to games
          </button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="dc-hud-label">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}