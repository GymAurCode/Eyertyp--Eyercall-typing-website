interface LeaveDialogProps {
  onSaveExit: () => void;
  onContinuePlaying: () => void;
  onDiscard: () => void;
}

/**
 * Leaving mid-fight.
 *
 * Offered only once something has been killed, because a confirmation dialog
 * about a run that has not started is just a speed bump.
 */
export function LeaveDialog({ onSaveExit, onContinuePlaying, onDiscard }: LeaveDialogProps) {
  return (
    <div className="dc-overlay">
      <div className="dc-dialog">
        <h2 className="dc-dialog-title">Leave the encounter?</h2>
        <p className="dc-dialog-lede">
          Saving keeps this run — including your target speed and every paragraph
          you have finished.
        </p>
        <div className="dc-dialog-actions dc-dialog-actions--col">
          <button type="button" className="dc-btn dc-btn-primary dc-btn-full" onClick={onSaveExit}>
            Save &amp; leave
          </button>
          <button type="button" className="dc-btn dc-btn-ghost dc-btn-full" onClick={onContinuePlaying}>
            Keep playing
          </button>
          <button type="button" className="dc-btn dc-btn-danger dc-btn-full" onClick={onDiscard}>
            Discard run
          </button>
        </div>
      </div>
    </div>
  );
}