import type { GameState } from "../types";

interface HUDProps {
  state: GameState;
  onPause: () => void;
}

export function HUD({ state, onPause }: HUDProps) {
  const minutes = Math.max(state.elapsedMs, 1) / 60000;
  const wpm = Math.round(state.typedCorrect / 5 / minutes);
  const accTotal = state.typedCorrect + state.typedErrors;
  const accuracy = accTotal > 0 ? Math.round((state.typedCorrect / accTotal) * 100) : 100;

  return (
    <div className="sr-hud">
      <div className="sr-hud-group">
        <span className="sr-hud-label">SCORE</span>
        <span className="sr-hud-value">{state.score.toLocaleString()}</span>
      </div>
      <div className="sr-hud-group">
        <span className="sr-hud-label">WPM</span>
        <span className="sr-hud-value">{wpm}</span>
      </div>
      <div className="sr-hud-group">
        <span className="sr-hud-label">ACC</span>
        <span className="sr-hud-value">{accuracy}%</span>
      </div>
      {state.combo > 1 && (
        <div className="sr-hud-group sr-hud-combo">
          <span className="sr-hud-value">x{state.combo}</span>
        </div>
      )}
      <div className="sr-hud-group sr-hud-health">
        {Array.from({ length: state.maxHealth }).map((_, i) => (
          <span key={i} className={`sr-heart ${i < state.health ? "" : "sr-heart-lost"}`}>
            {i < state.health ? "\u2764" : "\u2661"}
          </span>
        ))}
      </div>
      <button onClick={onPause} className="sr-hud-pause" title="Pause">
        \u23F8
      </button>
    </div>
  );
}
