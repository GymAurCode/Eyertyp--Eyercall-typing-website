interface InstructionScreenProps {
  title: string;
  paragraphs: string[];
  tip?: string;
  fingerKeys?: string[];
  onNext: () => void;
}

export default function InstructionScreen({
  title,
  paragraphs,
  tip,
  fingerKeys,
  onNext,
}: InstructionScreenProps) {
  return (
    <div className="flex flex-col items-center justify-center py-8 px-4" style={{ minHeight: 300 }}>
      {/* Play icon */}
      <div
        className="mb-6 flex items-center justify-center rounded-full"
        style={{
          width: 48,
          height: 48,
          background: "var(--accent-soft)",
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="var(--accent)" stroke="none">
          <polygon points="5,3 19,12 5,21" />
        </svg>
      </div>

      {/* Title */}
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 24,
          color: "var(--ink)",
          textAlign: "center",
          marginBottom: 16,
        }}
      >
        {title}
      </h2>

      {/* Paragraphs */}
      <div className="max-w-lg text-center" style={{ marginBottom: 24 }}>
        {paragraphs.map((p, i) => (
          <p
            key={i}
            style={{
              fontSize: 15,
              lineHeight: 1.7,
              color: "var(--ink-soft)",
              marginBottom: 12,
            }}
          >
            {p}
          </p>
        ))}
      </div>

      {/* Finger Keys */}
      {fingerKeys && fingerKeys.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2 justify-center">
          {fingerKeys.map((key) => (
            <div
              key={key}
              className="tutor-chip"
              style={{
                opacity: 1,
                background: "var(--accent)",
                color: "#fff",
              }}
            >
              {key === " " ? "Space" : key.toUpperCase()}
            </div>
          ))}
        </div>
      )}

      {/* Tip */}
      {tip && (
        <div
          className="mb-6 max-w-md text-center"
          style={{
            padding: "12px 20px",
            borderRadius: 12,
            background: "rgba(133, 133, 133, 0.1)",
            border: "1px solid rgba(133, 133, 133, 0.2)",
          }}
        >
          <span style={{ fontSize: 13, color: "var(--accent)", fontWeight: 600 }}>Tip: </span>
          <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>{tip}</span>
        </div>
      )}

      {/* Next button */}
      <button
        className="tutor-btn primary"
        onClick={onNext}
        style={{ maxWidth: 200 }}
      >
        Continue
      </button>
    </div>
  );
}
