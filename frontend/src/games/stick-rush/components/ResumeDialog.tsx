interface ResumeDialogProps {
  score: number;
  enemiesDefeated: number;
  onResume: () => void;
  onNewGame: () => void;
}

export function ResumeDialog({ score, enemiesDefeated, onResume, onNewGame }: ResumeDialogProps) {
  return (
    <div className="sr-overlay">
      <div className="sr-overlay-card">
        <h2 className="sr-overlay-title">RESUME YOUR RUN?</h2>
        <div className="sr-resume-info">
          <div className="sr-resume-stat">
            <span className="sr-resume-stat-label">Score</span>
            <span className="sr-resume-stat-value">{score.toLocaleString()}</span>
          </div>
          <div className="sr-resume-stat">
            <span className="sr-resume-stat-label">Enemies Defeated</span>
            <span className="sr-resume-stat-value">{enemiesDefeated}</span>
          </div>
        </div>
        <div className="sr-overlay-actions">
          <button onClick={onResume} className="sr-btn sr-btn-primary">
            RESUME
          </button>
          <button onClick={onNewGame} className="sr-btn sr-btn-secondary">
            NEW GAME
          </button>
        </div>
      </div>
    </div>
  );
}
