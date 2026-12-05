interface PauseOverlayProps {
  onResume: () => void;
  onSaveExit: () => void;
}

export function PauseOverlay({ onResume, onSaveExit }: PauseOverlayProps) {
  return (
    <div className="dc-overlay">
      <div className="dc-dialog">
        <h2 className="dc-dialog-title">Paused</h2>
        <p className="dc-dialog-lede">
          The encounter stops where it is. Hostiles will not fire and the clock
          does not run until you come back.
        </p>
        <div className="dc-dialog-actions">
          <button type="button" className="dc-btn dc-btn-primary" onClick={onResume}>
            Resume
          </button>
          <button type="button" className="dc-btn dc-btn-ghost" onClick={onSaveExit}>
            Save &amp; leave
          </button>
        </div>
      </div>
    </div>
  );
}