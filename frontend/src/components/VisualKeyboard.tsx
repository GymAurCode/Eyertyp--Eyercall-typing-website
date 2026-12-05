import { KEYBOARD_ROWS, fingerInfo, type KeyDef } from "../lib/keyboard";

export interface KeyboardState {
  target: Set<string>;
  mastered: Set<string>;
  weak: Set<string>;
  learned: Set<string>;
  wrong: Set<string>;
  activeKey: string | null;
  showFingerKey: string | null;
}

type KeyVisual = "target" | "mastered" | "weak" | "learned" | "incorrect" | "current" | "default";

const ROW_INDENTS = [0, 0.5, 1.25, 1.5];

export default function VisualKeyboard({
  state,
  compact = false,
}: {
  state: KeyboardState;
  compact?: boolean;
}) {
  const keyState = (k: KeyDef): KeyVisual => {
    if (state.wrong.has(k.base)) return "incorrect";
    if (state.activeKey && k.base === state.activeKey && state.target.has(k.base)) return "current";
    if (state.target.has(k.base)) return "target";
    if (state.mastered.has(k.base)) return "mastered";
    if (state.weak.has(k.base)) return "weak";
    if (state.learned.has(k.base)) return "learned";
    return "default";
  };

  const fingerKey = state.showFingerKey;
  const fingerInfoShown = fingerKey ? fingerInfo(fingerKey) : null;

  const colorMap: Record<KeyVisual, string> = {
    target: "var(--accent)",
    current: "var(--caret)",
    mastered: "var(--correct)",
    weak: "var(--incorrect)",
    learned: "var(--sub-alt)",
    incorrect: "var(--incorrect)",
    default: "var(--bg-alt)",
  };

  const textColor: Record<KeyVisual, string> = {
    target: "var(--bg)",
    current: "var(--bg)",
    mastered: "var(--bg)",
    weak: "var(--bg)",
    learned: "var(--sub)",
    incorrect: "var(--bg)",
    default: "var(--sub-alt)",
  };

  const kWidth = compact ? 28 : 40;
  const kHeight = compact ? 26 : 36;
  const gap = 4;

  return (
    <div className="select-none">
      {fingerInfoShown && (
        <div className="mb-2 text-center text-xs" style={{ color: "var(--sub)" }}>
          Use your <span className="font-semibold" style={{ color: "var(--main)" }}>{fingerInfoShown.finger}</span> for{" "}
          <span className="font-semibold" style={{ color: "var(--accent)" }}>{fingerKey}</span>
        </div>
      )}
      <div className="flex flex-col items-center gap-1">
        {KEYBOARD_ROWS.map((row, ri) => (
          <div
            key={ri}
            className="flex"
            style={{ gap, transform: `translateX(${ROW_INDENTS[ri] * (kWidth + gap) * (compact ? 0.5 : 1)}px)` }}
          >
            {row.map((k) => {
              const st = keyState(k);
              const isFinger = fingerInfoShown && fingerInfo(k.base).finger === fingerInfoShown.finger;
              const showShift = k.base !== k.label;
              return (
                <div
                  key={k.base}
                  className="relative flex items-center justify-center rounded-md font-mono transition-colors"
                  style={{
                    width: kWidth * (k.base === "\\" && ri === 1 ? 1.6 : 1),
                    height: kHeight,
                    background: st === "default" ? colorMap[st] : isFinger && st !== "target" ? "color-mix(in srgb, var(--accent) 30%, var(--bg-alt))" : colorMap[st],
                    color: textColor[st],
                    fontSize: compact ? 11 : 14,
                    border: isFinger && st !== "target" ? "1px solid var(--accent)" : st === "target" ? "1px solid var(--caret)" : "1px solid transparent",
                    boxShadow: st === "target" ? "0 0 10px color-mix(in srgb, var(--accent) 60%, transparent)" : "none",
                  }}
                >
                  {showShift ? (
                    <div className="text-[10px] leading-none opacity-70">
                      <div>{k.label}</div>
                      <div className="text-[8px]">{k.base}</div>
                    </div>
                  ) : (
                    k.label
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[10px]" style={{ color: "var(--sub)" }}>
        <Legend color="var(--accent)" label="Current key" />
        <Legend color="var(--correct)" label="Mastered" />
        <Legend color="var(--incorrect)" label="Needs work" />
        <Legend color="var(--sub-alt)" label="Learned" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
