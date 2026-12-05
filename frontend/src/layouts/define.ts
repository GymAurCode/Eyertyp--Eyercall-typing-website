/**
 * Helpers for writing layout data files.
 *
 * Layout files should read as a table of characters, not as a pile of object
 * literals, so `defineLayout` supplies the repetitive parts (finger from the
 * physical key position, width, status) and normalises the mistakes that are
 * easy to make when hand-editing a table:
 *
 * - `shift` equal to `normal` is dropped. A key whose two layers are the same
 *   character is a copy/paste slip, and registering the character twice would
 *   make `findKeyForChar` report the wrong layer.
 * - An empty string is treated as "not assigned", so a half-finished row is a
 *   visible gap rather than a key that types nothing.
 */

import { fingerForCode } from "./fingers";
import type { LayoutDefinition, LayoutKey, MappingStatus } from "./types";

export interface DefineKeyOptions {
  width?: number;
  status?: MappingStatus;
  modifier?: boolean;
}

/** Builds a key, taking its finger from the physical key position. */
export function defineKey(
  code: string,
  normal: string | null,
  shift: string | null = null,
  options: DefineKeyOptions = {},
): LayoutKey {
  const { finger, hand } = fingerForCode(code);
  const base = options.modifier ? null : (normal || null);

  return {
    code,
    normal: base,
    // Same character on both layers is a data-entry slip, not a real mapping.
    shift: base && shift === base ? null : shift || null,
    finger,
    hand,
    width: options.width ?? 1,
    ...(options.modifier ? { modifier: true } : {}),
    ...(options.status ? { status: options.status } : {}),
  };
}

/** The space bar, which is drawn rather than typed but must still resolve. */
export function defineSpace(width = 6): LayoutKey {
  return {
    code: "Space",
    normal: " ",
    shift: null,
    finger: "Thumb",
    hand: "right",
    width,
    modifier: true,
  };
}

/**
 * Checks a layout before it is exported.
 *
 * Returns human-readable problems rather than throwing, so the layout guide can
 * display them and a data file can be saved in a half-finished state while it
 * is being corrected.
 */
export function inspectLayout(definition: LayoutDefinition): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();

  for (const row of definition.rows) {
    for (const key of row) {
      if (!key.modifier && !key.normal && !key.shift) {
        problems.push(`${key.code} is mapped to nothing`);
      }
      for (const [char, layer] of [
        [key.normal, "normal"],
        [key.shift, "shift"],
      ] as const) {
        if (!char) continue;
        if (char === key.normal && layer === "shift") {
          problems.push(`${key.code}: shift repeats the normal character`);
        }
        if (/^[ً-ْٰ]$/.test(char)) {
          problems.push(
            `${key.code}: "${char}" is a bare combining mark and cannot be typed on its own`,
          );
        }
        const first = seen.get(char);
        const intentionalAlias =
          definition.aliases?.includes(key.code) ||
          (first !== undefined && definition.aliases?.includes(first));
        if (first && first !== key.code && !intentionalAlias) {
          problems.push(`"${char}" is on both ${first} and ${key.code}`);
        } else if (!first) {
          seen.set(char, key.code);
        }
      }
    }
  }

  return problems;
}
