/**
 * Urdu phonetic transliteration.
 *
 * One shared engine for the typing test and the Urdu course. It converts the
 * physical English keys a user already knows into Urdu script, including
 * multi-character combinations (`sh` → ش, `kh` → خ, `ph` → پھ).
 *
 * ## Why a buffer?
 *
 * `s` on its own is س, but `sh` is ش. Emitting on every keystroke would make
 * `sh` produce س + ہ and the second key would always be judged wrong. The engine
 * therefore keeps a small ASCII buffer and resolves it against the expected
 * Urdu text: when `s` is followed by `h`, and the text wants ش, both keys become
 * one character. When the text wants س + ہ, `s` is committed immediately and
 * `h` becomes ہ. That context-aware rule is what makes overlapping combinations
 * work without a timeout or a visible delay.
 *
 * Backspace is part of the same contract: while the buffer is non-empty it
 * removes the pending ASCII key; once the buffer is empty the typing engine
 * owns backspace again. Nothing is converted twice, because the engine only
 * ever receives final Urdu characters.
 *
 * The mapping is a plain object so it can be replaced or extended without
 * touching either consumer.
 */

import { isUrduChar, normalizeUrdu } from "./urduText";

/** ASCII sequence → Urdu text. Uppercase letters are the Shift layer. */
export type PhoneticMapping = Readonly<Record<string, string>>;

const SINGLE: PhoneticMapping = {
  // Home row
  a: "ا",
  A: "آ",
  s: "س",
  S: "ص",
  d: "د",
  D: "ڈ",
  f: "ف",
  g: "گ",
  G: "غ",
  h: "ہ",
  H: "ح",
  j: "ج",
  k: "ک",
  K: "خ",
  l: "ل",

  // Top row
  q: "ق",
  w: "و",
  e: "ع",
  E: "ے",
  r: "ر",
  R: "ڑ",
  t: "ت",
  T: "ٹ",
  y: "ی",
  Y: "ی",
  u: "ء",
  i: "ئ",
  o: "ؤ",
  p: "پ",

  // Bottom row
  z: "ز",
  Z: "ض",
  x: "ش",
  X: "ژ",
  c: "چ",
  C: "چ",
  v: "و",
  V: "و",
  b: "ب",
  n: "ن",
  N: "ں",
  m: "م",

  // Punctuation and the letters with no Latin counterpart
  " ": " ",
  ",": "،",
  "<": "،",
  ".": "۔",
  ">": "۔",
  "/": "؟",
  "?": "؟",
  ";": "ط",
  ":": "ظ",
  "'": "ھ",
  '"': "ھ",
  "[": "ث",
  "{": "ث",
  "]": "ذ",
  "}": "ذ",
  "-": "ـ",
  _: "ـ",
  "\\": "\\",
  "|": "\\",
  "=": "=",
  "+": "+",
  "`": "`",
  "~": "`",

  // Urdu digits, matching the text the generator produces.
  "0": "۰",
  "1": "۱",
  "2": "۲",
  "3": "۳",
  "4": "۴",
  "5": "۵",
  "6": "۶",
  "7": "۷",
  "8": "۸",
  "9": "۹",
};

/**
 * Combinations. Kept separate from the single-key table so the on-screen
 * keyboard can advertise them as hints without pretending they are keys.
 */
export const URDU_PHONETIC_COMBOS: ReadonlyArray<{
  sequence: string;
  output: string;
  hint: string;
}> = [
  { sequence: "sh", output: "ش", hint: "sh" },
  { sequence: "ch", output: "چ", hint: "ch" },
  { sequence: "kh", output: "خ", hint: "kh" },
  { sequence: "gh", output: "غ", hint: "gh" },
  { sequence: "zh", output: "ژ", hint: "zh" },
  { sequence: "ph", output: "پھ", hint: "ph" },
  { sequence: "th", output: "تھ", hint: "th" },
  { sequence: "dh", output: "دھ", hint: "dh" },
  { sequence: "bh", output: "بھ", hint: "bh" },
  { sequence: "jh", output: "جھ", hint: "jh" },
  { sequence: "rh", output: "ڑھ", hint: "rh" },
  { sequence: "aa", output: "آ", hint: "aa" },
  { sequence: "ee", output: "ی", hint: "ee" },
  { sequence: "ii", output: "ی", hint: "ii" },
  { sequence: "oo", output: "و", hint: "oo" },
  { sequence: "uu", output: "و", hint: "uu" },
  { sequence: "ai", output: "ے", hint: "ai" },
  { sequence: "ei", output: "ے", hint: "ei" },
];

