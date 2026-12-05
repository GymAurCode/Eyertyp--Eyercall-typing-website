import { useMemo } from "react";

interface ProgressPanelProps {
  progress: number;
  totalSteps: number;
  currentStep: number;
  wpm: number;
  accuracy: number;
  errors: number;
  timeElapsed: number;
  isActive: boolean;
  isCompleted: boolean;
  onNext: () => void;
  onCancel: () => void;
  onRetry: () => void;
  title: string;
  subtitle: string;
  charactersTyped?: number;
  totalCharacters?: number;
  remainingSeconds?: number;
}

export default function ProgressPanel({
  progress: _progress,
  totalSteps,
  currentStep,
  wpm,
  accuracy,
  errors,
  timeElapsed,
  isActive,
  isCompleted,
  onNext,
  onCancel,
  onRetry,
  title: _title,
  subtitle: _subtitle,
  charactersTyped = 0,
  totalCharacters = 0,
  remainingSeconds,
}: ProgressPanelProps) {
  const percent = totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0;

  const progressBars = useMemo(() => {
    const total = 8;
    const filled = Math.floor((percent / 100) * total);
    return Array.from({ length: total }, (_, i) => (i < filled ? "filled" : "empty"));
  }, [percent]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const totalTyped = charactersTyped + errors;
  const successRate = totalTyped > 0 ? Math.round(accuracy) : 100;

  return (
    <div className="practice-sidebar">
      {/* Header */}
      <div className="practice-sb-header">
        <div className="practice-sb-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 20v-6M6 20V10M18 20V4" />
          </svg>
          Your Progress
        </div>
        <button className="practice-sb-close" onClick={onCancel}>×</button>
      </div>

      <div className="practice-sb-divider" />

      {/* Progress Bars */}
      <div className="practice-progress-bars">
        {progressBars.map((state, i) => (
          <div
            key={i}
            className={`practice-progress-bar ${state}`}
            style={{ height: `${15 + i * 10}%` }}
          />
        ))}
      </div>

      <div className="practice-sb-divider" />

      {/* Timer */}
      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">Time Left</div>
        <div className="practice-sb-stat-value timer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: 20, height: 20 }}>
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          {remainingSeconds !== undefined ? formatTime(remainingSeconds) : formatTime(Math.floor(timeElapsed / 1000))}
        </div>
      </div>

      <div className="practice-sb-divider" />

      {/* Stats */}
      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">WPM</div>
        <div className="practice-sb-stat-value">{Math.round(wpm)}</div>
      </div>

      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">Accuracy</div>
        <div className="practice-sb-stat-value">{Math.round(accuracy)}%</div>
      </div>

      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">Errors</div>
        <div className="practice-sb-stat-value">{errors}</div>
      </div>

      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">Characters Typed</div>
        <div className="practice-sb-stat-value">
          {charactersTyped} / {totalCharacters || charactersTyped}
        </div>
      </div>

      <div className="practice-sb-stat">
        <div className="practice-sb-stat-label">Success Rate</div>
        <div className="practice-sb-stat-value">{successRate}%</div>
      </div>

      <div className="practice-sb-buttons">
        {isCompleted ? (
          <>
            <button className="practice-btn-next" onClick={onNext}>
              Next
            </button>
            <button className="practice-btn-cancel" onClick={onRetry}>
              Retry
            </button>
          </>
        ) : isActive ? (
          <button className="practice-btn-cancel" onClick={onCancel}>
            Cancel
          </button>
        ) : (
          <>
            <button className="practice-btn-next" onClick={onNext}>
              Start
            </button>
            <button className="practice-btn-cancel" onClick={onCancel}>
              Back
            </button>
          </>
        )}
      </div>
    </div>
  );
}
