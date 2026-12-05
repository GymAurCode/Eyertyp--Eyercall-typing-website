/**
 * Layout model.
 *
 * A layout is pure data: it maps physical keys to characters. It contains no
 * logic, no DOM and no React, so a new keyboard can be added by dropping in one
 * file and registering it in `index.ts`.
 *
 * Keys are identified by `KeyboardEvent.code` ("KeyA", "Digit1", "Space"),
 * never by `event.key`. That is deliberate: `code` identifies the *physical*
 * key, so the app works identically whether the user's OS keyboard is set to
 * English or Urdu. See `resolve.ts`.
 */

export type Hand = "left" | "right";

export type FingerName =
  | "Left Pinky"
  | "Left Ring"
  | "Left Middle"
  | "Left Index"
  | "Right Index"
  | "Right Middle"
  | "Right Ring"
  | "Right Pinky"
  | "Thumb";

/**
 * How confident we are in a mapping.
 *
 * - "verified"  — documented, cross-checked against the published layout.
 * - "unverified"— implemented but *not* cross-checked. The UI surfaces these
 *                 so a wrong guess is visible rather than silently shipped.
 * - "unknown"   — deliberately not assigned (see `TODO_KEYS` in the data file).
 */
export type MappingStatus = "verified" | "unverified" | "unknown";

/** One physical key. */
export interface LayoutKey {
  /** `KeyboardEvent.code`, e.g. "KeyA", "Digit1", "Comma". */
  code: string;
  /** Character produced without Shift. `null` = this layer is not assigned. */
  normal: string | null;
  /** Character produced with Shift. `null` = Shift does nothing on this key. */
  shift: string | null;
  finger: FingerName;
  hand: Hand;
  /** Rendered width as a multiple of the standard key unit. */
  width?: number;
  /** Modifiers and the space bar are drawn but never inserted as characters. */
  modifier?: boolean;
  /** Defaults to "verified"; "unverified" entries are flagged in the UI. */
  status?: MappingStatus;
}

/** One printed row, left to right. */
export type LayoutRow = LayoutKey[];

export interface LayoutDefinition {
  id: string;
  /** Shown in the settings dropdown and the layout guide. */
  label: string;
  /** Longer description for the guide modal. */
  description: string;
  /** Writing direction of the text produced by this layout. */
  direction: "ltr" | "rtl";
  /** Script of the characters, used to pick a font. */
  script: "latin" | "arabic";
  rows: LayoutRow[];
  /** Key codes that intentionally duplicate another key's character output. */
  aliases?: readonly string[];
  /**
   * Keys the user was told we are not sure about, so they are absent from the
   * table entirely rather than guessed.
   */
  todoKeys?: string[];
  /** Human-readable notes surfaced by the layout guide. */
  notes?: string[];
}

/** Options that change what a layout produces without changing its shape. */
export interface LayoutOptions {
  /**
   * When true the number row produces Urdu digits (۱۲۳…) instead of ASCII.
   * Backed by the "Urdu digits" toggle in the test toolbar.
   */
  urduDigits: boolean;
}

/** Where a resolved character came from — drives the on-screen hint text. */
export type KeySource = "layout" | "os" | "unknown";

export interface ResolvedKey {
  /** The character to insert into the test text. */
  char: string;
  /** Physical key to highlight, when the layout owns this character. */
  code: string | null;
  /** Whether Shift must be held. */
  needsShift: boolean;
  finger: FingerName;
  hand: Hand;
  /**
   * "layout" — found in the table.
   * "os"     — taken from `event.key` (OS keyboard already in Urdu).
   * "unknown"— nothing sensible to type.
   */
  source: KeySource;
  /** Populated when `source === "os"` for characters no key can produce. */
  hint?: string;
}

/** The minimal shape of a `KeyboardEvent` the resolver needs. */
export interface KeyEventLike {
  code: string;
  key: string;
  shiftKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}
