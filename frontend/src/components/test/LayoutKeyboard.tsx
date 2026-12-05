/**
 * Layout-aware on-screen keyboard.
 *
 * Replaces the previous English-only keyboard. It is driven entirely by the
 * active `KeyboardLayout`, so adding a layout changes the drawing with no change
 * here.
 *
 * What it shows:
 * - the real character printed on each key for the active layout
 * - a small English key label in the corner, so a QWERTY user can relate them
 * - the NEXT key highlighted in the accent colour, plus the correct Shift key
 *   when the character needs one, with a "Shift + ب" badge
 * - a live shift layer: holding Shift flips every key face immediately, and a
 *   toggle does the same for touch users
 * - optional finger-zone colouring with a legend
 * - flash feedback: the key you pressed turns green or red, and on a mistake the
 *   key you *should* have pressed also lights up
 *
 * Performance: memoised per row, and the expected-key highlight only re-renders
 * the two or three rows that contain it.
 */

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import type { KeyboardLayout, LayoutKey, ResolvedKey } from "../../layouts";
import { FINGER_ORDER, shiftForHand } from "../../layouts";
import { isUrduChar } from "../../lib/urduText";
import type { PhoneticKey } from "../../lib/urduPhonetic";

export type KeyState = "next" | "hit" | "error" | "should" | null;

export interface LayoutKeyboardProps {
  layout: KeyboardLayout;
  /** The character the caret is waiting for, or null before the test starts. */
  expectedChar: string | null;
  /** The key pressed on the last keystroke, for the flash. */
  pressedCode: string | null;
  /**
   * Phonetic key for the next expected character, when it comes from a
   * multi-key combination the layout cannot resolve directly.
   */
  nextKey?: PhoneticKey | null;
  /** Whether the last keystroke was correct. */
  lastResult: "correct" | "wrong" | null;
  /**
   * The key the user *should* have pressed. Shown alongside a wrong key so the
   * mistake is actionable rather than just red.
   */
  expectedCode: string | null;
  /** Whether Shift is currently held, for the live shift layer. */
  shiftHeld: boolean;
  /** Force the shift layer on (touch screens, lessons). */
  showShiftLayer: boolean;
  /** Tint keys by finger zone. */
  showFingerZones: boolean;
  /** Render smaller, for the Learn page's compact layout. */
  compact?: boolean;
  /** Called when the user asks for the full layout chart. */
  onOpenGuide?: () => void;
}

/** English label for a physical key, shown in the corner of each key face. */
const ENGLISH_LABEL: Record<string, string> = {
  Space: "space",
  Backquote: "`",
  Digit1: "1", Digit2: "2", Digit3: "3", Digit4: "4", Digit5: "5",
  Digit6: "6", Digit7: "7", Digit8: "8", Digit9: "9", Digit0: "0",
  Minus: "-", Equal: "=",
  KeyA: "a", KeyB: "b", KeyC: "c", KeyD: "d", KeyE: "e", KeyF: "f",
  KeyG: "g", KeyH: "h", KeyI: "i", KeyJ: "j", KeyK: "k", KeyL: "l",
  KeyM: "m", KeyN: "n", KeyO: "o", KeyP: "p", KeyQ: "q", KeyR: "r",
  KeyS: "s", KeyT: "t", KeyU: "u", KeyV: "v", KeyW: "w", KeyX: "x",
  KeyY: "y", KeyZ: "z",
  BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  Semicolon: ";", Quote: "'",
  Comma: ",", Period: ".", Slash: "/",
  ShiftLeft: "shift", ShiftRight: "shift",
};

/** Finger zone colours, tuned to stay legible on all four themes. */
const FINGER_COLOR: Record<string, string> = {
  "Left Pinky": "var(--kb-pinky)",
  "Left Ring": "var(--kb-ring)",
  "Left Middle": "var(--kb-middle)",
  "Left Index": "var(--kb-index)",
  "Right Index": "var(--kb-index)",
  "Right Middle": "var(--kb-middle)",
  "Right Ring": "var(--kb-ring)",
  "Right Pinky": "var(--kb-pinky)",
  Thumb: "var(--kb-thumb)",
};

