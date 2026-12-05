import { FINGER_COLORS, displayLabel, fingerInfo } from "../lib/keyboard";

export interface FingerGuideProps {
  /** Characters the guide should highlight (usually the next expected key). */
  activeKeys: string[];
  /** Which of the eight keys in the home row this drill is on (0-based). */
  levelPosition?: number;
  guidanceLevel?: "strong" | "moderate" | "optional" | "hidden";
}

const HOME_ROW = [
  { keys: ["q", "w", "e", "r", "t"], hand: "left" },
  { keys: ["y", "u", "i", "o", "p"], hand: "right" },
];

/**
 * Highlights which finger should press the next key. Deliberately minimal:
 * it teaches finger assignment without adding a full hand diagram.
 */
export default function FingerGuide({
  activeKeys,
  levelPosition = 1,
  guidanceLevel = "moderate",
}: FingerGuideProps) {
  if (guidanceLevel === "hidden") return null;

  const wanted = new Set(
    activeKeys.filter(Boolean).map((k) => k.toLowerCase()),
  );

  const intensity =
    guidanceLevel === "strong"
      ? 1
      : guidanceLevel === "moderate"
        ? 0.6
        : 0.3;

  return (
    <div className="card" style={{ padding: "var(--space-4)" }}>
      <div className="mb-3 flex items-center justify-between">
        <span
          className="text-xs uppercase"
          style={{
            color: "var(--text-subtle)",
            letterSpacing: "var(--tracking-wider)",
            fontWeight: "var(--weight-semibold)",
          }}
        >
          Finger guide
        </span>
        <span className="text-xs" style={{ color: "var(--text-subtle)" }}>
          Home row {levelPosition + 1} of 10
        </span>
      </div>

      <div className="flex items-center justify-center gap-10">
        {HOME_ROW.map((row) => (
          <div key={row.hand} className="flex flex-col items-center gap-2">
            <div className="flex gap-1.5">
              {row.keys.map((key) => {
                const { finger } = fingerInfo(key);
                const active = wanted.has(key);
                return (
                  <div
                    key={key}
                    className="flex h-9 w-9 items-center justify-center rounded font-mono text-xs"
                    style={{
                      background: active
                        ? FINGER_COLORS[finger]
                        : "var(--bg-secondary)",
                      border: `1px solid ${
                        active ? FINGER_COLORS[finger] : "var(--border)"
                      }`,
                      color: active
                        ? "var(--accent-contrast)"
                        : "var(--text-subtle)",
                      opacity: active ? 1 : 0.55 + intensity * 0.3,
                      fontWeight: "var(--weight-semibold)",
                    }}
                  >
                    {key}
                  </div>
                );
              })}
            </div>
            <span
              className="text-2xs uppercase"
              style={{
                color: "var(--text-subtle)",
                letterSpacing: "var(--tracking-wide)",
              }}
            >
              {row.hand === "left" ? "Left" : "Right"} hand
            </span>
          </div>
        ))}
      </div>

      {wanted.size > 0 && (
        <p className="mt-3 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          Next up:{" "}
          {Array.from(wanted)
            .map((k) => displayLabel(k))
            .join(", ")}{" "}
          —{" "}
          {fingerInfo(Array.from(wanted)[0]).finger}
        </p>
      )}
    </div>
  );
}
