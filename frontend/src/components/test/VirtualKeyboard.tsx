import { memo, useEffect, useRef, useState } from "react";
import { fingerInfo } from "../../lib/keyboard";

export type KeyFeedback = "next" | "hit" | "error" | null;

export interface VirtualKeyboardProps {
  /** Character the caret is waiting for. */
  expectedKey: string;
  /** The key pressed on the last keystroke (already resolved to a base key). */
  pressedKey: string | null;
  /** Whether that last keystroke was correct. */
  lastResult: "correct" | "wrong" | null;
  /** Tint keys by which finger presses them. */
  showFingerZones: boolean;
}

interface KeySpec {
  label: string;
  /** Base (unshifted) character this key produces. */
  base: string;
  /** Multiplier of the base unit width. */
  width: number;
  modifier?: boolean;
}

/** Standard ANSI 60% layout with a US-style bottom row. */
const UNIT = 1;

const ROWS: KeySpec[][] = [
  [
    { label: "`", base: "`", width: UNIT },
    { label: "1", base: "1", width: UNIT },
    { label: "2", base: "2", width: UNIT },
    { label: "3", base: "3", width: UNIT },
    { label: "4", base: "4", width: UNIT },
    { label: "5", base: "5", width: UNIT },
    { label: "6", base: "6", width: UNIT },
    { label: "7", base: "7", width: UNIT },
    { label: "8", base: "8", width: UNIT },
    { label: "9", base: "9", width: UNIT },
    { label: "0", base: "0", width: UNIT },
    { label: "-", base: "-", width: UNIT },
    { label: "=", base: "=", width: UNIT },
    { label: "Backspace", base: "Backspace", width: 2, modifier: true },
  ],
  [
    { label: "Tab", base: "Tab", width: 1.5, modifier: true },
    { label: "q", base: "q", width: UNIT },
    { label: "w", base: "w", width: UNIT },
    { label: "e", base: "e", width: UNIT },
    { label: "r", base: "r", width: UNIT },
    { label: "t", base: "t", width: UNIT },
    { label: "y", base: "y", width: UNIT },
    { label: "u", base: "u", width: UNIT },
    { label: "i", base: "i", width: UNIT },
    { label: "o", base: "o", width: UNIT },
    { label: "p", base: "p", width: UNIT },
    { label: "[", base: "[", width: UNIT },
    { label: "]", base: "]", width: UNIT },
    { label: "\\", base: "\\", width: 1.5 },
  ],
  [
    { label: "Caps", base: "CapsLock", width: 1.75, modifier: true },
    { label: "a", base: "a", width: UNIT },
    { label: "s", base: "s", width: UNIT },
    { label: "d", base: "d", width: UNIT },
    { label: "f", base: "f", width: UNIT },
    { label: "g", base: "g", width: UNIT },
    { label: "h", base: "h", width: UNIT },
    { label: "j", base: "j", width: UNIT },
    { label: "k", base: "k", width: UNIT },
    { label: "l", base: "l", width: UNIT },
    { label: ";", base: ";", width: UNIT },
    { label: "'", base: "'", width: UNIT },
    { label: "Enter", base: "Enter", width: 2.25, modifier: true },
  ],
  [
    { label: "Shift", base: "Shift", width: 2.25, modifier: true },
    { label: "z", base: "z", width: UNIT },
    { label: "x", base: "x", width: UNIT },
    { label: "c", base: "c", width: UNIT },
    { label: "v", base: "v", width: UNIT },
    { label: "b", base: "b", width: UNIT },
    { label: "n", base: "n", width: UNIT },
    { label: "m", base: "m", width: UNIT },
    { label: ",", base: ",", width: UNIT },
    { label: ".", base: ".", width: UNIT },
    { label: "/", base: "/", width: UNIT },
    { label: "Shift", base: "Shift", width: 2.75, modifier: true },
  ],
  [
    { label: "Ctrl", base: "Control", width: 1.25, modifier: true },
    { label: "Alt", base: "Alt", width: 1.25, modifier: true },
    { label: "", base: " ", width: 6.25 },
    { label: "Alt", base: "Alt", width: 1.25, modifier: true },
    { label: "Fn", base: "Fn", width: 1.25, modifier: true },
    { label: "Ctrl", base: "Control", width: 1.25, modifier: true },
  ],
];

