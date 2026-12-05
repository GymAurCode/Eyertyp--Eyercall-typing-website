/**
 * Layout resolution.
 *
 * Two directions are needed:
 *
 * - `resolveKeyEvent` — a physical keystroke → the character to insert. Driven
 *   by `event.code`, with a key-value fallback for mobile keyboards that omit it.
 * - `findKeyForChar` — a character from the test text → the key to highlight on
 *   the on-screen keyboard. Used for the "next key" hint and the layout guide.
 *
 * Both are pure functions over the layout data. Adding a layout means adding a
 * `LayoutDefinition`; nothing here changes.
 */

import type {
  KeyEventLike,
  KeySource,
  LayoutDefinition,
  LayoutKey,
  LayoutOptions,
  ResolvedKey,
} from "./types";

const URDU_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ASCII_DIGITS = "0123456789";
const KEY_CODE_BY_SYMBOL: Record<string, string> = {
  "`": "Backquote",
  "-": "Minus",
  "=": "Equal",
  "[": "BracketLeft",
  "]": "BracketRight",
  "\\": "Backslash",
  ";": "Semicolon",
  "'": "Quote",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
  "!": "Digit1",
  "@": "Digit2",
  "#": "Digit3",
  "$": "Digit4",
  "%": "Digit5",
  "^": "Digit6",
  "&": "Digit7",
  "*": "Digit8",
  "(": "Digit9",
  ")": "Digit0",
  "{": "BracketLeft",
  "}": "BracketRight",
  ":": "Semicolon",
  "\"": "Quote",
  "<": "Comma",
  ">": "Period",
  "?": "Slash",
};

/** `Digit1` → "1". Used to swap the number row for Urdu digits. */
function asciiDigitOf(code: string): string | null {
  if (!code.startsWith("Digit")) return null;
  const n = code.slice(5);
  return /^[1-9]$/.test(n) || n === "0" ? n : null;
}

/** "0" → "۰". Used to go back from an Urdu digit to a key. */
function urduDigitOf(char: string): string | null {
  const i = URDU_DIGITS.indexOf(char);
  return i < 0 ? null : ASCII_DIGITS[i];
}

function codeForKey(key: string): string | null {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return KEY_CODE_BY_SYMBOL[key] ?? null;
}

export class KeyboardLayout {
  readonly definition: LayoutDefinition;
  private readonly byCode = new Map<string, LayoutKey>();
  /** Normalized char → the key that produces it. First writer wins. */
  private readonly byChar = new Map<string, { key: LayoutKey; needsShift: boolean }>();
  private readonly options: LayoutOptions;

  constructor(definition: LayoutDefinition, options: LayoutOptions) {
    this.definition = definition;
    this.options = options;

    for (const row of definition.rows) {
      for (const key of row) {
        this.byCode.set(key.code, key);
        this.remember(key.normal, key, false);
        this.remember(key.shift, key, true);
      }
    }
  }

  private remember(
    char: string | null | undefined,
    key: LayoutKey,
    needsShift: boolean,
  ): void {
    // The space bar is flagged `modifier` because it is drawn, not because it
    // is untypeable — the words area needs to know which key to highlight for
    // the space it is waiting on.
    if (!char) return;
    if (key.modifier && key.code !== "Space") return;
    // Never let a later row overwrite an earlier one: on a real layout the
    // first definition is the canonical one, and a duplicate is a data bug the
    // layout tests will catch.
    if (this.byChar.has(char)) return;
    this.byChar.set(char, { key, needsShift });

    // A digit on the number row must be findable from *both* spellings, because
    // the `urduDigits` option changes what the same key produces. Registering
    // both here means the "next key" highlight works whether the test text
    // contains "7" or "۷".
    if (needsShift === false) {
      const ascii = asciiDigitOf(key.code);
      if (ascii) {
        const urdu = URDU_DIGITS[ASCII_DIGITS.indexOf(ascii)];
        for (const spelling of [ascii, urdu]) {
          if (spelling && spelling !== char && !this.byChar.has(spelling)) {
            this.byChar.set(spelling, { key, needsShift: false });
          }
        }
      } else {
        // A layout that stores the Urdu digit still needs the ASCII alias.
        const urdu = urduDigitOf(char);
        if (urdu && !this.byChar.has(urdu)) {
          this.byChar.set(urdu, { key, needsShift: false });
        }
      }
    }
  }

  get id(): string {
    return this.definition.id;
  }

  get direction(): "ltr" | "rtl" {
    return this.definition.direction;
  }

  get script(): "latin" | "arabic" {
    return this.definition.script;
  }

  get rows(): LayoutKey[][] {
    return this.definition.rows;
  }

  get todoKeys(): string[] {
    return this.definition.todoKeys ?? [];
  }

  /** Every character the layout can produce, across both layers. */
  get characters(): string[] {
    return Array.from(this.byChar.keys());
  }

