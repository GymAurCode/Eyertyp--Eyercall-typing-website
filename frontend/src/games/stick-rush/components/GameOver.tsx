import type { GameState } from "../types";

interface GameOverProps {
  state: GameState;
  onPlayAgain: () => void;
  onBackToGames: () => void;
}

export function GameOver({ state, onPlayAgain, onBackToGames }: GameOverProps) {
  const isNewBest = state.score > 0 && state.score >= state.personalBest;

  return (
    <div className="sr-overlay">
      <div className="sr-overlay-card sr-gameover-card">
        <h2 className="sr-overlay-title sr-gameover-title">GAME OVER</h2>

        <div className="sr-gameover-stats">
          <div className="sr-gameover-stat">
            <span className="sr-gameover-stat-value">{state.score.toLocaleString()}</span>
            <span className="sr-gameover-stat-label">SCORE</span>
          </div>
          <div className="sr-gameover-stat">
            <span className="sr-gameover-stat-value">{state.enemiesDefeated}</span>
            <span className="sr-gameover-stat-label">DEFEATED</span>
          </div>
          <div className="sr-gameover-stat">
            <span className="sr-gameover-stat-value">
              {state.typedCorrect + state.typedErrors > 0
                ? Math.round((state.typedCorrect / (state.typedCorrect + state.typedErrors)) * 100)
                : 100}%
            </span>
            <span className="sr-gameover-stat-label">ACCURACY</span>
          </div>
          <div className="sr-gameover-stat">
            <span className="sr-gameover-stat-value">
              {Math.round(state.typedCorrect / 5 / Math.max(state.elapsedMs / 60000, 0.01))}
            </span>
            <span className="sr-gameover-stat-label">BEST WPM</span>
          </div>
        </div>

        {isNewBest && (
          <div className="sr-new-best">NEW PERSONAL BEST!</div>
        )}

        {state.personalBest > 0 && (
          <div className="sr-personal-best">
            <span className="sr-personal-best-label">PERSONAL BEST</span>
            <span className="sr-personal-best-value">{state.personalBest.toLocaleString()}</span>
          </div>
        )}

        <div className="sr-overlay-actions">
          <button onClick={onPlayAgain} className="sr-btn sr-btn-primary">
            PLAY AGAIN
          </button>
          <button onClick={onBackToGames} className="sr-btn sr-btn-secondary">
            BACK TO GAMES
          </button>
        </div>
      </div>
    </div>
  );
}
