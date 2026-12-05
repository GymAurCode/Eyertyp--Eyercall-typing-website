/**
 * Urdu phonetic keyboard data for the learning course.
 *
 * The course used to carry its own standard-layout table, which meant a learner
 * practised one mapping in the course and a different one in the test. This file
 * is now a thin view over the shared `urduPhonetic` engine: the same sequences
 * that type ش in a test also type ش in a lesson.
 *
 * Only the single-key layer is drawn; combinations are surfaced as hints by the
 * keyboard reference. A key's face shows the character its base letter produces
 * (`s` → س), and Shift shows the alternate (`S` → ص).
 */

import {
  URDU_PHONETIC_MAPPING,
  shortestSequenceFor,
} from "../../lib/urduPhonetic";

export interface UrduKeyDef {
  /** Urdu character displayed on the key. */
  label: string;
  /** QWERTY key that produces this character. */
  base: string;
  /** Shift+key produces this character. */
  shift?: string;
  urduBase: string;
  urduShift?: string;
  finger: string;
  hand: "left" | "right";
}

type FingerSpec = { finger: string; hand: "left" | "right" };

const FINGER_BY_KEY: Record<string, FingerSpec> = {
  "1": { finger: "Left Pinky", hand: "left" },
  "2": { finger: "Left Ring", hand: "left" },
  "3": { finger: "Left Middle", hand: "left" },
  "4": { finger: "Left Index", hand: "left" },
  "5": { finger: "Left Index", hand: "left" },
  "6": { finger: "Right Index", hand: "right" },
  "7": { finger: "Right Index", hand: "right" },
  "8": { finger: "Right Middle", hand: "right" },
  "9": { finger: "Right Ring", hand: "right" },
  "0": { finger: "Right Pinky", hand: "right" },
  q: { finger: "Left Pinky", hand: "left" },
  w: { finger: "Left Ring", hand: "left" },
  e: { finger: "Left Middle", hand: "left" },
  r: { finger: "Left Index", hand: "left" },
  t: { finger: "Left Index", hand: "left" },
  y: { finger: "Right Index", hand: "right" },
  u: { finger: "Right Index", hand: "right" },
  i: { finger: "Right Middle", hand: "right" },
  o: { finger: "Right Ring", hand: "right" },
  p: { finger: "Right Pinky", hand: "right" },
  "[": { finger: "Right Pinky", hand: "right" },
  "]": { finger: "Right Pinky", hand: "right" },
  a: { finger: "Left Pinky", hand: "left" },
  s: { finger: "Left Ring", hand: "left" },
  d: { finger: "Left Middle", hand: "left" },
  f: { finger: "Left Index", hand: "left" },
  g: { finger: "Left Index", hand: "left" },
  h: { finger: "Right Index", hand: "right" },
  j: { finger: "Right Index", hand: "right" },
  k: { finger: "Right Middle", hand: "right" },
  l: { finger: "Right Ring", hand: "right" },
  ";": { finger: "Right Pinky", hand: "right" },
  "'": { finger: "Right Pinky", hand: "right" },
  z: { finger: "Left Pinky", hand: "left" },
  x: { finger: "Left Ring", hand: "left" },
  c: { finger: "Left Middle", hand: "left" },
  v: { finger: "Left Index", hand: "left" },
  b: { finger: "Left Index", hand: "left" },
  n: { finger: "Right Index", hand: "right" },
  m: { finger: "Right Middle", hand: "right" },
  ",": { finger: "Right Middle", hand: "right" },
  ".": { finger: "Right Ring", hand: "right" },
  "/": { finger: "Right Pinky", hand: "right" },
};

const FALLBACK_FINGER: FingerSpec = { finger: "Right Pinky", hand: "right" };

function def(base: string): UrduKeyDef {
  const urduBase = URDU_PHONETIC_MAPPING[base] ?? base;
  const urduShift = URDU_PHONETIC_MAPPING[base.toUpperCase()];
  const finger = FINGER_BY_KEY[base] ?? FALLBACK_FINGER;
  return {
    label: urduBase,
    base,
    shift: urduShift,
    urduBase,
    urduShift,
    finger: finger.finger,
    hand: finger.hand,
  };
}

const numberKeys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map(def);
const topKeys = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]"].map(def);
const homeKeys = ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"].map(def);
const bottomKeys = ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"].map(def);

export const URDU_KEYBOARD_ROWS: {
  number: UrduKeyDef[];
  top: UrduKeyDef[];
  home: UrduKeyDef[];
  bottom: UrduKeyDef[];
} = {
  number: numberKeys,
  top: topKeys,
  home: homeKeys,
  bottom: bottomKeys,
};

function allKeys(): UrduKeyDef[] {
  return [...numberKeys, ...topKeys, ...homeKeys, ...bottomKeys];
}

export const URDU_KEY_MAP: Record<
  string,
  { urdu: string; shift: string; finger: string; hand: string }
> = {};

for (const key of allKeys()) {
  URDU_KEY_MAP[key.base] = {
    urdu: key.urduBase,
    shift: key.urduShift ?? key.urduBase,
    finger: key.finger,
    hand: key.hand,
  };
}

export const URDU_FINGER_MAP: Record<
  string,
  { finger: string; hand: "left" | "right" }
> = {};

for (const key of allKeys()) {
  URDU_FINGER_MAP[key.urduBase] = { finger: key.finger, hand: key.hand };
  URDU_FINGER_MAP[key.base] = { finger: key.finger, hand: key.hand };
}

export function getUrduFingerFor(
  key: string,
): { finger: string; hand: "left" | "right" } | null {
  if (URDU_FINGER_MAP[key]) return URDU_FINGER_MAP[key];
  if (URDU_KEY_MAP[key]) {
    const info = URDU_KEY_MAP[key];
    return { finger: info.finger, hand: info.hand as "left" | "right" };
  }
  return null;
}

export function getUrduChar(qwertyKey: string, shift = false): string | null {
  const info = URDU_KEY_MAP[qwertyKey];
  if (!info) return null;
  return shift ? info.shift : info.urdu;
}

/**
 * The first physical key that begins the sequence for an Urdu character.
 *
 * For a combination such as ش the sequence is `sh`, so the highlighted key is
 * S — the key the learner actually presses first.
 */
export function getQwertyKey(urduChar: string): string | null {
  const sequence = shortestSequenceFor(urduChar);
  if (!sequence) return null;
  return sequence[0] ?? null;
}

/** Full sequence for hints, e.g. ش → "sh". */
export function getUrduSequence(urduChar: string): string | null {
  return shortestSequenceFor(urduChar);
}

export const URDU_HOME_ROW_KEYS = ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"];

export const URDU_ALLOWED_KEYS = [
  ...["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]"],
  ...URDU_HOME_ROW_KEYS,
  ...["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"],
  " ",
];

export const URDU_FINGER_PASTEL: Record<string, string> = {
  "Left Pinky": "#CCCCCC",
  "Left Ring": "#D3D3D3",
  "Left Middle": "#DADADA",
  "Left Index": "#6BDDD0",
  "Right Index": "#E4E4E4",
  "Right Middle": "#D0D0D0",
  "Right Ring": "#DCDCDC",
  "Right Pinky": "#DADADA",
  Thumb: "#e0e0e0",
};

export const URDU_SHIFT_KEYS: Record<string, string> = {};

for (const key of allKeys()) {
  if (key.urduShift) URDU_SHIFT_KEYS[key.base] = key.urduShift;
}
