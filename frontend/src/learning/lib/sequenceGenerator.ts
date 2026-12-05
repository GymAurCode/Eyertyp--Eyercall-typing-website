export const KEYS_PER_ROW = 7;

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * One line of a key drill: six keys from the lesson's allowed set, then a
 * space. The trailing space is deliberate — it is the one character every
 * lesson keeps practising, and it forces the thumbs across every line.
 */
export function generateSequenceRow(allowedKeys: string[]): string[] {
  const keys: string[] = [];
  for (let i = 0; i < KEYS_PER_ROW - 1; i++) {
    keys.push(pickRandom(allowedKeys));
  }
  keys.push(" ");
  return keys;
}
