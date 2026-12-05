/**
 * Physical key → finger.
 *
 * Finger assignments are a property of the physical keyboard, not of a layout,
 * so they live here rather than in each layout file. They are derived from the
 * ANSI 60% position of the key: `codeFinger("KeyF")` and `codeFinger("KeyJ")`
 * are the two index fingers, `codeFinger("Semicolon")` is the right pinky.
 */

import type { FingerName, Hand } from "./types";

const LEFT: Hand = "left";
const RIGHT: Hand = "right";

const LP: FingerName = "Left Pinky";
const LR: FingerName = "Left Ring";
const LM: FingerName = "Left Middle";
const LI: FingerName = "Left Index";
const RI: FingerName = "Right Index";
const RM: FingerName = "Right Middle";
const RR: FingerName = "Right Ring";
const RP: FingerName = "Right Pinky";
const TH: FingerName = "Thumb";

const TABLE: Record<string, readonly [FingerName, Hand]> = {
  // Number row.
  Backquote: [LP, LEFT],
  Digit1: [LP, LEFT],
  Digit2: [LP, LEFT],
  Digit3: [LP, LEFT],
  Digit4: [LP, LEFT],
  Digit5: [LP, LEFT],
  Digit6: [RI, RIGHT],
  Digit7: [RI, RIGHT],
  Digit8: [RI, RIGHT],
  Digit9: [RI, RIGHT],
  Digit0: [RP, RIGHT],
  Minus: [RP, RIGHT],
  Equal: [RP, RIGHT],

  // Top letter row.
  KeyQ: [LP, LEFT],
  KeyW: [LR, LEFT],
  KeyE: [LM, LEFT],
  KeyR: [LI, LEFT],
  KeyT: [LI, LEFT],
  KeyY: [RI, RIGHT],
  KeyU: [RI, RIGHT],
  KeyI: [RM, RIGHT],
  KeyO: [RR, RIGHT],
  KeyP: [RP, RIGHT],
  BracketLeft: [RP, RIGHT],
  BracketRight: [RP, RIGHT],
  Backslash: [RP, RIGHT],

  // Home row.
  KeyA: [LP, LEFT],
  KeyS: [LR, LEFT],
  KeyD: [LM, LEFT],
  KeyF: [LI, LEFT],
  KeyG: [LI, LEFT],
  KeyH: [RI, RIGHT],
  KeyJ: [RI, RIGHT],
  KeyK: [RM, RIGHT],
  KeyL: [RR, RIGHT],
  Semicolon: [RP, RIGHT],
  Quote: [RP, RIGHT],

  // Bottom letter row.
  KeyZ: [LP, LEFT],
  KeyX: [LR, LEFT],
  KeyC: [LM, LEFT],
  KeyV: [LI, LEFT],
  KeyB: [LI, LEFT],
  KeyN: [RI, RIGHT],
  KeyM: [RI, RIGHT],
  Comma: [RM, RIGHT],
  Period: [RR, RIGHT],
  Slash: [RP, RIGHT],

  // Thumb.
  Space: [TH, RIGHT],
};

const UNKNOWN: readonly [FingerName, Hand] = [TH, RIGHT];

export function fingerForCode(code: string): { finger: FingerName; hand: Hand } {
  const entry = TABLE[code] ?? UNKNOWN;
  return { finger: entry[0], hand: entry[1] };
}

/**
 * Which Shift to press for a given key.
 *
 * Touch typing keeps the left Shift under the left pinky and the right Shift
 * under the right pinky, so a right-hand letter is shifted with the right hand.
 * Mirroring keeps the thumbs in the same place and is what Monkeytype and
 * TypingClub do.
 */
export function shiftForHand(hand: Hand): "ShiftLeft" | "ShiftRight" {
  return hand === "left" ? "ShiftLeft" : "ShiftRight";
}

/** Every distinct finger, in the order the legend should display them. */
export const FINGER_ORDER: FingerName[] = [
  LP,
  LR,
  LM,
  LI,
  RI,
  RM,
  RR,
  RP,
  TH,
];
