/**
 * Typing Bubble Trouble — the words, and the four tutorial cards.
 *
 * Both lists are verbatim from the original game. The word lists are keyed by
 * word length, which is also how a bubble's size decides its word: a size 0
 * bubble carries a three-letter word, a size 2 bubble a five-letter one.
 */

/** Words by length. */
export const WORDS: Record<number, string[]> = {
  3: "cat dog sun map key pen car bus cup hat run sky box fan jam leg net pie rug zip".split(
    " ",
  ),
  4: "fish tree book moon star game fire blue ship road wind jump gold rain cake lamp bird farm snow kite".split(
    " ",
  ),
  5: "apple tiger river cloud plant space dream green happy music light ocean smile world horse pizza fruit".split(
    " ",
  ),
};

/**
 * The tutorial, verbatim from the original game: a heading and a paragraph per
 * card, four cards in all.
 */
export const TUTORIAL: [string, string][] = [
  [
    "How to play",
    "Green bubbles bounce around the screen, and every bubble has a word written on it.",
  ],
  [
    "Start typing!",
    "Press the first letter of a word on a bubble — the bubble locks on with a bright outline. Then type the rest of the letters. A wrong key costs you 15 points!",
  ],
  [
    "Chain and split",
    "Once you finish the word, the chain fires. The bubble pops into two smaller bubbles with shorter words.",
  ],
  [
    "Be careful",
    "If a bubble touches you, you lose 1 life (3 in total). The game is SLOW until 1000 points — use this time to practice. At 1000 points the REAL game begins!",
  ],
];
