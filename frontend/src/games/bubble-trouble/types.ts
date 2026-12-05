/**
 * Typing Bubble Trouble — shared types.
 *
 * The game is played inside a fixed 900 × 520 coordinate system, whatever the
 * canvas is actually sized to on screen. Everything below is expressed in
 * those logical units; the renderer is the only place that knows about
 * device-pixel ratios.
 */

/** The three bubble sizes, smallest first. Index into `BUBBLE_SIZES`. */
export type BubbleSize = 0 | 1 | 2;

/** One bubble size: how big it is, what word it carries, what it is worth. */
export interface BubbleSpec {
  /** Radius, in logical units. */
  r: number;
  /** Number of letters in the word written on the bubble. */
  len: number;
  /** Bounce height, in logical units. */
  h: number;
  /** Points for popping one, before the level multiplier. */
  pts: number;
}

/**
 * The bubble table, verbatim from the original game.
 *
 * The order matters: a bubble of size *n* splits into two of size *n - 1*, so
 * the smallest one cannot split at all.
 */
export const BUBBLE_SIZES: BubbleSpec[] = [
  { r: 18, len: 3, h: 130, pts: 30 },
  { r: 30, len: 4, h: 200, pts: 20 },
  { r: 44, len: 5, h: 270, pts: 10 },
];

/**
 * One bubble colour: the lit top-left of the sphere and its shaded edge.
 *
 * The palette reserves near-white for the bubble the player is typing, so no
 * bubble fill can be confused with the target highlight. It also stays away
 * from the background luminance so every bubble reads wherever it is.
 */
export interface BubbleColor {
  /** The lit side of the bubble. */
  light: string;
  /** The shaded rim. */
  dark: string;
}

/**
 * The colours a bubble can be painted in: a neutral luminance ladder with one
 * teal step. Distinct lightness keeps the active bubble's near-white letters
 * readable without introducing a second accent hue.
 */
export const BUBBLE_COLORS: BubbleColor[] = [
  { light: "#D5D5D5", dark: "#757575" },
  { light: "#A5A5A5", dark: "#3A3A3A" },
  { light: "#6BDDD0", dark: "#2F9C90" },
  { light: "#AFAFAF", dark: "#303030" },
  { light: "#A8A8A8", dark: "#303030" },
  { light: "#8B8B8B", dark: "#3C3C3C" },
];

/** A bubble in flight. */
export interface Bubble {
  /** Index into `BUBBLE_SIZES`. */
  size: number;
  /** Radius, copied from the spec so the hot loop does not index it again. */
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The word written on the bubble. */
  word: string;
  /** How many letters of `word` have been typed so far. */
  typed: number;
  /** Which colour the bubble is painted in — an index into `BUBBLE_COLORS`. */
  color: number;
}

/** The chain, flying from the player up towards a bubble. */
export interface Rope {
  x: number;
  /** The top of the chain; it climbs towards the ceiling. */
  top: number;
}

/** A score/damage number that drifts upwards and fades out. */
export interface FloatingText {
  x: number;
  y: number;
  /** Frames alive. */
  t: number;
  /** The text itself, e.g. "+30" or "-15". */
  s: string;
  /** Colour. */
  c: string;
}

/**
 * Where the game is.
 *
 * `menu` → `tutorial` → `play` ⇄ `pause` → `over` → `play`.
 */
export type GamePhase = "menu" | "tutorial" | "play" | "pause" | "over";

/**
 * What the React layer needs to know about the engine.
 *
 * Deliberately small: the canvas is redrawn every frame from the engine's
 * live objects, so only the things that live *outside* the canvas — the
 * overlay, the score in the header — need to travel through React state.
 */
export interface EngineSnapshot {
  phase: GamePhase;
  score: number;
  lives: number;
  level: number;
  /** True once the score has passed 1,000 and the slow practice is over. */
  real: boolean;
  /** Which tutorial card is showing, 0-based. */
  tutorialStep: number;
}
