interface ResumeDialogProps {
  score: number;
  encounter: number;
  enemiesDefeated: number;
  /** The target speed this run had reached, so resuming keeps it. */
  targetWpm: number;
  onResume: () => void;
  onNewGame: () => void;
}

/** Offered on entry when a run was saved. Resuming keeps the target speed. */
export function ResumeDialog({
  score,
  encounter,
  enemiesDefeated,
  targetWpm,
  onResume,
  onNewGame,
}: ResumeDialogProps) {
  return (
    <div className="dc-overlay">
      <div className="dc-dialog">
        <span className="dc-choice-kicker">Run in progress</span>
        <h2 className="dc-dialog-title">Resume the mission?</h2>
        <dl className="dc-dialog-stats">
          <div>
            <dt className="dc-hud-label">Encounter</dt>
            <dd>{encounter}</dd>
          </div>
          <div>
            <dt className="dc-hud-label">Hostiles down</dt>
            <dd>{enemiesDefeated}</dd>
          </div>
          <div>
            <dt className="dc-hud-label">Target</dt>
            <dd>{targetWpm} wpm</dd>
          </div>
          <div>
            <dt className="dc-hud-label">Score</dt>
            <dd>{score.toLocaleString()}</dd>
          </div>
        </dl>
        <div className="dc-dialog-actions">
          <button type="button" className="dc-btn dc-btn-primary" onClick={onResume}>
            Resume
          </button>
          <button type="button" className="dc-btn dc-btn-ghost" onClick={onNewGame}>
            Start over
          </button>
        </div>
      </div>
    </div>
  );
}