const COMBO_MAP: PhoneticMapping = Object.fromEntries(
  URDU_PHONETIC_COMBOS.map((combo) => [combo.sequence, combo.output]),
);

export const URDU_PHONETIC_MAPPING: PhoneticMapping = {
  ...SINGLE,
  ...COMBO_MAP,
};

/** Longest sequence in the mapping, used to bound the buffer. */
const MAX_SEQUENCE = Math.max(
  ...Object.keys(URDU_PHONETIC_MAPPING).map((s) => s.length),
);

/** The text a sequence emits, with only Unicode composition applied. */
function outputFor(sequence: string, mapping: PhoneticMapping): string {
  return (mapping[sequence] ?? sequence).normalize("NFC");
}

/** Folded form used for comparison, never for output. */
function normalizedOutput(sequence: string, mapping: PhoneticMapping): string {
  return normalizeUrdu(outputFor(sequence, mapping));
}

/**
 * Picks the spelling of the output that the expected text actually uses.
 *
 * Urdu has visually identical variants (ھ / ہ, ی / ي). Comparison folds them,
 * but the typing engine and the server replay compare raw code points, so the
 * emitted character has to match the text exactly. If the text wants ہ and the
 * mapping produces ھ, emit ہ.
 */
function adaptToExpected(output: string, expected: string): string {
  if (!expected || expected.startsWith(output)) return output;
  const outChars = Array.from(output);
  const expectedChars = Array.from(expected);
  return outChars
    .map((char, index) => {
      const wanted = expectedChars[index];
      if (wanted && normalizeUrdu(wanted) === normalizeUrdu(char)) return wanted;
      return char;
    })
    .join("");
}

/** True when the key should flush the buffer before it is inserted. */
function isFlushToken(token: string): boolean {
  return token.length === 1 && !/[A-Za-z0-9]/.test(token);
}

export interface TransliteratorOptions {
  mapping?: PhoneticMapping;
}

/**
 * Stateful ASCII → Urdu transliterator.
 *
 * One instance belongs to one typing surface and is reset when the test or
 * drill restarts. It is deliberately framework-free so the test page and the
 * learning drills share exactly the same behaviour.
 */
export class UrduPhoneticTransliterator {
  private readonly mapping: PhoneticMapping;
  private buffer = "";

  constructor(options: TransliteratorOptions = {}) {
    this.mapping = options.mapping ?? URDU_PHONETIC_MAPPING;
  }

  get pending(): string {
    return this.buffer;
  }

  get hasPending(): boolean {
    return this.buffer.length > 0;
  }

  reset(): void {
    this.buffer = "";
  }

  /**
   * Feeds one ASCII token (or a direct Urdu character from an OS keyboard) and
   * returns the Urdu characters to commit now. An empty string means the input
   * is still buffered because it could still become a longer combination.
   */
  push(token: string, expected = ""): string {
    if (!token) return "";

    // A real Urdu keyboard already produced the final character. Flush anything
    // pending first so no input is lost, then accept the character as-is.
    if (isUrduChar(token[0])) {
      const pending = this.flush();
      return pending + token.normalize("NFC");
    }

    if (isFlushToken(token)) {
      const pending = this.flush();
      return pending + outputFor(token, this.mapping);
    }

    this.buffer += token;

    // A pathological buffer (e.g. an unmapped long key name) must not grow
    // without bound.
    if (this.buffer.length > MAX_SEQUENCE) {
      const head = this.buffer.slice(0, this.buffer.length - MAX_SEQUENCE);
      this.buffer = this.buffer.slice(-MAX_SEQUENCE);
      return this.resolve(expected, false, head);
    }

    return this.resolve(expected, false);
  }

  /**
   * Commits everything still buffered. Called on space, punctuation, end of a
   * word and when a test ends.
   */
  flush(): string {
    const out = this.resolve("", true);
    if (this.buffer.length > 0) {
      // No mapping at all: emit the raw buffer, mapped character by character,
      // rather than swallowing it.
      const raw = Array.from(this.buffer)
        .map((char) => outputFor(char, this.mapping))
        .join("");
      this.buffer = "";
      return out + raw;
    }
    return out;
  }

  /**
   * Removes the last pending ASCII key. Returns true when it consumed the
   * backspace; false means the typing engine should handle it.
   */
  backspace(): boolean {
    if (this.buffer.length === 0) return false;
    this.buffer = this.buffer.slice(0, -1);
    return true;
  }

