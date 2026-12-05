interface LeaveDialogProps {
  onSaveExit: () => void;
  onContinuePlaying: () => void;
  onDiscard: () => void;
}

export function LeaveDialog({ onSaveExit, onContinuePlaying, onDiscard }: LeaveDialogProps) {
  return (
    <div className="sr-overlay">
      <div className="sr-overlay-card">
        <h2 className="sr-overlay-title">LEAVE GAME?</h2>
        <p className="sr-overlay-subtitle">Your current progress will be saved.</p>
        <div className="sr-overlay-actions sr-overlay-actions-col">
          <button onClick={onSaveExit} className="sr-btn sr-btn-primary">
            SAVE & EXIT
          </button>
          <button onClick={onContinuePlaying} className="sr-btn sr-btn-secondary">
            CONTINUE PLAYING
          </button>
          <button onClick={onDiscard} className="sr-btn sr-btn-danger">
            DISCARD RUN
          </button>
        </div>
      </div>
    </div>
  );
}
