/**
 * Urdu phonetic keyboard characters by physical US keyboard code.
 *
 * Each tuple is [unshifted, shifted]. Keep aliases in urduPhonetic.ts so
 * intentional duplicate characters remain explicit in the layout metadata.
 */
export const URDU_PHONETIC_MAP: Readonly<
  Record<string, readonly [string | null, string | null]>
> = {
  Digit1: ["1", "!"],
  Digit2: ["2", "@"],
  Digit3: ["3", "#"],
  Digit4: ["4", "$"],
  Digit5: ["5", "%"],
  Digit6: ["6", "^"],
  Digit7: ["7", "&"],
  Digit8: ["8", "*"],
  Digit9: ["9", "("],
  Digit0: ["0", ")"],
  Minus: ["ـ", "_"],
  Equal: ["٪", "÷"],

  KeyQ: ["ق", null],
  KeyW: ["و", null],
  KeyE: ["ع", "ے"],
  KeyR: ["ر", "ڑ"],
  KeyT: ["ت", "ٹ"],
  KeyY: ["ی", null],
  KeyU: ["ء", null],
  KeyI: ["ئ", null],
  KeyO: ["ؤ", null],
  KeyP: ["پ", null],
  BracketLeft: ["ث", null],
  BracketRight: ["ذ", null],

  KeyA: ["ا", "آ"],
  KeyS: ["س", "ص"],
  KeyD: ["د", "ڈ"],
  KeyF: ["ف", null],
  KeyG: ["گ", "غ"],
  KeyH: ["ہ", "ح"],
  KeyJ: ["ج", null],
  KeyK: ["ک", "خ"],
  KeyL: ["ل", null],
  Semicolon: ["ط", "ظ"],
  Quote: ["ھ", null],

  KeyZ: ["ز", "ض"],
  KeyX: ["ش", "ژ"],
  KeyC: ["چ", null],
  KeyV: ["و", null],
  KeyB: ["ب", null],
  KeyN: ["ن", "ں"],
  KeyM: ["م", null],
  Comma: ["،", null],
  Period: ["۔", null],
  Slash: ["؟", null],
};
