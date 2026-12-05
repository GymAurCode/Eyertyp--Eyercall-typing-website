import { TypingEngine } from "../../engine/typingEngine";

export interface WordsHistoryEntry {
  /** The word as it appeared in the test text. */
  word: string;
  /** Whether every character of the word was typed correctly. */
  correct: boolean;
  /** Fraction of characters typed correctly, 0..1. */
  accuracy: number;
  /** True when the word contains at least one wrong character. */
  hadError: boolean;
}

/**
 * Replays the keystroke log against the expected text to work out which words
 * were typed correctly.
 *
 * The engine already implements the exact replay rules the server uses, so
 * deriving this from the same log keeps the words list consistent with the
 * score the user just saw.
 */
export function buildWordsHistory(
  text: string,
  engine: TypingEngine | null,
): WordsHistoryEntry[] {
  if (!engine || text.length === 0) return [];

  // Re-run the replay to recover which character positions were wrong.
  const replay = new TypingEngine(text, {
    stopOnError: engine.stopOnError,
  });

  for (const event of engine.events) {
    replay.handleKey(event.k, event.t, event.ms);
  }

  const wrong = replay.wrongIndices();
  const words = text.split(" ");

  // Walk the text once, tracking the character index at each word boundary.
  let cursor = 0;
  return words.map((word) => {
    const start = cursor;
    const end = start + word.length;
    cursor = end + 1; // +1 for the separator

    let correctChars = 0;
    for (let i = start; i < end; i++) {
      if (!wrong.has(i)) correctChars += 1;
    }

    const accuracy = word.length === 0 ? 1 : correctChars / word.length;

    return {
      word,
      correct: accuracy === 1,
      accuracy,
      hadError: accuracy < 1,
    };
  });
}