interface KeyProps {
  spec: KeySpec;
  feedback: KeyFeedback;
  showFingerZones: boolean;
}

/**
 * A single key. Feedback is applied via className so the browser compositor
 * handles the transition — no per-key React re-render on keystroke.
 */
const Key = memo(function Key({ spec, feedback, showFingerZones }: KeyProps) {
  const isSpace = spec.base === " ";
  const { finger } = showFingerZones && !spec.modifier
    ? fingerInfo(spec.base)
    : { finger: undefined };

  const classes = [
    "vkbd-key",
    spec.modifier ? "is-mod" : "",
    isSpace ? "is-space" : "",
    feedback === "next" ? "is-next" : "",
    feedback === "hit" ? "is-hit" : "",
    feedback === "error" ? "is-error" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      style={{ flexGrow: spec.width, flexBasis: 0 }}
      data-key={spec.base}
      data-finger={finger}
      aria-hidden="true"
    >
      {spec.label}
    </div>
  );
});

/**
 * 10FastFingers-style on-screen keyboard. Purely informational — it never
 * accepts pointer input, so it can't interfere with the real keyboard.
 */
function VirtualKeyboardInner({
  expectedKey,
  pressedKey,
  lastResult,
  showFingerZones,
}: VirtualKeyboardProps) {
  const expected = expectedKey?.toLowerCase() ?? "";
  const pressed = pressedKey?.toLowerCase() ?? null;

  /** Feedback for one key: transient flash wins over the steady "next" state. */
  const feedbackFor = (base: string): KeyFeedback => {
    if (pressed !== null && base === pressed && lastResult !== null) {
      return lastResult === "correct" ? "hit" : "error";
    }
    if (expected !== "" && base === expected && lastResult === null) {
      return "next";
    }
    return null;
  };

  return (
    <div className="vkbd" aria-label="On-screen keyboard" role="img">
      {ROWS.map((row, ri) => (
        <div className="vkbd-row" key={ri}>
          {row.map((spec, ci) => (
            <Key
              key={`${spec.base}-${ri}-${ci}`}
              spec={spec}
              feedback={feedbackFor(spec.base)}
              showFingerZones={showFingerZones}
            />
          ))}
        </div>
      ))}

      {showFingerZones && (
        <div className="vkbd-legend" aria-hidden="true">
          <span>
            <i className="vkbd-swatch" style={{ background: "var(--accent)" }} />
            index
          </span>
          <span>
            <i className="vkbd-swatch" style={{ background: "var(--warning)" }} />
            middle / ring
          </span>
          <span>
            <i className="vkbd-swatch" style={{ background: "var(--incorrect)" }} />
            pinky
          </span>
        </div>
      )}
    </div>
  );
}

export const VirtualKeyboard = memo(VirtualKeyboardInner);

/** Tracks the last pressed key + whether it was correct, for keyboard flashes. */
export function useKeyFlash() {
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<"correct" | "wrong" | null>(null);
  const hitTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    },
    [],
  );

  const flash = (key: string, correct: boolean) => {
    setPressedKey(key);
    setLastResult(correct ? "correct" : "wrong");

    if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);

    hitTimerRef.current = window.setTimeout(() => setPressedKey(null), 90);
    flashTimerRef.current = window.setTimeout(() => setLastResult(null), 260);
  };

  const clear = () => {
    setPressedKey(null);
    setLastResult(null);
  };

  return { pressedKey, lastResult, flash, clear };
}
