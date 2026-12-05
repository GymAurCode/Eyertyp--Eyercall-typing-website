/**
 * Urdu phonetic key-sequence generator for KeyDrill exercises.
 *
 * A tile is an ASCII sequence rather than a single key, so the drill can teach
 * combinations (`sh` → ش) as naturally as single letters (`a` → ا). The learner
 * types the whole sequence and the tile completes once it matches.
 *
 * When the exercise has Urdu content, the row is drawn from the characters the
 * lesson actually teaches. That keeps Lesson 1 on the home row instead of
 * introducing combinations before they are explained.
 */

import { isUrduChar } from "../../lib/urduText";
import { shortestSequenceFor } from "../../lib/urduPhonetic";

export const KEYS_PER_ROW = 7;

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Content characters → their easiest phonetic sequence. */
function sequencesFromContent(content: string): string[] {
  const sequences: string[] = [];
  for (const char of Array.from(content)) {
    if (char === " " || !isUrduChar(char)) continue;
    const sequence = shortestSequenceFor(char);
    if (sequence) sequences.push(sequence);
  }
  return sequences;
}

/** Fallback pool: every allowed key plus combinations that start with one. */
function sequencesFromKeys(allowedKeys: string[]): string[] {
  const allowed = new Set(allowedKeys.filter((key) => key.length > 0));
  const sequences = new Set<string>();

  for (const key of allowed) {
    if (key !== " ") sequences.add(key);
  }

  return [...sequences];
}

export function generateUrduSequenceRow(
  allowedKeys: string[],
  content = "",
): string[] {
  const fromContent = sequencesFromContent(content);
  const pool = fromContent.length > 0 ? fromContent : sequencesFromKeys(allowedKeys);
  const keys: string[] = [];
  for (let i = 0; i < KEYS_PER_ROW - 1; i++) {
    keys.push(pool.length > 0 ? pickRandom(pool) : " ");
  }
  keys.push(" ");
  return keys;
}