interface KeyButtonProps {
  spec: LayoutKey;
  layout: KeyboardLayout;
  shiftLayer: boolean;
  state: KeyState;
  showFingerZones: boolean;
  compact: boolean;
  unverified: boolean;
}

/**
 * One key.
 *
 * Memoised on everything that can change its appearance. A keystroke that does
 * not touch this key leaves it untouched, which is what keeps the keyboard from
 * re-rendering in full on every character.
 */
const KeyButton = memo(function KeyButton({
  spec,
  layout,
  shiftLayer,
  state,
  showFingerZones,
  compact,
  unverified,
}: KeyButtonProps) {
  const face = layout.characterFor(spec, shiftLayer);
  const english = ENGLISH_LABEL[spec.code] ?? spec.code;
  const isModifier = spec.code === "Space";

  const classes = [
    "kb-key",
    compact ? "kb-key--compact" : "",
    state ? `kb-key--${state}` : "",
    spec.modifier ? "kb-key--wide" : "",
    !face ? "kb-key--unassigned" : "",
    unverified ? "kb-key--unverified" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      style={
        showFingerZones
          ? ({
              ["--kb-finger" as string]: FINGER_COLOR[spec.finger] ?? "transparent",
            } as React.CSSProperties)
          : undefined
      }
      data-code={spec.code}
      data-state={state ?? undefined}
      data-finger={spec.finger}
      title={
        unverified
          ? `${spec.code} — mapping not verified against a real keyboard`
          : `${spec.code} — ${spec.finger}`
      }
    >
      {/* The English key, so a QWERTY user can relate the two layouts. */}
      <span className="kb-key__en" aria-hidden="true">
        {english}
      </span>
      <span className="kb-key__face" lang={isUrduChar(face ?? "") ? "ur" : undefined}>
        {face ?? ""}
      </span>
      {!compact && !face && <span className="kb-key__gap">?</span>}
      {unverified && <span className="kb-key__flag" aria-hidden="true">!</span>}
      {isModifier && <span className="kb-key__hint">space</span>}
    </div>
  );
});

interface RowProps {
  keys: LayoutKey[];
  layout: KeyboardLayout;
  shiftLayer: boolean;
  nextCode: string | null;
  needsShift: boolean;
  pressedCode: string | null;
  lastResult: "correct" | "wrong" | null;
  /** The key that *should* have been pressed, lit after a mistake. */
  expectedCode: string | null;
  showFingerZones: boolean;
  compact: boolean;
}

const KeyboardRow = memo(function KeyboardRow({
  keys,
  layout,
  shiftLayer,
  nextCode,
  needsShift,
  pressedCode,
  lastResult,
  expectedCode,
  showFingerZones,
  compact,
}: RowProps) {
  return (
    <div className="kb-row">
      {keys.map((spec) => {
        let state: KeyState = null;

        // The transient flash wins over the steady states, so a mistake is
        // visible for its moment rather than being overwritten immediately.
        if (spec.code === pressedCode && lastResult === "correct") state = "hit";
        else if (spec.code === pressedCode && lastResult === "wrong") state = "error";
        else if (spec.code === expectedCode && lastResult === "wrong") state = "should";
        else if (spec.code === nextCode) state = "next";

        return (
          <KeyButton
            key={spec.code}
            spec={spec}
            layout={layout}
            shiftLayer={shiftLayer}
            state={state}
            showFingerZones={showFingerZones}
            compact={compact}
            unverified={spec.status === "unverified"}
          />
        );
      })}
      {/* The Shift that must be held, drawn as a lit key at the row's edge. */}
      {needsShift && (
        <div
          className="kb-key kb-key--shift-needed"
          data-shift={shiftForHand(
            keys.find((k) => k.code === nextCode)?.hand ?? "right",
          )}
          aria-hidden="true"
        >
          <span className="kb-key__face">⇧</span>
          <span className="kb-key__hint">
            {shiftForHand(keys.find((k) => k.code === nextCode)?.hand ?? "right") ===
            "ShiftLeft"
              ? "left"
              : "right"}
          </span>
        </div>
      )}
    </div>
  );
});