  /** Every sequence that is a prefix of `buffer`, longest first. */
  private prefixes(buffer: string): string[] {
    const found: string[] = [];
    for (const sequence of Object.keys(this.mapping)) {
      if (sequence.length > 0 && buffer.startsWith(sequence)) {
        found.push(sequence);
      }
    }
    return found.sort((a, b) => b.length - a.length);
  }

  /** Sequences that begin with `sequence`, longest first. */
  private longer(sequence: string): string[] {
    return Object.keys(this.mapping)
      .filter((s) => s.length > sequence.length && s.startsWith(sequence))
      .sort((a, b) => b.length - a.length);
  }

  private resolve(expected: string, force: boolean, prefix = ""): string {
    let out = prefix;
    let remainingExpected = expected;

    while (this.buffer.length > 0) {
      const candidates = this.prefixes(this.buffer);
      const normalizedExpected = normalizeUrdu(remainingExpected);

      if (candidates.length === 0) {
        // No sequence starts here. Emit one mapped character and move on, so an
        // unmatched key can never leak Latin text into an Urdu test.
        out += adaptToExpected(
          outputFor(this.buffer[0], this.mapping),
          remainingExpected,
        );
        this.buffer = this.buffer.slice(1);
        remainingExpected = remainingExpected.slice(1);
        continue;
      }

      const sequence = candidates[0];
      const output = outputFor(sequence, this.mapping);
      const normalized = normalizeUrdu(output);
      const exact = sequence.length === this.buffer.length;

      if (exact) {
        const longer = this.longer(sequence);
        if (longer.length > 0 && !force) {
          // Ambiguous: the buffer could still become a longer combination.
          // Commit now only when the expected text clearly wants this output
          // and no longer combination would match it better.
          const longerMatches = longer.some((candidate) =>
            normalizedExpected.startsWith(
              normalizedOutput(candidate, this.mapping),
            ),
          );
          if (longerMatches) break;

          if (
            normalizedExpected.length === 0 ||
            normalizedExpected.startsWith(normalized)
          ) {
            out += adaptToExpected(output, remainingExpected);
            this.buffer = "";
            remainingExpected = remainingExpected.slice(output.length);
            continue;
          }

          break;
        }

        out += adaptToExpected(output, remainingExpected);
        this.buffer = "";
        remainingExpected = remainingExpected.slice(output.length);
        continue;
      }

      // The buffer starts with a complete sequence and has more characters
      // after it. Commit the sequence and keep resolving the rest.
      out += adaptToExpected(output, remainingExpected);
      this.buffer = this.buffer.slice(sequence.length);
      remainingExpected = remainingExpected.slice(output.length);
    }

    return out;
  }
}

/* ── Physical key helpers ─────────────────────────────────────── */

const CODE_TOKENS: Record<string, [string, string]> = {
  Space: [" ", " "],
  Comma: [",", "<"],
  Period: [".", ">"],
  Slash: ["/", "?"],
  Semicolon: [";", ":"],
  Quote: ["'", '"'],
  BracketLeft: ["[", "{"],
  BracketRight: ["]", "}"],
  Backslash: ["\\", "|"],
  Minus: ["-", "_"],
  Equal: ["=", "+"],
  Backquote: ["`", "~"],
};

const SHIFTED_DIGITS: Record<string, string> = {
  "1": "!",
  "2": "@",
  "3": "#",
  "4": "$",
  "5": "%",
  "6": "^",
  "7": "&",
  "8": "*",
  "9": "(",
  "0": ")",
};

/**
 * The ASCII token a physical key event represents.
 *
 * Driven by `code` so the result does not depend on the OS keyboard language,
 * with `key` as the fallback for mobile keyboards that omit `code`.
 */
export function tokenForEvent(event: {
  code: string;
  key: string;
  shiftKey: boolean;
}): string | null {
  if (/^Key[A-Z]$/.test(event.code)) {
    const letter = event.code.slice(3).toLowerCase();
    return event.shiftKey ? letter.toUpperCase() : letter;
  }

  if (/^Digit[0-9]$/.test(event.code)) {
    const digit = event.code.slice(5);
    return event.shiftKey ? (SHIFTED_DIGITS[digit] ?? digit) : digit;
  }

  const pair = CODE_TOKENS[event.code];
  if (pair) return event.shiftKey ? pair[1] : pair[0];

  if (event.key === " ") return " ";
  if (Array.from(event.key).length === 1) return event.key;
  return null;
}

