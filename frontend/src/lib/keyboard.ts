export interface KeyDef {
  label: string;
  base: string; // unshifted char
  finger: string; // e.g. "Left Index"
  hand: "left" | "right";
  shift: boolean; // requires shift to produce the label
  wide?: number;
}

const F: Record<string, [string, "left" | "right"]> = {
  q: ["Left Pinky", "left"], w: ["Left Ring", "left"], e: ["Left Middle", "left"], r: ["Left Index", "left"], t: ["Left Index", "left"],
  y: ["Right Index", "right"], u: ["Right Index", "right"], i: ["Right Middle", "right"], o: ["Right Ring", "right"], p: ["Right Pinky", "right"],
  a: ["Left Pinky", "left"], s: ["Left Ring", "left"], d: ["Left Middle", "left"], f: ["Left Index", "left"], g: ["Left Index", "left"],
  h: ["Right Index", "right"], j: ["Right Index", "right"], k: ["Right Middle", "right"], l: ["Right Ring", "right"], ";": ["Right Pinky", "right"],
  z: ["Left Pinky", "left"], x: ["Left Ring", "left"], c: ["Left Middle", "left"], v: ["Left Index", "left"], b: ["Left Index", "left"],
  n: ["Right Index", "right"], m: ["Right Index", "right"], ",": ["Right Middle", "right"], ".": ["Right Ring", "right"], "/": ["Right Pinky", "right"],
  "1": ["Left Pinky", "left"], "2": ["Left Ring", "left"], "3": ["Left Middle", "left"], "4": ["Left Index", "left"], "5": ["Left Index", "left"],
  "6": ["Right Index", "right"], "7": ["Right Index", "right"], "8": ["Right Middle", "right"], "9": ["Right Ring", "right"], "0": ["Right Pinky", "right"],
  "-": ["Right Pinky", "right"], "=": ["Right Pinky", "right"], "[": ["Right Pinky", "right"], "]": ["Right Pinky", "right"], "'": ["Right Pinky", "right"],
  "\\": ["Right Pinky", "right"], "`": ["Left Pinky", "left"],
};

// shifted symbols map to their base key's finger
const SHIFT_BASE: Record<string, string> = {
  "~": "`", "!": "1", "@": "2", "#": "3", "$": "4", "%": "5", "^": "6",
  "&": "7", "*": "8", "(": "9", ")": "0", "_": "-", "+": "=", "{": "[", "}": "]",
  "|": "\\", ":": ";", '"': "'", "<": ",", ">": ".", "?": "/",
};

export function fingerInfo(key: string): { finger: string; hand: "left" | "right" } {
  const k = key.toLowerCase();
  if (k === " ") return { finger: "Thumb", hand: "right" };
  const entry = F[k];
  if (entry) return { finger: entry[0], hand: entry[1] };
  const base = SHIFT_BASE[k];
  if (base && F[base]) return { finger: F[base][0], hand: F[base][1] };
  return { finger: "Unknown", hand: "right" };
}

const shiftLabels: Record<string, string> = {
  "`": "~", "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^",
  "7": "&", "8": "*", "9": "(", "0": ")", "-": "_", "=": "+", "[": "{",
  "]": "}", "\\": "|", ";": ":", "'": '"', ",": "<", ".": ">", "/": "?",
};

function key(base: string): KeyDef {
  const info = fingerInfo(base);
  return { label: base, base, finger: info.finger, hand: info.hand, shift: false };
}

function keyRow(bases: string[]): KeyDef[] {
  return bases.map(key);
}

export const KEYBOARD_ROWS: KeyDef[][] = [
  keyRow(["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="]),
  keyRow(["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]", "\\"]),
  keyRow(["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"]),
  keyRow(["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"]),
];

export const SHIFT_LABELS = shiftLabels;

// All printable characters tracked by the mastery system
export const TRACKED_KEYS = [
  ..."abcdefghijklmnopqrstuvwxyz",
  ";", ",", ".", "/",
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
  "'", "-", "=", "[", "]", "\\", "`",
  "!", "@", "#", "$", "%", "^", "&", "*", "(", ")", "_", "+", "{", "}", "|", ":", '"', "<", ">", "?",
];

export const FINGER_COLORS: Record<string, string> = {
  "Left Pinky": "#A8A8B0",
  "Left Ring": "#BEBEC6",
  "Left Middle": "#D6D6DC",
  "Left Index": "#ECECF0",
  "Right Index": "#ECECF0",
  "Right Middle": "#D6D6DC",
  "Right Ring": "#BEBEC6",
  "Right Pinky": "#A8A8B0",
  Thumb: "#8C8C95",
};

export function displayLabel(key: string): string {
  if (key === " ") return "Space";
  if (key === ";") return ";";
  return key;
}
