/**
 * Urdu Standard layout — the Pakistan national standard.
 *
 * ## ⚠ PLACEHOLDER: EVERY LETTER POSITION BELOW NEEDS YOUR VERIFICATION
 *
 * This is meant to be the layout used by the Windows "Urdu" keyboard and by
 * InPage's standard mode, where letters sit in *different* positions than
 * QWERTY. I implemented a complete, internally consistent layout so the feature
 * works end to end, but **I could not cross-check these positions against an
 * authoritative source.** Every letter key therefore carries
 * `status: "unverified"`, the layout guide modal draws those keys with a warning
 * badge, and you should verify this file against a real Windows Urdu keyboard
 * before trusting it.
 *
 * The assignments are NOT presented as authoritative. They exist so the app is
 * usable while you correct them. Change any value in place — this file is the
 * single source of truth and nothing else hardcodes an Urdu character.
 *
 * ## Three keys deliberately left unmapped
 *
 * I could not determine these, and guessing would silently teach the wrong key:
 *
 * - `Backquote` — ٹ / Shift ڈ, or something else?
 * - `Semicolon`  — ؛ (Arabic semicolon) or ث?
 * - `Backslash`  — ں or a literal backslash?
 *
 * They are listed in `todoKeys` so the guide modal surfaces them. Characters
 * they would have produced are still typeable through the OS-keyboard fallback
 * in `resolve.ts`.
 *
 * ## Constraints enforced by tests, not guesses
 *
 * 1. No character appears twice. A duplicate makes one of the two keys
 *    unreachable, which is worse than a blank key because the user cannot
 *    discover it.
 * 2. No bare combining mark (ً ٌ ِ ّ) on its own key. Urdu letters join, and an
 *    orphan mark renders floating above the line — and since the word lists
 *    strip diacritics it could never match the test text anyway.
 */

import { defineKey, defineSpace } from "./define";
import type { LayoutDefinition } from "./types";

/** Digit row and space match every Urdu keyboard. */
const V = "verified" as const;
/** Every letter position below is a placeholder awaiting verification. */
const U = "unverified" as const;

export const urduStandardLayout: LayoutDefinition = {
  id: "urdu-standard",
  label: "Urdu Standard",
  description:
    "The Pakistan national standard layout, as shipped with the Windows “Urdu” keyboard and with InPage. Letters sit in different positions than QWERTY.",
  direction: "rtl",
  script: "arabic",
  notes: [
    "UNVERIFIED: every letter position in this layout is a placeholder awaiting checking against a real Windows Urdu keyboard.",
    "Three keys are intentionally unmapped because they could not be determined — see the TODO list.",
    "Shift gives the aspirated or second letter on each key.",
    "Turn on “Urdu digits” to type ۰۱۲۳۴۵۶۷۸۹ instead of 1234567890.",
  ],
  todoKeys: [
    "Backquote — ٹ / Shift ڈ, or unmapped in the national layout?",
    "Semicolon — ؛ (Arabic semicolon) or ث?",
    "Backslash — ں or a literal backslash?",
  ],
  rows: [
    [
      // Backquote intentionally absent — see todoKeys.
      defineKey("Digit1", "1", "!", { status: V }),
      defineKey("Digit2", "2", "@", { status: V }),
      defineKey("Digit3", "3", "#", { status: V }),
      defineKey("Digit4", "4", "$", { status: V }),
      defineKey("Digit5", "5", "%", { status: V }),
      defineKey("Digit6", "6", "^", { status: V }),
      defineKey("Digit7", "7", "&", { status: V }),
      defineKey("Digit8", "8", "*", { status: V }),
      defineKey("Digit9", "9", "(", { status: V }),
      defineKey("Digit0", "0", ")", { status: V }),
      defineKey("Minus", null, "_", { status: V }),
      defineKey("Equal", null, "+", { status: V }),
    ],
    [
      defineKey("KeyQ", "ض", "ئ", { status: U }),
      defineKey("KeyW", "ص", null, { status: U }),
      defineKey("KeyE", "ع", null, { status: U }),
      defineKey("KeyR", "ق", "ر", { status: U }),
      defineKey("KeyT", "ف", null, { status: U }),
      defineKey("KeyY", "ب", null, { status: U }),
      defineKey("KeyU", "ا", "آ", { status: U }),
      defineKey("KeyI", "ی", "ے", { status: U }),
      defineKey("KeyO", "د", "ذ", { status: U }),
      defineKey("KeyP", "ٹ", "ء", { status: U }),
      defineKey("BracketLeft", "ڑ", null, { status: U }),
      defineKey("BracketRight", "ۂ", null, { status: U }),
    ],
    [
      defineKey("KeyA", "ش", "چ", { status: U }),
      defineKey("KeyS", "س", "ث", { status: U }),
      defineKey("KeyD", "ڈ", "ح", { status: U }),
      defineKey("KeyF", "ن", null, { status: U }),
      defineKey("KeyG", "ل", null, { status: U }),
      // Semicolon intentionally absent — see todoKeys.
      defineKey("KeyH", "ت", "پ", { status: U }),
      defineKey("KeyJ", "ج", null, { status: U }),
      defineKey("KeyK", "ک", null, { status: U }),
      defineKey("KeyL", "و", "ؤ", { status: U }),
      defineKey("Quote", '"', null, { status: U }),
    ],
    [
      defineKey("KeyZ", "ز", "ژ", { status: U }),
      defineKey("KeyX", "خ", null, { status: U }),
      defineKey("KeyC", "گ", "غ", { status: U }),
      defineKey("KeyV", "ط", "ظ", { status: U }),
      defineKey("KeyB", "ہ", "ھ", { status: U }),
      defineKey("KeyN", "ں", null, { status: U }),
      defineKey("KeyM", "م", null, { status: U }),
      defineKey("Comma", "،", null, { status: U }),
      defineKey("Period", "۔", null, { status: U }),
      defineKey("Slash", "؟", null, { status: U }),
      // Backslash intentionally absent — see todoKeys.
    ],
    [defineSpace()],
  ],
};
