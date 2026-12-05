/**
 * Urdu Phonetic layout — one key per letter, matching the English sound.
 *
 * Pressing the English letter key produces the Urdu letter with the same sound,
 * so someone who already types in English needs no new muscle memory:
 * b → ب, s → س, shift-t → ٹ. Shift gives the aspirated or second letter for
 * that key (t → ت / ٹ, h → ہ / ح, g → گ / غ).
 *
 * Every mapping in this file is verified. Finger assignments are derived from
 * the physical key position by `define.ts`, so this file only carries characters.
 *
 * ## Deviations from the literal suggestion in the brief
 *
 * - The suggestion listed `o` and `u` both as ؤ, which made ؤ reachable twice
 *   and ء unreachable. Here `o` → ؤ and `u` → ء, the conventional phonetic pair.
 * - `e` → ع and shift-`e` → ے, while `g` → گ and shift-`g` → غ, as requested.
 *
 * ## Letters with no English sound
 *
 * Urdu has more letters than QWERTY has alphabetic keys. Three letters without
 * a direct English counterpart sit on bracket and quote keys, which
 * carry no Urdu letters of their own and are almost never needed for Urdu text:
 *
 *     [ = ث    ] = ذ    ' = ھ
 *
 * Every other letter is on its English key. A test fails if any letter of the
 * alphabet becomes unreachable.
 *
 * ## Number row
 *
 * Digits are stored as ASCII here and converted by the `urduDigits` layout
 * option, so the "Urdu digits" toggle in the toolbar actually has something to
 * switch. Turn it on and 1 2 3 become ۱ ۲ ۳.
 */

import { defineKey, defineSpace } from "./define";
import { URDU_PHONETIC_MAP } from "./urduPhoneticMap";
import type { LayoutDefinition } from "./types";

const V = "verified" as const;

function mappedKey(code: string) {
  const [normal, shift] = URDU_PHONETIC_MAP[code] ?? [null, null];
  return defineKey(code, normal, shift, { status: V });
}

export const urduPhoneticLayout: LayoutDefinition = {
  id: "urdu-phonetic",
  label: "Urdu Phonetic",
  description:
    "One key per letter, following the English sound. The quickest layout to learn if you already type in English.",
  direction: "rtl",
  script: "arabic",
  notes: [
    "Shift gives the alternate letter: t → ٹ, d → ڈ, r → ڑ, s → ص, z → ض, h → ح, k → خ, g → غ, x → ژ, e → ے.",
    "Type combinations for aspirated and compound sounds: sh → ش, ch → چ, kh → خ, gh → غ, ph → پھ, th → تھ.",
    "Long vowels: aa → آ, ee → ی, oo → و.",
    "Turn on “Urdu digits” to type ۰۱۲۳۴۵۶۷۸۹ instead of 1234567890.",
    "The v and w keys both type و.",
  ],
  aliases: ["KeyV"],
  rows: [
    [
      mappedKey("Digit1"),
      mappedKey("Digit2"),
      mappedKey("Digit3"),
      mappedKey("Digit4"),
      mappedKey("Digit5"),
      mappedKey("Digit6"),
      mappedKey("Digit7"),
      mappedKey("Digit8"),
      mappedKey("Digit9"),
      mappedKey("Digit0"),
      mappedKey("Minus"),
      mappedKey("Equal"),
    ],
    [
      mappedKey("KeyQ"),
      mappedKey("KeyW"),
      mappedKey("KeyE"),
      mappedKey("KeyR"),
      mappedKey("KeyT"),
      mappedKey("KeyY"),
      mappedKey("KeyU"),
      mappedKey("KeyI"),
      mappedKey("KeyO"),
      mappedKey("KeyP"),
      mappedKey("BracketLeft"),
      mappedKey("BracketRight"),
    ],
    [
      mappedKey("KeyA"),
      mappedKey("KeyS"),
      mappedKey("KeyD"),
      mappedKey("KeyF"),
      mappedKey("KeyG"),
      mappedKey("KeyH"),
      mappedKey("KeyJ"),
      mappedKey("KeyK"),
      mappedKey("KeyL"),
      mappedKey("Semicolon"),
      mappedKey("Quote"),
    ],
    [
      mappedKey("KeyZ"),
      mappedKey("KeyX"),
      mappedKey("KeyC"),
      mappedKey("KeyV"),
      mappedKey("KeyB"),
      mappedKey("KeyN"),
      mappedKey("KeyM"),
      mappedKey("Comma"),
      mappedKey("Period"),
      mappedKey("Slash"),
    ],
    [defineSpace()],
  ],
};
