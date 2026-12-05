export type GameStatus = "available" | "coming_soon";

export type GameCategory = "action" | "reflex" | "strategy" | "challenge";

/**
 * Cover art for a game card.
 *
 * The files live in `public/games/art/` rather than in `src/assets/` on purpose:
 * a URL the browser requests directly is cached by path, survives a rebuild
 * without a new fingerprint, and can be pointed at from anywhere — including the
 * game's own shell — without pulling the module graph. Each one is a hand-authored
 * SVG of a few kilobytes, so there is no raster size to optimise: it costs the
 * same at 120px wide as it does at 1600px.
 */
export interface GameArtwork {
  /** Path relative to the site root. */
  src: string;
  /**
   * Which part of the frame survives the card's crop. The defaults are centred;
   * only the frames with a subject off-centre need to say so.
   */
  objectPosition?: string;
}

export interface GameDefinition {
  id: string;
  name: string;
  description: string;
  route: string;
  status: GameStatus;
  category: GameCategory;
  /**
   * Real cover art, cropped to the card's frame with `object-fit: cover`.
   *
   * Every game has one. A card without art reads as a placeholder, and seven
   * placeholders is what made the old grid look unfinished.
   */
  artwork: GameArtwork;
  /**
   * Painted *behind* the artwork rather than beside it, so a file that 404s or
   * fails to decode degrades to a tinted tile instead of a broken-image icon.
   */
  previewGradient: string;
  /** Renders first on the games grid and carries a small badge. */
  featured?: boolean;
}

/**
 * `label` is what the filter says; `short` is what a card has room for.
 *
 * A card footer is one 11px line next to a score, so "Typing Strategy" does not
 * fit next to it and "Strategy" does. Both come from here rather than from the
 * card, so the two places cannot disagree about what a category is called.
 */
export const GAME_CATEGORIES: { key: GameCategory; label: string; short: string }[] = [
  { key: "action", label: "Typing Action", short: "Action" },
  { key: "reflex", label: "Typing Reflex", short: "Reflex" },
  { key: "strategy", label: "Typing Strategy", short: "Strategy" },
  { key: "challenge", label: "Typing Challenge", short: "Challenge" },
];

const CATEGORY_SHORT = new Map(GAME_CATEGORIES.map((c) => [c.key, c.short]));

/** The compact category name a card prints. */
export function categoryShort(category: GameCategory): string {
  return CATEGORY_SHORT.get(category) ?? category;
}

export const GAMES: GameDefinition[] = [
  {
    id: "car-race",
    name: "Type Racer Cars",
    description: "Race your car by typing. Bot opponents, friends and random players.",
    route: "/games/car-race",
    status: "available",
    category: "action",
    artwork: { src: "/games/art/type-racer-cars.jpg" },
    previewGradient: "linear-gradient(150deg, #1D1D21, #0B0B0D)",
    featured: true,
  },
  {
    id: "stick-rush",
    name: "Stick Rush",
    description: "Type the words before the approaching enemies reach you.",
    route: "/games/stick-rush",
    status: "available",
    category: "action",
    artwork: { src: "/games/art/stick-rush.jpg" },
    previewGradient: "linear-gradient(150deg, #252529, #101012)",
  },
  {
    id: "3d-combat",
    name: "3D Combat",
    description: "3D third-person typing combat. Type to shoot, dodge enemy attacks.",
    route: "/games/3d-combat",
    status: "available",
    category: "action",
    artwork: { src: "/games/art/3d-combat.jpg" },
    previewGradient: "linear-gradient(150deg, #202024, #0C0C0E)",
  },
  {
    id: "tactical-type-3d",
    name: "Tactical Type 3D",
    description:
      "Third-person tactical shooter where every shot is a word. Type to lock, roll to dodge, clear five theatres.",
    route: "/games/tactical-type-3d",
    status: "available",
    category: "action",
    artwork: { src: "/games/art/tactical-type-3d.jpg" },
    previewGradient: "linear-gradient(150deg, #1A1A1E, #09090B)",
    featured: true,
  },
  {
    id: "typing-cricket",
    name: "Typing Cricket",
    description: "Type three words a ball, bat or bowl, and chase the target.",
    route: "/games/typing-cricket",
    status: "available",
    category: "action",
    artwork: { src: "/games/art/typing-cricket.jpg" },
    previewGradient: "linear-gradient(150deg, #222226, #0E0E10)",
  },
  {
    id: "bubble-trouble",
    name: "Typing Bubble Trouble",
    description:
      "Type the word on a bubble to fire the chain and pop it. Every bubble splits in two.",
    route: "/games/bubble-trouble",
    status: "available",
    category: "reflex",
    artwork: { src: "/games/art/bubble-trouble.jpg" },
    previewGradient: "linear-gradient(150deg, #2A2A2F, #121214)",
  },
  {
    id: "balloon-pop",
    name: "Balloon Pop",
    description: "Balloons rise with words. Type each one to pop it before it escapes the top.",
    route: "/games/balloon-pop",
    status: "available",
    category: "reflex",
    artwork: { src: "/games/art/balloon-pop.png" },
    previewGradient: "linear-gradient(150deg, #1F1F23, #0D0D0F)",
  },
  {
    id: "word-stack",
    name: "Word Stack",
    description: "Falling words pile up in columns. Type them to clear the stack before any column overflows.",
    route: "/games/word-stack",
    status: "available",
    category: "strategy",
    artwork: { src: "/games/art/word-stack.png" },
    previewGradient: "linear-gradient(150deg, #26262B, #111113)",
  },
  {
    id: "cipher-breaker",
    name: "Cipher Breaker",
    description: "Each word is Caesar-shifted along the alphabet. Decode it and type the real word before the timer runs out.",
    route: "/games/cipher-breaker",
    status: "available",
    category: "challenge",
    artwork: { src: "/games/art/cipher-breaker.png" },
    previewGradient: "linear-gradient(150deg, #1C1C20, #0A0A0C)",
  },
];

/** Featured games first, then the rest in their declared order. */
export function getOrderedGames(category?: GameCategory): GameDefinition[] {
  const list = category ? GAMES.filter((g) => g.category === category) : GAMES;
  return [...list].sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false));
}

export function getGameById(id: string): GameDefinition | undefined {
  return GAMES.find((g) => g.id === id);
}

export function getGamesByCategory(category: GameCategory): GameDefinition[] {
  return GAMES.filter((g) => g.category === category);
}