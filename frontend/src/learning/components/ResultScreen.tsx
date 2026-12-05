import type { TypingMetrics } from "../types";

interface ResultScreenProps {
  metrics: TypingMetrics;
  passed: boolean;
  requirements: { accuracy: number; wpm: number };
  onNext: () => void;
  onRetry: () => void;
  isLastExercise: boolean;
}

export default function ResultScreen({
  metrics,
  passed,
  requirements,
  onNext,
  onRetry,
  isLastExercise,
}: ResultScreenProps) {
  return (
    <div className="flex flex-col items-center justify-center py-8 px-4" style={{ minHeight: 300 }}>
      {/* Icon */}
      <div
        className="mb-4 flex items-center justify-center rounded-full"
        style={{
          width: 64,
          height: 64,
          background: passed ? "rgba(194, 194, 194, 0.15)" : "rgba(162, 162, 162, 0.15)",
        }}
      >
        {passed ? (
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--correct)" strokeWidth="2.5">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
        ) : (
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--incorrect)" strokeWidth="2.5">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        )}
      </div>

      {/* Title */}
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 24,
          color: passed ? "var(--correct)" : "var(--incorrect)",
          textAlign: "center",
          marginBottom: 8,
        }}
      >
        {passed ? "Exercise Complete!" : "Not Quite There Yet"}
      </h2>

      {!passed && (
        <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", marginBottom: 20 }}>
          Keep practicing to reach the required accuracy and speed.
        </p>
      )}

      {/* Stats Grid */}
      <div
        className="grid grid-cols-2 gap-4 mb-6"
        style={{ maxWidth: 360, width: "100%" }}
      >
        <StatBox label="WPM" value={`${Math.round(metrics.wpm)}`} color="var(--accent)" />
        <StatBox label="Accuracy" value={`${Math.round(metrics.accuracy)}%`} color="var(--correct)" />
        <StatBox label="Errors" value={`${metrics.errors}`} color={metrics.errors > 0 ? "var(--incorrect)" : "var(--sub)"} />
        <StatBox label="Score" value={`${metrics.score}`} color="var(--accent)" />
        <StatBox label="Correct" value={`${metrics.correctChars}`} color="var(--correct)" />
        <StatBox label="Time" value={`${Math.round(metrics.time / 1000)}s`} color="var(--sub)" />
      </div>

      {/* Requirements */}
      <div
        className="mb-6 text-center"
        style={{
          padding: "12px 20px",
          borderRadius: 12,
          background: passed ? "rgba(194, 194, 194, 0.1)" : "rgba(162, 162, 162, 0.1)",
          border: `1px solid ${passed ? "rgba(194, 194, 194, 0.3)" : "rgba(162, 162, 162, 0.3)"}`,
          maxWidth: 360,
          width: "100%",
        }}
      >
        <div style={{ fontSize: 12, color: "var(--sub)", marginBottom: 4 }}>Requirements</div>
        <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
          Accuracy: {Math.round(metrics.accuracy)}% / {requirements.accuracy}% &nbsp;
          {Math.round(metrics.accuracy) >= requirements.accuracy ? "✓" : "✗"}
        </div>
        <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
          WPM: {Math.round(metrics.wpm)} / {requirements.wpm} &nbsp;
          {Math.round(metrics.wpm) >= requirements.wpm ? "✓" : "✗"}
        </div>
      </div>

      {/* Buttons */}
      <div className="flex gap-3">
        <button className="tutor-btn secondary" onClick={onRetry} style={{ minWidth: 120 }}>
          Retry
        </button>
        <button className="tutor-btn primary" onClick={onNext} style={{ minWidth: 120 }}>
          {isLastExercise ? "Complete" : "Next"}
        </button>
      </div>
    </div>
  );
}

function StatBox({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div
      className="text-center"
      style={{
        padding: "12px 8px",
        borderRadius: 10,
        background: "rgba(33, 33, 33, 0.7)",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      <div style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 20, color }}>
        {value}
      </div>
      <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1, color: "var(--ink-soft)" }}>
        {label}
      </div>
    </div>
  );
}
