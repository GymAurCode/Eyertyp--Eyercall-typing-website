/**
 * The car registry.
 *
 * ## Every car is a real file
 *
 * The cars are the PNG files the project already ships in `public/simple-cars/`
 * and `public/premium-cars/`. They are photographs of cars seen from directly
 * above, with the front of the car at the top of the frame, and every one of
 * them has a transparent background — so they drop straight onto a track with
 * no plate behind them.
 *
 * The registry is data, not code: adding a car means adding one entry here and
 * never touching the garage, the shop or the track. The unlock rules are the
 * same shape they have always been, so the server can keep mirroring the list.
 *
 * ## The two tiers
 *
 * - **Simple** cars are *earned*. They open by racing: a number of races, a
 *   number of wins, or a speed. They cost nothing.
 * - **Premium** cars are *bought*, with the credits a race pays out. They are
 *   never granted for free, and the shop says what one costs.
 *
 * ## The old skins
 *
 * The registry used to hold ten recoloured SVG silhouettes. Those are gone:
 * the photographs are better, and a single source of truth for "which car is
 * this" is worth more than a recolour table.
 */

/** The two shelves a car can sit on. */
export type CarTier = "simple" | "premium";

export interface UnlockRule {
  /** What the player has to achieve. */
  kind: "races" | "wins" | "wpm";
  threshold: number;
  /** Shown on the locked tile. */
  label: string;
}

export interface CarSkin {
  id: string;
  name: string;
  tier: CarTier;
  /**
   * The PNG, as a path under `public/`.
   *
   * The files have spaces in their names (`car (1).png`), so this is stored
   * unencoded and encoded at render time — see `CarImage`.
   */
  image: string;
  /** The file's own pixel size, so the layout can reserve the right space. */
  width: number;
  height: number;
  /**
   * Credits to buy it.
   *
   * Zero for the simple tier, which is earned by racing rather than bought.
   */
  price: number;
  /** The car's own colour, used for its outline and its premium treatment. */
  accent: string;
  /** Why it is locked, or null when it is available from the start. */
  unlock: UnlockRule | null;
}

/* ── The registry ───────────────────────────────────────────────── */

/*
 * The order matters: it is the order the garage shows the cars in, and the
 * order the bot allocator hands them out. The simple cars come first, in
 * price order, and the premium cars after them.
 */
