import type { EnemyType } from "./types";

/**
 * Paragraphs, and the rule that turns one into a number of enemies.
 *
 * The rule lives here rather than in the engine so it can be read, adjusted and
 * — importantly — unit tested on its own. It is the single source of truth for
 * "how many hostiles does this paragraph contain", and both the engine and the
 * HUD read the same function, so the counter can never disagree with the field.
 */

export const PARAGRAPHS: readonly string[] = [
  "The quick brown fox jumps over the lazy dog. A wizard's job is to vex chumps quickly in fog. Watch Jeopardy, Alex Trebek's fun TV quiz game.",
  "Pack my box with five dozen liquor jugs. How vexingly quick daft zebras jump! The five boxing wizards jump quickly.",
  "Sphinx of black quartz, judge my vow. Two driven jocks help fax my big quiz. The quick brown fox jumps over the lazy dog.",
  "Jackdaws love my big sphinx of quartz. Crazy Frederick bought many very exquisite opal jewels. We promptly judged antique ivory buckles for the next prize.",
  "A mad boxer shot a quick, gloved jab to the jaw of his dizzy opponent. The job requires extra pluck and zeal from every young wage earner.",
  "Jaded zombies acted quaintly but kept driving their oxen forward. The quick brown fox jumps over the lazy dog near the bank of the river.",
  "Pack my box with five dozen liquor jugs. How vexingly quick daft zebras jump! The five boxing wizards jump quickly southward.",
  "Crazy Frederick bought many very exquisite opal jewels. We promptly judged antique ivory buckles for the next prize worth six million dollars.",
  "A wizard's job is to vex chumps quickly in fog. Watch Jeopardy, Alex Trebek's fun TV quiz game show on television every weekday evening.",
  "The five boxing wizards jumped quickly over the lazy dog. Jackdaws love my big sphinx of quartz when the moon is full and bright at night.",
  "We promptly judged antique ivory buckles for the next prize. A mad boxer shot a quick gloved jab to the jaw of his dizzy opponent across the ring.",
  "Jaded zombies acted quaintly but kept driving their oxen forward through the snow. The job requires extra pluck and zeal from every young wage earner in the company.",
  "The quick brown fox jumps over the lazy dog near the bank of the river in the early morning light of dawn. Birds are singing their sweet melodies in the tall oak trees.",
  "Pack my box with five dozen liquor jugs and place them carefully on the shelf. How vexingly quick daft zebras jump over the wooden fence in the farmer's field.",
  "Crazy Frederick bought many very exquisite opal jewels from the antique shop on the corner of fifth avenue and broadway in the heart of the city.",
];

/**
 * The paragraph → enemy mapping.
 *
 * `wordsPerEnemy: 5` gives exactly the worked examples in the brief: a 25-word
 * paragraph brings 5 enemies, 30 brings 6, 40 brings 8. The bounds stop a very
 * short paragraph from being a walkover and a long one from being a wall.
 */
export const ENEMY_RULES = {
  wordsPerEnemy: 5,
  minEnemies: 3,
  maxEnemies: 12,
} as const;

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
}

/** How many enemies a paragraph contains. Pure, total, and unit tested. */
export function enemiesForParagraph(text: string): number {
  const words = countWords(text);
  if (words === 0) return ENEMY_RULES.minEnemies;
  const raw = Math.round(words / ENEMY_RULES.wordsPerEnemy);
  return Math.min(ENEMY_RULES.maxEnemies, Math.max(ENEMY_RULES.minEnemies, raw));
}

/**
 * How the roster is composed for an encounter.
 *
 * `count` comes from the paragraph; this decides *which* enemies those are, so
 * later encounters bring faster and tougher opposition without the paragraph
 * having to change. Heavies cannot appear in the first two encounters, which is
 * what keeps the opening fight learnable.
 */
export function rosterFor(count: number, encounter: number): EnemyType[] {
  let heavies = encounter >= 3 ? Math.floor(count / 5) : 0;
  let fast = encounter >= 2 ? Math.floor(count / 3) : 0;
  const roster: EnemyType[] = [];

  for (let i = 0; i < count; i++) {
    if (i % 5 === 4 && heavies > 0) {
      roster.push("heavy");
      heavies--;
    } else if (i % 3 === 2 && fast > 0) {
      roster.push("fast");
      fast--;
    } else {
      roster.push("basic");
    }
  }
  return roster;
}

/**
 * A paragraph, preferring one not used recently so two encounters in a row do
 * not repeat.
 */
export function pickParagraph(used: readonly string[] = []): string {
  const fresh = PARAGRAPHS.filter((p) => !used.includes(p));
  const pool = fresh.length > 0 ? fresh : PARAGRAPHS;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Difficulty ramps gently so encounter 30 is hard but not unfair.
 */
export function difficultyFor(encounter: number): number {
  return 1 + Math.min(1.6, (encounter - 1) * 0.14);
}

/**
 * Picks the paragraph for an encounter, from a band that widens with it.
 *
 * The pool above is ordered short → long and split into thirds, so early
 * encounters hand out the shorter paragraphs and later ones the longer ones.
 * Without this, a run would alternate between a 25-word and a 45-word paragraph
 * and the roster size would jump around for no reason the player could see.
 */
export function pickParagraphFor(encounter: number, used: readonly string[] = []): string {
  const third = Math.ceil(PARAGRAPHS.length / 3);
  const bandIndex = encounter <= 3 ? 0 : encounter <= 6 ? 1 : 2;
  const band = PARAGRAPHS.slice(bandIndex * third, (bandIndex + 1) * third);

  const fresh = band.filter((p) => !used.includes(p));
  const pool = fresh.length > 0 ? fresh : band.length > 0 ? band : PARAGRAPHS;
  return pool[Math.floor(Math.random() * pool.length)];
}