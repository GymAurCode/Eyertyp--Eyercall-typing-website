import type { TypingMetrics } from "../types";

interface CertificationScreenProps {
  metrics: TypingMetrics | null;
  userName: string;
  onRetake: () => void;
  onViewTests?: () => void;
  onContinue: () => void;
}

export default function CertificationScreen({
  metrics,
  userName,
  onRetake,
  onViewTests: _onViewTests,
  onContinue,
}: CertificationScreenProps) {
  const date = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const score = metrics ? Math.round(metrics.wpm * (metrics.accuracy / 100)) : 0;

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4">
      {/* Certificate Card */}
      <div
        style={{
          maxWidth: 500,
          width: "100%",
          padding: "40px 32px",
          borderRadius: 20,
          background: "linear-gradient(135deg, rgba(33, 33, 33, 0.9), rgba(42, 42, 42, 0.9))",
          border: "2px solid rgba(133, 133, 133, 0.3)",
          textAlign: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Decorative top bar */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 4,
            background: "var(--gradient)",
          }}
        />

        {/* Trophy Icon */}
        <div
          className="mx-auto mb-4 flex items-center justify-center rounded-full"
          style={{
            width: 72,
            height: 72,
            background: "rgba(133, 133, 133, 0.15)",
          }}
        >
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2">
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        </div>

        {/* Title */}
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: 28,
            color: "var(--ink)",
            marginBottom: 8,
          }}
        >
          Typing Certification
        </h1>

        <p style={{ fontSize: 14, color: "var(--ink-soft)", marginBottom: 24 }}>
          You have completed the Typing Learning Program
        </p>

        {/* Student Info */}
        <div
          style={{
            padding: "16px 20px",
            borderRadius: 12,
            background: "rgba(133, 133, 133, 0.1)",
            border: "1px solid rgba(133, 133, 133, 0.2)",
            marginBottom: 24,
          }}
        >
          <div style={{ fontSize: 12, color: "var(--sub)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
            Student
          </div>
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, color: "var(--ink)" }}>
            {userName}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <CertStat label="Typing Speed" value={`${Math.round(metrics?.wpm || 0)} WPM`} />
          <CertStat label="Accuracy" value={`${Math.round(metrics?.accuracy || 0)}%`} />
          <CertStat label="Score" value={`${score}`} />
          <CertStat label="Status" value="Certified" color="var(--correct)" />
        </div>

        {/* Date */}
        <div style={{ fontSize: 13, color: "var(--sub)", marginBottom: 24 }}>
          Date: {date}
        </div>

        {/* Buttons */}
        <div className="flex flex-col gap-2">
          <button className="tutor-btn primary" onClick={onContinue}>
            Continue to Typing Tests
          </button>
          <button className="tutor-btn secondary" onClick={onRetake}>
            Retake Final Test
          </button>
        </div>
      </div>
    </div>
  );
}

function CertStat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div
      style={{
        padding: "10px 8px",
        borderRadius: 8,
        background: "rgba(33, 33, 33, 0.5)",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      <div
        style={{
          fontFamily: "var(--font-mono)",
          fontWeight: 700,
          fontSize: 18,
          color: color || "var(--ink)",
        }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: 0.8,
          color: "var(--ink-soft)",
        }}
      >
        {label}
      </div>
    </div>
  );
}
