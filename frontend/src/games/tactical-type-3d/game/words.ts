import type { WordTier } from "./types";
import type { RNG } from "./rng";

/*
 * Mission vocabulary. Deliberately military-flavoured, all uppercase, no
 * spaces and no punctuation: every character is a single keyboard press, so a
 * completed word can fire without an Enter. Length is the difficulty dial.
 */
const WORDS: Record<WordTier, readonly string[]> = {
  0: [
    "IRON", "RAID", "DUST", "HAZE", "UNIT", "FIRE", "WOLF", "BOLT",
    "RUSH", "GRID", "LOCK", "HUNT", "ZONE", "CORE", "EDGE", "WIRE",
    "MAST", "FLUX", "TEAM", "KILO", "TANGO", "SABER", "VALOR", "AMBER",
    "EMBER", "STORM", "BRAVO", "RANGE", "RELAY", "NIGHT", "SABLE", "VIGIL",
    "ONSET", "RIFLE", "SPEAR", "TITAN", "SHADOW", "RECON", "FORGE", "GHOST",
    "LANCE", "PRISM", "TALON", "CIPHER", "DRIFT", "SCOUT", "PULSE", "STRIKE",
  ],
  1: [
    "SHADOW", "SENTRY", "MORTAR", "AMBUSH", "CONVOY", "RECOIL", "BUNKER",
    "TACTIC", "SECTOR", "VECTOR", "FALCON", "RAPTOR", "SIERRA", "PATROL",
    "SPECTRE", "PHANTOM", "ASSAULT", "DEFENSE", "HAVOC", "LONGBOW", "THUNDER",
    "MARKSMAN", "GARRISON", "SENTINEL", "BLACKOUT", "DETONATE", "OVERWATCH",
    "PERIMETER", "BARRICADE", "NIGHTFALL", "AIRSTRIKE", "ARTILLERY", "ESCORT",
    "WARLORD", "TRIAGE", "BULLDOG", "HORNET", "JACKAL", "VULTURE", "MARAUDER",
  ],
  2: [
    "OVERWATCH", "PERIMETER", "BARRICADE", "NIGHTFALL", "ARTILLERY",
    "SENTINEL", "BLACKOUT", "DETONATE", "MARKSMAN", "GARRISON", "AIRSTRIKE",
    "VANGUARD", "WARFIGHTER", "DEMOLITION", "INTERCEPTOR", "SUPPRESSION",
    "BOMBARDMENT", "DEVASTATION", "OPERATIONAL", "STRATEGIC", "EXTRACTION",
    "LONGBOW", "PHANTOM", "SPECTRE", "MARAUDER", "FIREBASE", "FRONTLINE",
    "IRONCLAD", "WATCHDOG", "SANDSTORM", "DEADLOCK", "CROSSFIRE", "BULLDOZER",
  ],
  3: [
    "SUPPRESSION", "EXTRACTION", "INTERCEPTOR", "BOMBARDMENT", "DEVASTATION",
    "OPERATIONAL", "DEMOLITION", "WARFIGHTER", "FRONTLINE", "IRONCLAD",
    "SANDSTORM", "CROSSFIRE", "BULLDOZER", "OBLITERATION", "TERRITORIAL",
    "HEADQUARTERS", "FORTIFICATION", "COUNTERATTACK", "MALFUNCTION",
    "NIGHTINGALE", "THUNDERHEAD", "OVERWHELMING", "STRATOSPHERE",
  ],
};

const TIER_LENGTHS: Record<WordTier, [number, number]> = {
  0: [4, 6],
  1: [5, 8],
  2: [7, 10],
  3: [8, 12],
};

/**
 * Pick a word whose first letter is not already live.
 *
 * The first letter is the targeting gesture: while the player is not locked,
 * pressing a letter locks the one enemy whose word starts with it. Two live
 * words beginning with the same letter would make that gesture ambiguous, so
 * the spawner refuses them. The fallback (all letters taken) can only happen
 * with an unusually crowded wave, and is still deterministic.
 */
export function chooseWord(
  tier: WordTier,
  usedFirstLetters: Set<string>,
  rng: RNG,
): string {
  const pool = WORDS[tier];
  const [minLen, maxLen] = TIER_LENGTHS[tier];
  const inRange = pool.filter((w) => w.length >= minLen && w.length <= maxLen);
  const candidates = inRange.length >= 8 ? inRange : pool;
  const available = candidates.filter((w) => !usedFirstLetters.has(w[0]));
  const source = available.length > 0 ? available : candidates;
  return rng.pick(source);
}

/** Every word in the mission vocabulary, for a loading-screen flourish. */
export const VOCABULARY = WORDS;

export function wordTierForLevel(levelId: number, waveIndex: number): WordTier {
  const base = Math.min(3, Math.max(0, levelId - 1)) as WordTier;
  if (waveIndex >= 3 && base < 3) return (base + 1) as WordTier;
  return base;
}