export interface PhoneticKey {
  code: string;
  needsShift: boolean;
}

/** The physical key that starts a sequence, for the on-screen highlight. */
export function keyForToken(token: string): PhoneticKey | null {
  if (/^[a-z]$/.test(token)) {
    return { code: `Key${token.toUpperCase()}`, needsShift: false };
  }
  if (/^[A-Z]$/.test(token)) {
    return { code: `Key${token}`, needsShift: true };
  }
  if (/^[0-9]$/.test(token)) {
    return { code: `Digit${token}`, needsShift: false };
  }
  for (const [code, pair] of Object.entries(CODE_TOKENS)) {
    if (pair[0] === token) return { code, needsShift: false };
    if (pair[1] === token) return { code, needsShift: true };
  }
  return null;
}

/**
 * The shortest/best ASCII sequence whose output begins the expected text.
 *
 * Used by the on-screen keyboard: for ش it returns `sh`, so the first key to
 * highlight is S rather than whatever single key the layout happens to put ش
 * on.
 */
export function sequenceForExpected(
  expected: string,
  mapping: PhoneticMapping = URDU_PHONETIC_MAPPING,
): string | null {
  if (!expected) return null;

  const normalizedExpected = normalizeUrdu(expected);
  let best: string | null = null;
  let bestLength = 0;
  for (const sequence of Object.keys(mapping)) {
    const output = normalizedOutput(sequence, mapping);
    if (!output || !normalizedExpected.startsWith(output)) continue;
    // Prefer the longest matching sequence: it is the one that actually
    // produces the combination, so `ph` wins over `p` for پھ.
    if (sequence.length > bestLength) {
      best = sequence;
      bestLength = sequence.length;
    }
  }
  return best;
}

/**
 * The next ASCII token the keyboard should highlight.
 *
 * With no pending input this is the easiest complete sequence for the expected
 * character. With a partial combination already buffered (`p` on the way to
 * `ph`) it continues that sequence, so the hint moves from P to H instead of
 * pointing at P forever.
 */
export function phoneticNextToken(
  expected: string,
  mapping: PhoneticMapping = URDU_PHONETIC_MAPPING,
  pending = "",
): string | null {
  if (!pending) {
    return shortestSequenceFor(expected, mapping) ?? sequenceForExpected(expected, mapping);
  }

  const normalizedExpected = normalizeUrdu(expected);
  let best: string | null = null;
  for (const sequence of Object.keys(mapping)) {
    if (sequence.length <= pending.length || !sequence.startsWith(pending)) {
      continue;
    }
    const output = normalizedOutput(sequence, mapping);
    if (!output || !normalizedExpected.startsWith(output)) continue;
    if (!best || sequence.length > best.length) best = sequence;
  }
  return best ? best[pending.length] : null;
}

/** The physical key to highlight for the next expected Urdu character. */
export function phoneticNextKey(
  expected: string,
  mapping: PhoneticMapping = URDU_PHONETIC_MAPPING,
  pending = "",
): PhoneticKey | null {
  const token = phoneticNextToken(expected, mapping, pending);
  return token ? keyForToken(token) : null;
}

/** The ASCII sequence that types a single Urdu character, for hints. */
export function phoneticHintFor(char: string): string | null {
  return shortestSequenceFor(char) ?? sequenceForExpected(char);
}

/**
 * The easiest sequence that produces exactly `char`.
 *
 * Unlike `sequenceForExpected`, this prefers a lowercase single key over a
 * combination, so a lesson that teaches the X key still shows `x` for ش rather
 * than `sh`. Characters with no single key (پھ) still get their combination.
 */
export function shortestSequenceFor(
  char: string,
  mapping: PhoneticMapping = URDU_PHONETIC_MAPPING,
): string | null {
  const wanted = normalizeUrdu(char);
  if (!wanted) return null;

  let best: string | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const sequence of Object.keys(mapping)) {
    const output = normalizeUrdu(outputFor(sequence, mapping));
    if (output !== wanted) continue;
    // A single key beats a combination; between two single keys, the unshifted
    // one is easier. This keeps the hint on the key whose face shows the
    // character in the on-screen layout.
    const rank = sequence.length * 10 + (/[A-Z]/.test(sequence) ? 1 : 0);
    if (rank < bestRank) {
      best = sequence;
      bestRank = rank;
    }
  }
  return best;
}
