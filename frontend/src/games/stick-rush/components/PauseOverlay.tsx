interface PauseOverlayProps {
  onResume: () => void;
  onSaveExit: () => void;
}

export function PauseOverlay({ onResume, onSaveExit }: PauseOverlayProps) {
  return (
    <div className="sr-overlay">
      <div className="sr-overlay-card">
        <h2 className="sr-overlay-title">GAME PAUSED</h2>
        <div className="sr-overlay-actions">
          <button onClick={onResume} className="sr-btn sr-btn-primary">
            RESUME
          </button>
          <button onClick={onSaveExit} className="sr-btn sr-btn-secondary">
            SAVE & EXIT
          </button>
        </div>
      </div>
    </div>
  );
}