export const CAR_SKINS: CarSkin[] = [
  /* ── Simple tier ─────────────────────────────────────────────── */
  {
    id: "simple-01",
    name: "Glacier",
    tier: "simple",
    image: "/simple-cars/car (1).png",
    width: 187,
    height: 280,
    price: 0,
    accent: "#6BDDD0",
    unlock: null,
  },
  {
    id: "simple-02",
    name: "Sunburst",
    tier: "simple",
    image: "/simple-cars/car (2).png",
    width: 163,
    height: 267,
    price: 0,
    accent: "#C9C9C9",
    unlock: null,
  },
  {
    id: "simple-03",
    name: "Steel",
    tier: "simple",
    image: "/simple-cars/car (3).png",
    width: 170,
    height: 267,
    price: 0,
    accent: "#A1A1A1",
    unlock: null,
  },
  {
    id: "simple-04",
    name: "Azure",
    tier: "simple",
    image: "/simple-cars/car (4).png",
    width: 142,
    height: 241,
    price: 0,
    accent: "#7B7B7B",
    unlock: null,
  },
  {
    id: "simple-05",
    name: "Scarlet",
    tier: "simple",
    image: "/simple-cars/car (5).png",
    width: 138,
    height: 262,
    price: 0,
    accent: "#686868",
    unlock: { kind: "races", threshold: 3, label: "Complete 3 races" },
  },
  {
    id: "simple-06",
    name: "Lime",
    tier: "simple",
    image: "/simple-cars/car (6).png",
    width: 167,
    height: 267,
    price: 0,
    accent: "#B8B8B8",
    unlock: { kind: "races", threshold: 5, label: "Complete 5 races" },
  },
  {
    id: "simple-07",
    name: "Violet",
    tier: "simple",
    image: "/simple-cars/car (7).png",
    width: 176,
    height: 260,
    price: 0,
    accent: "#727272",
    unlock: { kind: "races", threshold: 8, label: "Complete 8 races" },
  },
  {
    id: "simple-08",
    name: "Ember",
    tier: "simple",
    image: "/simple-cars/car (8).png",
    width: 155,
    height: 258,
    price: 0,
    accent: "#898989",
    unlock: { kind: "races", threshold: 12, label: "Complete 12 races" },
  },
  {
    id: "simple-09",
    name: "Cyan",
    tier: "simple",
    image: "/simple-cars/car (9).png",
    width: 176,
    height: 255,
    price: 0,
    accent: "#43C0B1",
    unlock: { kind: "wins", threshold: 1, label: "Win a race" },
  },
  {
    id: "simple-10",
    name: "Magenta",
    tier: "simple",
    image: "/simple-cars/car (10).png",
    width: 167,
    height: 263,
    price: 0,
    accent: "#717171",
    unlock: { kind: "wins", threshold: 3, label: "Win 3 races" },
  },
  {
    id: "simple-11",
    name: "Graphite",
    tier: "simple",
    image: "/simple-cars/car (11).png",
    width: 171,
    height: 250,
    price: 0,
    accent: "#A1A1A1",
    unlock: { kind: "wins", threshold: 5, label: "Win 5 races" },
  },
  {
    id: "simple-12",
    name: "Amber",
    tier: "simple",
    image: "/simple-cars/car (12).png",
    width: 152,
    height: 260,
    price: 0,
    accent: "#C1C1C1",
    unlock: { kind: "wpm", threshold: 50, label: "Reach 50 WPM" },
  },
  {
    id: "simple-13",
    name: "Indigo",
    tier: "simple",
    image: "/simple-cars/car (13).png",
    width: 141,
    height: 267,
    price: 0,
    accent: "#6F6F6F",
    unlock: { kind: "wpm", threshold: 70, label: "Reach 70 WPM" },
  },
  {
    id: "simple-14",
    name: "Emerald",
    tier: "simple",
    image: "/simple-cars/car (14).png",
    width: 151,
    height: 257,
    price: 0,
    accent: "#43C0B1",
    unlock: { kind: "wpm", threshold: 90, label: "Reach 90 WPM" },
  },
  {
    id: "simple-15",
    name: "Orchid",
    tier: "simple",
    image: "/simple-cars/car (15).png",
    width: 151,
    height: 265,
    price: 0,
    accent: "#999999",
    unlock: { kind: "races", threshold: 25, label: "Complete 25 races" },
  },
  {
    id: "simple-16",
    name: "Sienna",
    tier: "simple",
    image: "/simple-cars/car (16).png",
    width: 161,
    height: 268,
    price: 0,
    accent: "#848484",
    unlock: { kind: "wins", threshold: 10, label: "Win 10 races" },
  },

  /* ── Premium tier ────────────────────────────────────────────── */
  {
    id: "premium-01",
    name: "Platinum",
    tier: "premium",
    image: "/premium-cars/premium-car (1).png",
    width: 147,
    height: 191,
    price: 250,
    accent: "#E7E7E7",
    unlock: null,
  },
  {
    id: "premium-02",
    name: "Mercury",
    tier: "premium",
    image: "/premium-cars/premium-car (2).png",
    width: 127,
    height: 192,
    price: 300,
    accent: "#D4D4D4",
    unlock: null,
  },
  {
    id: "premium-03",
    name: "Sapphire",
    tier: "premium",
    image: "/premium-cars/premium-car (3).png",
    width: 157,
    height: 187,
    price: 400,
    accent: "#43C0B1",
    unlock: null,
  },
  {
    id: "premium-04",
    name: "Ruby",
    tier: "premium",
    image: "/premium-cars/premium-car (4).png",
    width: 145,
    height: 182,
    price: 450,
    accent: "#909090",
    unlock: null,
  },
  {
    id: "premium-05",
    name: "Peridot",
    tier: "premium",
    image: "/premium-cars/premium-car (5).png",
    width: 131,
    height: 198,
    price: 500,
    accent: "#CBCBCB",
    unlock: null,
  },
  {
    id: "premium-06",
    name: "Amethyst",
    tier: "premium",
    image: "/premium-cars/premium-car (6).png",
    width: 132,
    height: 193,
    price: 550,
    accent: "#999999",
    unlock: null,
  },
  {
    id: "premium-07",
    name: "Topaz",
    tier: "premium",
    image: "/premium-cars/premium-car (7).png",
    width: 148,
    height: 186,
    price: 600,
    accent: "#C3C3C3",
    unlock: null,
  },
  {
    id: "premium-08",
    name: "Gunmetal",
    tier: "premium",
    image: "/premium-cars/premium-car (8).png",
    width: 137,
    height: 200,
    price: 650,
    accent: "#A1A1A1",
    unlock: null,
  },
  {
    id: "premium-09",
    name: "Garnet",
    tier: "premium",
    image: "/premium-cars/premium-car (9).png",
    width: 152,
    height: 207,
    price: 700,
    accent: "#3A3A3A",
    unlock: null,
  },
  {
    id: "premium-10",
    name: "Cobalt",
    tier: "premium",
    image: "/premium-cars/premium-car (10).png",
    width: 158,
    height: 200,
    price: 750,
    accent: "#9C9C9C",
    unlock: null,
  },
  {
    id: "premium-11",
    name: "Obsidian",
    tier: "premium",
    image: "/premium-cars/premium-car (11).png",
    width: 167,
    height: 206,
    price: 800,
    accent: "#727272",
    unlock: null,
  },
  {
    id: "premium-12",
    name: "Lazuli",
    tier: "premium",
    image: "/premium-cars/premium-car (12).png",
    width: 145,
    height: 195,
    price: 850,
    accent: "#606060",
    unlock: null,
  },
  {
    id: "premium-13",
    name: "Ametrine",
    tier: "premium",
    image: "/premium-cars/premium-car (13).png",
    width: 142,
    height: 207,
    price: 900,
    accent: "#999999",
    unlock: null,
  },
  {
    id: "premium-14",
    name: "Bordeaux",
    tier: "premium",
    image: "/premium-cars/premium-car (14).png",
    width: 147,
    height: 207,
    price: 950,
    accent: "#333333",
    unlock: null,
  },
  {
    id: "premium-15",
    name: "Silver Mist",
    tier: "premium",
    image: "/premium-cars/premium-car (15).png",
    width: 128,
    height: 202,
    price: 1000,
    accent: "#EFEFEF",
    unlock: null,
  },
  {
    id: "premium-16",
    name: "Abyss",
    tier: "premium",
    image: "/premium-cars/premium-car (16).png",
    width: 137,
    height: 205,
    price: 1100,
    accent: "#4E4E4E",
    unlock: null,
  },
  {
    id: "premium-17",
    name: "Aquamarine",
    tier: "premium",
    image: "/premium-cars/premium-car (17).png",
    width: 151,
    height: 195,
    price: 1200,
    accent: "#43C0B1",
    unlock: null,
  },
  {
    id: "premium-18",
    name: "Cardinal",
    tier: "premium",
    image: "/premium-cars/premium-car (18).png",
    width: 162,
    height: 172,
    price: 1300,
    accent: "#4D4D4D",
    unlock: null,
  },
  {
    id: "premium-19",
    name: "Horizon",
    tier: "premium",
    image: "/premium-cars/premium-car (19).png",
    width: 136,
    height: 197,
    price: 1400,
    accent: "#6BDDD0",
    unlock: null,
  },
  {
    id: "premium-20",
    name: "Gold Leaf",
    tier: "premium",
    image: "/premium-cars/premium-car (20).png",
    width: 150,
    height: 190,
    price: 1600,
    accent: "#DBDBDB",
    unlock: null,
  },
  {
    id: "premium-21",
    name: "Antique",
    tier: "premium",
    image: "/premium-cars/premium-car (21).png",
    width: 155,
    height: 212,
    price: 1800,
    accent: "#626262",
    unlock: null,
  },
  {
    id: "premium-22",
    name: "Rose Quartz",
    tier: "premium",
    image: "/premium-cars/premium-car (22).png",
    width: 137,
    height: 195,
    price: 2000,
    accent: "#B8B8B8",
    unlock: null,
  },
];

