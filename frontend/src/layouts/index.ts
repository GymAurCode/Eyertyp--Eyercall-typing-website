/**
 * Layout registry.
 *
 * Adding a keyboard layout means: write one file exporting a `LayoutDefinition`,
 * add it to `LAYOUTS`, and nothing else. The settings dropdown, the test
 * toolbar, the on-screen keyboard and the layout guide all read from here.
 */

import { KeyboardLayout } from "./resolve";
import { urduPhoneticLayout } from "./urduPhonetic";
import { urduStandardLayout } from "./urduStandard";
import type { LayoutDefinition, LayoutOptions } from "./types";

export const LAYOUTS: LayoutDefinition[] = [
  urduStandardLayout,
  urduPhoneticLayout,
];

export const LAYOUT_IDS = LAYOUTS.map((l) => l.id);

export const DEFAULT_LAYOUT_ID = urduPhoneticLayout.id;

export function getLayoutDefinition(id: string): LayoutDefinition {
  return LAYOUTS.find((l) => l.id === id) ?? urduPhoneticLayout;
}

const cache = new Map<string, KeyboardLayout>();

/**
 * A ready-to-use layout instance.
 *
 * Instances are cached because building one walks every key and builds the
 * character lookup index. The cache is keyed on id + digit mode, so switching
 * between "ASCII digits" and "Urdu digits" does not rebuild anything, and
 * switching layouts back and forth is free.
 */
export function getLayout(id: string, options: LayoutOptions): KeyboardLayout {
  const cacheKey = `${id}:${options.urduDigits ? "urdu" : "ascii"}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const layout = new KeyboardLayout(getLayoutDefinition(id), options);
  cache.set(cacheKey, layout);
  return layout;
}

/** Clears the cache. Test-only. */
export function resetLayoutCache(): void {
  cache.clear();
}

export { KeyboardLayout } from "./resolve";
export { fingerForCode, FINGER_ORDER, shiftForHand } from "./fingers";
export type {
  FingerName,
  Hand,
  KeyEventLike,
  KeySource,
  LayoutDefinition,
  LayoutKey,
  LayoutOptions,
  LayoutRow,
  MappingStatus,
  ResolvedKey,
} from "./types";
export { normalizeLoose, isArabicScript, isLatinScript } from "./resolve";