  key(code: string): LayoutKey | undefined {
    return this.byCode.get(code);
  }

  /**
   * All rows as they should be drawn right now.
   *
   * Identical to the raw definition unless `urduDigits` is on, in which case the
   * number row shows ۱۲۳… instead of 123… so the keyboard matches the text.
   */
  get displayRows(): LayoutKey[][] {
    if (!this.options.urduDigits) return this.definition.rows;
    return this.definition.rows.map((row) =>
      row.map((key) => {
        const digit = asciiDigitOf(key.code);
        if (!digit) return key;
        return { ...key, normal: URDU_DIGITS[ASCII_DIGITS.indexOf(digit)] };
      }),
    );
  }

  /**
   * What this key produces right now.
   *
   * With `urduDigits` on, `Digit1` yields "۱" instead of "1" — the rest of the
   * layout is untouched.
   */
  characterFor(key: LayoutKey, shift: boolean): string | null {
    if (!shift) {
      if (this.options.urduDigits) {
        const digit = asciiDigitOf(key.code);
        if (digit) return URDU_DIGITS[ASCII_DIGITS.indexOf(digit)];
      }
      return key.normal;
    }
    return key.shift;
  }

  /**
   * Resolves a keystroke to a character.
   *
   * Order of preference:
   *  1. The layout table, keyed on `event.code`. Works with any OS language.
   *  2. `event.key`, when the OS is already producing the layout's script. This
   *     is how someone typing with a real Urdu keyboard, or reaching a
   *     character via AltGr, still gets the right character.
   *  3. Nothing — the keystroke is reported as unknown so the UI can say so.
   */
  resolve(event: KeyEventLike): ResolvedKey {
    const code = event.code;
    const keyCodeFallback =
      this.definition.script === "arabic" ? codeForKey(event.key) : null;
    const entry =
      this.byCode.get(code) ??
      (keyCodeFallback ? this.byCode.get(keyCodeFallback) : undefined);

    if (entry) {
      const char = this.characterFor(entry, event.shiftKey);
      if (char) {
        return {
          char,
          code: entry.code,
          needsShift: event.shiftKey,
          finger: entry.finger,
          hand: entry.hand,
          source: "layout" as KeySource,
        };
      }
    }

    // Space is the one character that must never be lost: some layouts and some
    // IMEs deliver it through `key` while `code` is unhelpful.
    if (event.key === " ") {
      const space = this.byCode.get("Space");
      return {
        char: " ",
        code: "Space",
        needsShift: false,
        finger: space?.finger ?? "Thumb",
        hand: space?.hand ?? "right",
        source: "layout",
      };
    }

    if (isPrintable(event.key) && this.acceptsRawKey(event.key)) {
      return {
        char: event.key,
        code: null,
        needsShift: false,
        finger: "Thumb",
        hand: "right",
        source: "os",
        hint: "Not on this layout — switch your OS keyboard to match, or use the on-screen layout guide.",
      };
    }

    return {
      char: "",
      code: null,
      needsShift: false,
      finger: "Thumb",
      hand: "right",
      source: "unknown",
    };
  }

  /**
   * Whether `event.key` should be trusted as a typed character.
   *
   * For an Arabic-script layout any Arabic-script key is accepted, which is what
   * makes a real Urdu keyboard work. For a Latin layout the same rule applies to
   * Latin characters, so AltGr combinations on a European keyboard still work.
   */
  private acceptsRawKey(key: string): boolean {
    return this.definition.script === "arabic"
      ? isArabicScript(key)
      : isLatinScript(key);
  }

  /** The key that produces `char`, for the "next key" highlight. */
  findKeyForChar(char: string): { key: LayoutKey; needsShift: boolean } | null {
    return this.byChar.get(char) ?? null;
  }

  /**
   * A typeable instruction for a character no key can produce, e.g. a
   * punctuation mark that needs AltGr.
   */
  hintFor(char: string): string | null {
    const direct = this.findKeyForChar(char);
    if (direct) return null;
    const other = Array.from(this.byChar.keys()).find((c) => normalizeLoose(c) === normalizeLoose(char));
    if (other) return `"${other}" is on a key — type it instead.`;
    return `"${char}" is not on the ${this.definition.label} layout. Switch layouts or type it with your OS keyboard.`;
  }
}

/** Compares characters ignoring Arabic diacritics (zabar/zer/pesh/shadda). */
const DIACRITICS = /[ً-ْٰۖ-ۭ]/g;

export function normalizeLoose(char: string): string {
  return char.normalize("NFC").replace(DIACRITICS, "");
}

/** True for a single printable character (not a named key like "Enter"). */
export function isPrintable(key: string): boolean {
  return Array.from(key).length === 1;
}

export function isArabicScript(char: string): boolean {
  return /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.test(char);
}

export function isLatinScript(char: string): boolean {
  return /[A-Za-z]/.test(char);
}