export const SKIN_IDS: string[] = CAR_SKINS.map((s) => s.id);

export function getSkin(id: string | null | undefined): CarSkin {
  return CAR_SKINS.find((s) => s.id === id) ?? CAR_SKINS[0];
}

export function getSkinIndex(id: string | null | undefined): number {
  const i = SKIN_IDS.indexOf(String(id));
  return i === -1 ? 0 : i;
}

/** How many cars a new player starts with. */
const FREE = 4;

/**
 * The cars a player has available before earning anything.
 *
 * The starters are the free end of the simple shelf. A premium car is never
 * here: it is bought.
 */
export const STARTER_SKINS: string[] = CAR_SKINS.filter(
  (s) => s.tier === "simple" && !s.unlock,
)
  .slice(0, FREE)
  .map((s) => s.id);

/** Progress the unlock rules are evaluated against. */
export interface UnlockProgress {
  races: number;
  wins: number;
  bestWpm: number;
}

/**
 * True when `progress` satisfies the car's rule.
 *
 * A premium car is never unlocked by racing — it is bought with the credits a
 * race pays out — so it is locked until the shop says otherwise.
 */
export function isUnlocked(skin: CarSkin, progress: UnlockProgress): boolean {
  if (skin.tier === "premium") return false;
  if (!skin.unlock) return true;
  switch (skin.unlock.kind) {
    case "races":
      return progress.races >= skin.unlock.threshold;
    case "wins":
      return progress.wins >= skin.unlock.threshold;
    case "wpm":
      return progress.bestWpm >= skin.unlock.threshold;
    default:
      return false;
  }
}

/** Every car id the player has access to. */
export function unlockedSkins(progress: UnlockProgress): string[] {
  return CAR_SKINS.filter((s) => isUnlocked(s, progress)).map((s) => s.id);
}

/**
 * Picks a car nobody else in the room has.
 *
 * Used by the server so two players never drive identical cars, and by the bot
 * allocator. Falls back to any unused car, then to a stable per-player pick,
 * because with 8 players and 38 cars a collision-free assignment always exists
 * but the fallback keeps the function total.
 */
export function pickFreeSkin(taken: string[], seed = 0): string {
  const used = new Set(taken);
  const free = SKIN_IDS.filter((id) => !used.has(id));
  if (free.length) return free[seed % free.length];
  return SKIN_IDS[seed % SKIN_IDS.length];
}
