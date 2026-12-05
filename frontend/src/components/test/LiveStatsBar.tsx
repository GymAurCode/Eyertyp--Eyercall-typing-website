import { memo } from "react";
import type { LiveStats } from "../../engine/testState";
import { formatCountdown } from "../../engine/metrics";

export interface LiveStatsBarProps {
  live: LiveStats;
  showWpm: boolean;
  showAccuracy: boolean;
  /** False for word/quote modes, where a countdown makes no sense. */
  showTimer: boolean;
  /** True in words/custom mode: render "3 / 25" instead of a countdown. */
  showWords: boolean;
  durationSeconds: number;
}

interface MetricProps {
  label: string;
  value: string;
  kind?: "timer" | "stat";
  tone?: "accent" | "correct";
}

/** One figure. Memoised so a keystroke only re-renders changed cells. */
const Metric = memo(function Metric({
  label,
  value,
  kind = "stat",
  tone,
}: MetricProps) {
  return (
    <div className="live-stat" data-kind={kind} data-tone={tone}>
      <span className="live-stat-value">{value}</span>
      <span className="live-stat-label">{label}</span>
    </div>
  );
});

/**
 * The live area above the typing surface.
 *
 * Deliberately minimal: a countdown (time mode) or words-typed (words mode),
 * plus WPM and accuracy. Every detail belongs on the results screen, not
 * mid-test — this is what the user glances at while typing.
 */
export default function LiveStatsBar({
  live,
  showWpm,
  showAccuracy,
  showTimer,
  showWords,
  durationSeconds,
}: LiveStatsBarProps) {
  const seconds = Math.ceil(live.elapsedSec);
  const progress =
    showTimer && !live.infinite && durationSeconds > 0
      ? (live.elapsedSec / durationSeconds) * 100
      : showWords && live.totalWords > 0
        ? (live.completedWords / live.totalWords) * 100
        : null;
  const progressValue =
    progress === null ? null : Math.min(100, Math.max(0, progress));
  const hasMetrics = showTimer || showWords || showWpm || showAccuracy;

  return (
    <div className="live-stats-wrap">
      {hasMetrics && (
        <div
          className="live-stats"
          role="group"
          aria-label="Live statistics"
          aria-live="off"
        >
          {showTimer && (
            <Metric
              kind="timer"
              label={live.infinite ? "elapsed" : "time"}
              value={live.infinite ? `${seconds}s` : formatCountdown(live.timeRemaining ?? 0)}
            />
          )}

          {showWords && (
            <Metric
              label="words"
              value={
                live.totalWords > 0
                  ? `${live.completedWords} / ${live.totalWords}`
                  : `${live.completedWords}`
              }
            />
          )}

          {showWpm && (
            <Metric label="wpm" value={String(Math.round(live.wpm))} tone="accent" />
          )}

          {showAccuracy && (
            <Metric
              label="accuracy"
              value={`${Math.round(live.accuracy)}%`}
              tone="correct"
            />
          )}
        </div>
      )}

      {progressValue !== null && (
        <div
          className="live-progress"
          role="progressbar"
          aria-label="Test progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressValue)}
        >
          <span style={{ width: `${progressValue}%` }} />
        </div>
      )}
    </div>
  );
}
