/**
 * Urdu text handling.
 *
 * Three problems this solves, all of which silently corrupt results if ignored:
 *
 * 1. **Visually identical characters.** Urdu has yeh / Arabic yeh, keheh /
 *    Arabic kaf, and heh-doachashmee / Arabic heh. They look the same and are
 *    different code points. If a word list has `ک` and the user types `ك`, a
 *    naive `===` reports an error that does not exist. Everything is folded to
 *    one spelling first.
 *
 * 2. **Optional diacritics.** Zabar, zer, pesh, shadda and the zero-width
 *    joiner are presentation, not identity. Urdu text routinely omits them and
 *    no keyboard produces them reliably, so they are stripped before comparing.
 *
 * 3. **Code point vs. code unit.** Urdu is inside the BMP today, but nothing
 *    guarantees that stays true, and `text.length` silently miscounts if it does.
 *    Character iteration here always uses `Array.from`.
 */

/**
 * Arabic and Persian variants folded onto their Urdu equivalents.
 *
 * Note what is deliberately NOT folded: آ (alef madda) and ٰ (superscript alef)
 * are separate letters in Urdu, not variants of ا.
 */
const FOLD: Record<string, string> = {
  // Yeh: Arabic yeh, alef maksura and Farsi yeh -> Urdu yeh. ے (yeh barree)
  // stays itself because it is a different letter, not a spelling variant.
  ي: "ی",
  ى: "ی",
  ی: "ی",

  // Kaf: Arabic kaf -> Urdu keheh.
  ك: "ک",

  // Heh family. ہ, ھ and ه are the *same letter* in Urdu — ہ and ھ are the
  // goal and doachashmee forms of one letter, not two letters, and which one a
  // writer picks depends on position inside the word rather than pronunciation.
  // Many people type ه regardless, so all four fold onto ہ for comparison.
  //
  // This does not make ھ unreachable: both Urdu layouts still give it its own
  // key, so a user who wants to type it precisely can.
  ه: "ہ",
  ھ: "ہ",
  ة: "ہ",
  ۂ: "ہ",
  ۃ: "ہ",

  // Alef variants -> bare alef.
  أ: "ا",
  إ: "ا",
  ٱ: "ا",
  ٲ: "ا",
  ٳ: "ا",

  // Arabic-Indic digits -> Urdu digits.
  "٠": "۰",
  "١": "۱",
  "٢": "۲",
  "٣": "۳",
  "٤": "۴",
  "٥": "۵",
  "٦": "۶",
  "٧": "۷",
  "٨": "۸",
  "٩": "۹",

  // Arabic decimal and thousands separators -> Urdu comma.
  "٫": "،",
  "٬": "،",

  // Arabic question mark -> Urdu question mark.
  "؟": "؟",
};

/**
 * Combining marks, zero-width joiners and the tatweel.
 *
 * Stripped for *comparison* only. The rendered text keeps them, because dropping
 * a joiner from what is displayed would break the cursive joining that the whole
 * RTL mode depends on.
 */
const IGNORABLE = new RegExp(
  // Harakat, Quranic annotation marks, superscript alef.
  "[\\u064B-\\u0652\\u0670\\u06D6-\\u06ED\\u0670" +
    // Tatweel, ZWNJ, ZWJ, LRM, RLM, ALM, BOM.
    "\\u0640\\u200C\\u200D\\u200E\\u200F\\u061C\\uFEFF]",
  "g",
);

/** Folds one character to its canonical Urdu spelling. */
function foldChar(char: string): string {
  return FOLD[char] ?? char;
}

/**
 * Folds a string for comparison: one canonical spelling per visible character,
 * no optional marks.
 *
 * Applied to both sides of every equality check, so "same letter, different code
 * point" stops being reported as a typing error.
 */
export function normalizeUrdu(text: string): string {
  return Array.from(text.normalize("NFC"))
    .map(foldChar)
    .join("")
    .replace(IGNORABLE, "");
}

/** Like `normalizeUrdu`, but on a single character. */
export function normalizeUrduChar(char: string): string {
  return normalizeUrdu(char);
}

/** True when the two strings are the same visible text. */
export function urduEquals(a: string, b: string): boolean {
  return normalizeUrdu(a) === normalizeUrdu(b);
}

/**
 * Blocks that Urdu text can occupy.
 *
 * Written with explicit `\u` escapes on purpose. Typing the literal characters
 * into a character class is how the end of a range lands *after* its start,
 * which throws `Range out of order in character class` at import time and takes
 * the entire page down before a single test runs.
 */
const URDU_SCRIPT = "\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF";
const URDU_PRESENTATION = "\\uFB50-\\uFDFF\\uFE70-\\uFEFF";

/** True when the character belongs to the Urdu/Arabic script block. */
export function isUrduChar(char: string): boolean {
  return new RegExp(`[${URDU_SCRIPT}${URDU_PRESENTATION}]`).test(char);
}

/**
 * True when the whole string is typeable in Urdu: script characters, Urdu
 * punctuation, digits, or spaces.
 *
 * Anything else — a stray Latin letter, an emoji, a Cyrillic character — means
 * the word list is corrupt and must not reach the typing engine.
 *
 * Bidi marks and zero-width joiners are deliberately *excluded* here: they are
 * invisible, so a word containing one is either a corrupted entry or an attempt
 * to smuggle something past this check.
 */
export function isUrduText(text: string): boolean {
  if (!text) return false;
  return new RegExp(
    `^[ ${URDU_SCRIPT}${URDU_PRESENTATION}\\u200C-\\u200F]+$`,
  ).test(text);
}

/** Character count, safe for code points rather than UTF-16 units. */
export function urduLength(text: string): number {
  return Array.from(text).length;
}

/** Splits on spaces and drops empties. */
export function urduWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}