export function LayoutKeyboard({
  layout,
  expectedChar,
  pressedCode,
  lastResult,
  expectedCode,
  shiftHeld,
  showShiftLayer,
  showFingerZones,
  compact = false,
  onOpenGuide,
  nextKey = null,
}: LayoutKeyboardProps) {
  // The live layer is whichever Shift state is actually in effect: physically
  // held wins, otherwise the touch toggle.
  const shiftLayer = shiftHeld || showShiftLayer;

  const resolved: ResolvedKey | null = useMemo(() => {
    if (!expectedChar) return null;
    // A phonetic combination (sh → ش) is not a key on the layout; light the
    // first physical key of the sequence instead.
    if (nextKey?.code) {
      const key = layout.key(nextKey.code);
      return {
        char: expectedChar,
        code: nextKey.code,
        needsShift: nextKey.needsShift,
        finger: key?.finger ?? "Thumb",
        hand: key?.hand ?? "right",
        source: "layout",
      };
    }
    const found = layout.findKeyForChar(expectedChar);
    if (found) {
      return {
        char: expectedChar,
        code: found.key.code,
        needsShift: found.needsShift,
        finger: found.key.finger,
        hand: found.key.hand,
        source: "layout",
      };
    }
    return {
      char: expectedChar,
      code: null,
      needsShift: false,
      finger: "Thumb",
      hand: "right",
      source: "unknown",
    };
  }, [layout, expectedChar, nextKey]);

  /** Tells the user how to type a character no key on this layout produces. */
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!expectedChar) {
      setHint(null);
      return;
    }
    if (resolved?.source === "unknown") setHint(layout.hintFor(expectedChar));
    else setHint(null);
  }, [expectedChar, resolved, layout]);

  const rows = layout.displayRows;

  /** Only the row holding the next key needs re-rendering on a keystroke. */
  const nextRowIndex = useMemo(
    () =>
      resolved?.code
        ? rows.findIndex((row) => row.some((k) => k.code === resolved.code))
        : -1,
    [rows, resolved?.code],
  );

  const openGuide = useCallback(() => onOpenGuide?.(), [onOpenGuide]);

  const badge = resolved?.needsShift ? `Shift + ${expectedChar}` : expectedChar;

  return (
    <div className={`kb ${compact ? "kb--compact" : ""}`}>
      <div className="kb__head">
        <div className="kb__badges">
          <span className="kb-badge">{layout.definition.label}</span>
          {expectedChar && (
            <span className="kb-badge kb-badge--next" aria-live="polite">
              next: {badge}
            </span>
          )}
          {resolved && (
            <span className="kb-badge kb-badge--finger">{resolved.finger}</span>
          )}
        </div>
        <div className="kb__actions">
          {shiftLayer && !shiftHeld && (
            <span className="kb-badge kb-badge--shift">shift layer</span>
          )}
          {onOpenGuide && (
            <button
              type="button"
              className="kb-btn"
              onClick={openGuide}
              aria-label="Open the keyboard layout guide"
            >
              Layout guide
            </button>
          )}
        </div>
      </div>

      <div
        className="kb__body"
        role="img"
        aria-label={`${layout.definition.label} on-screen keyboard${
          expectedChar ? `, next key ${badge}` : ""
        }`}
      >
        {rows.map((row, i) => (
          <KeyboardRow
            key={i}
            keys={row}
            layout={layout}
            shiftLayer={shiftLayer}
            nextCode={nextRowIndex === i ? resolved?.code ?? null : null}
            needsShift={nextRowIndex === i && Boolean(resolved?.needsShift)}
            pressedCode={pressedCode}
            lastResult={lastResult}
            // After a mistake the wrong key flashes red *and* the key that was
            // needed lights up, so the fix is obvious without reading a label.
            expectedCode={lastResult === "wrong" ? expectedCode : null}
            showFingerZones={showFingerZones}
            compact={compact}
          />
        ))}
      </div>

      {hint && <p className="kb__hint">{hint}</p>}

      {showFingerZones && (
        <ul className="kb-legend" aria-label="Finger zone legend">
          {FINGER_ORDER.map((finger) => (
            <li key={finger}>
              <span
                className="kb-legend__swatch"
                style={{ background: FINGER_COLOR[finger] }}
                aria-hidden="true"
              />
              {finger}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default LayoutKeyboard;
