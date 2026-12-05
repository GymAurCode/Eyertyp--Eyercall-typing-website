import { memo } from "react";
import { FINGER_COLORS } from "../../lib/keyboard";

interface FingerPanelProps {
  expectedKey: string;
  expectedFinger: string;
  expectedHand: "left" | "right";
  isFinished: boolean;
}

interface FingerDot {
  name: string;
  label: string;
  cx: number;
  cy: number;
}

const LEFT_FINGERS: FingerDot[] = [
  { name: "Left Pinky", label: "A", cx: 22, cy: 20 },
  { name: "Left Ring", label: "S", cx: 34, cy: 14 },
  { name: "Left Middle", label: "D", cx: 46, cy: 10 },
  { name: "Left Index", label: "F", cx: 58, cy: 8 },
];

const RIGHT_FINGERS: FingerDot[] = [
  { name: "Right Index", label: "J", cx: 82, cy: 8 },
  { name: "Right Middle", label: "K", cx: 94, cy: 10 },
  { name: "Right Ring", label: "L", cx: 106, cy: 14 },
  { name: "Right Pinky", label: ";", cx: 118, cy: 20 },
];

function HandSVG({ fingers, activeFinger, side }: { fingers: FingerDot[]; activeFinger: string; side: "left" | "right" }) {
  const palmX = side === "left" ? 40 : 100;
  const palmW = 50;
  const palmH = 28;
  const wristY = 62;

  return (
    <svg viewBox="0 0 140 80" width="180" height="103" style={{ display: "block" }}>
      <rect
        x={palmX - palmW / 2}
        y={wristY - palmH}
        width={palmW}
        height={palmH}
        rx={8}
        fill="rgba(255,255,255,0.03)"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth={1.5}
      />
      <rect
        x={palmX - 14}
        y={wristY}
        width={28}
        height={10}
        rx={4}
        fill="rgba(255,255,255,0.03)"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth={1}
      />
      {fingers.map((f) => {
        const color = FINGER_COLORS[f.name] ?? "var(--ink-soft)";
        const isActive = f.name === activeFinger;
        return (
          <g key={f.name}>
            <line
              x1={f.cx}
              y1={wristY - palmH + 4}
              x2={f.cx}
              y2={f.cy + 6}
              stroke={isActive ? color : "rgba(255,255,255,0.08)"}
              strokeWidth={isActive ? 2.5 : 1.5}
              strokeLinecap="round"
              opacity={isActive ? 1 : 0.4}
              style={{ transition: "all 0.15s ease" }}
            />
            <circle
              cx={f.cx}
              cy={f.cy}
              r={isActive ? 9 : 7}
              fill={isActive ? color : "rgba(255,255,255,0.03)"}
              stroke={color}
              strokeWidth={isActive ? 2 : 1.5}
              opacity={isActive ? 1 : 0.5}
              style={{ transition: "all 0.15s ease" }}
            />
            {isActive && (
              <circle
                cx={f.cx}
                cy={f.cy}
                r={9}
                fill="none"
                stroke={color}
                strokeWidth={2}
                className="tutor-dot-pulse"
                style={{
                  animation: "dotPulse 1.1s ease-in-out infinite",
                  transformOrigin: `${f.cx}px ${f.cy}px`,
                }}
              />
            )}
            <text
              x={f.cx}
              y={f.cy + 1}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={isActive ? "#fff" : "var(--ink-soft)"}
              fontSize={9}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              {f.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function FingerPanelInner({ expectedKey, expectedFinger, expectedHand, isFinished }: FingerPanelProps) {
  const displayKey = isFinished ? "" : (expectedKey === " " ? "SPACE" : expectedKey.toUpperCase());
  const fingerName = isFinished ? "" : expectedFinger.replace("Left ", "").replace("Right ", "");
  const hand = isFinished ? "left" : expectedHand;
  const finger = isFinished ? "" : expectedFinger;

  return (
    <div className="test-card">
      <div className="test-card-title">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="5" stroke="var(--accent)" strokeWidth="1.5" fill="none" />
          <circle cx="6" cy="6" r="2" fill="var(--accent)" />
        </svg>
        Finger Guide
      </div>

      {/* Current key display */}
      <div className="test-finger-key-display">
        <div className="test-finger-key-box">
          {displayKey}
        </div>
      </div>

      {/* Instruction */}
      <div className="test-finger-instruction">
        {isFinished ? (
          <span>Test complete</span>
        ) : (
          <>
            Use <strong>{fingerName}</strong> finger
          </>
        )}
      </div>

      {/* Hand diagrams */}
      <div className="test-finger-hands">
        <div className="test-finger-hand">
          <div className="test-finger-hand-label">Left</div>
          <HandSVG
            fingers={LEFT_FINGERS}
            activeFinger={hand === "left" ? finger : ""}
            side="left"
          />
        </div>
        <div className="test-finger-hand">
          <div className="test-finger-hand-label">Right</div>
          <HandSVG
            fingers={RIGHT_FINGERS}
            activeFinger={hand === "right" ? finger : ""}
            side="right"
          />
        </div>
      </div>
    </div>
  );
}

const FingerPanel = memo(FingerPanelInner);
export default FingerPanel;
