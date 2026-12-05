/**
 * Bot simulation for car races — SHARED between the Node server and the browser.
 *
 * This file is imported by:
 *   - `server/src/socket.js`      (runs bots for friends and random rooms)
 *   - `frontend/src/games/car-race/useSoloRace.ts` (offline fallback)
 *
 * The frontend reaches it through the `@shared` alias in vite.config.ts, so both
 * sides execute the *same bytes*. A solo bot and an online bot therefore behave
 * identically, which is what stops "offline is easier" from being a real
 * exploit.
 *
 * Constraints:
 *   - No imports at all. It must run in both a Node process and a browser bundle
 *     with zero interop.
 *   - No `Date.now()` or `Math.random()` inside the step: both are injected, so
 *     a race is reproducible from its seed. That matters for the offline
 *     fallback, where the server cannot arbitrate anything.
 */

/* ── Names ────────────────────────────────────────────────────── */

/**
 * Deliberately generic handles. Names like "SpeedyAli" are a small, honest
 * signal that a racer is a bot; the UI also shows a BOT badge, and this list is
 * where that decision starts.
 */
export const BOT_NAMES = [
  "SpeedyAli",
  "NitroNeha",
  "TurboTariq",
  "RoadRunner",
  "GearheadGus",
  "PixelPriya",
  "DriftDani",
  "TurboHassan",
  "ApexAmir",
  "SlipstreamSana",
  "RedlineRavi",
  "AsphaltAyesha",
  "OvertakeOmar",
  "KerbKhadija",
  "BoostBilal",
  "MotorMaya",
];

/* ── Difficulty ───────────────────────────────────────────────── */

export const DIFFICULTIES = {
  easy: { id: "easy", label: "Easy", wpm: 25, errorRate: 0.012 },
  medium: { id: "medium", label: "Medium", wpm: 45, errorRate: 0.022 },
  hard: { id: "hard", label: "Hard", wpm: 70, errorRate: 0.032 },
  insane: { id: "insane", label: "Insane", wpm: 100, errorRate: 0.05 },
  /** Resolved against the player's own history before it reaches a bot. */
  match: { id: "match", label: "Match my average", wpm: 0, errorRate: 0.022 },
};

/** Clamped so "match" against a 5 WPM history is not a walkover. */
export const MIN_BOT_WPM = 15;
export const MAX_BOT_WPM = 160;

/* ── Random ───────────────────────────────────────────────────── */

/** Mulberry32. Small, fast, and identical in both runtimes. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Tuning ───────────────────────────────────────────────────── */

/**
 * Per-second speed multiplier bounds, as a fraction of the target WPM.
 *
 * The random walk below moves within these, which is what stops a bot typing at
 * a flat 45 WPM — an obviously synthetic cadence.
 */
const SPEED_JITTER = 0.12;

/** Probability per second of a burst, and how long it lasts. */
const BURST_CHANCE = 0.07;
const BURST_SECONDS_MIN = 1;
const BURST_SECONDS_MAX = 3;
const BURST_GAIN = 1.35;

/** Probability per second of a typo-recovery pause. */
const PAUSE_CHANCE = 0.09;
const PAUSE_SECONDS_MIN = 1;
const PAUSE_SECONDS_MAX = 2;

/** How many wrong characters a pause costs. */
const PAUSE_TYPOS_MIN = 1;
const PAUSE_TYPOS_MAX = 3;

/* ── Bot ──────────────────────────────────────────────────────── */

/**
 * @typedef {object} BotState
 * @property {string} id
 * @property {string} nickname
 * @property {string} skin          Car skin id.
 * @property {boolean} isBot
 * @property {number} targetWpm
 * @property {number} currentWpm    Speed for the second in progress.
 * @property {number} charsPerSec   Derived from currentWpm.
 * @property {number} correctChars  Correct characters committed.
 * @property {number} typedChars    All committed keystrokes, right and wrong.
 * @property {number} errors
 * @property {boolean} finished
 * @property {number} finishedAtMs  Race-relative ms, matching the server's clock.
 * @property {number} errorRate     Chance per character of a typo.
 * @property {boolean} stopOnError  "letter" makes a typo cost a moment.
 * @property {Map<string, number>} keyErrors  Expected characters missed most.
 */

/**
 * Creates a bot.
 *
 * @param {object} opts
 * @param {string} opts.id
 * @param {number} opts.targetWpm
 * @param {string[]} opts.freeSkins  Skins not already taken in the room.
 * @param {() => number} opts.random  Injected RNG in [0, 1).
 * @param {string} [opts.nickname]
 * @param {number} [opts.errorRate]   Per-character typo chance.
 * @param {boolean} [opts.stopOnError]
 * @returns {BotState}
 */
export function createBot(opts) {
  const random = opts.random;
  const skin = opts.freeSkins.length
    ? opts.freeSkins[Math.floor(random() * opts.freeSkins.length)]
    : "classic";

  const targetWpm = clampWpm(opts.targetWpm);

  return {
    id: opts.id,
    nickname: opts.nickname ?? pickName(random, opts.takenNames ?? []),
    skin,
    isBot: true,
    targetWpm,
    currentWpm: targetWpm,
    charsPerSec: (targetWpm / 60) * 5,
    correctChars: 0,
    typedChars: 0,
    errors: 0,
    finished: false,
    finishedAtMs: 0,
    errorRate: opts.errorRate ?? DIFFICULTIES.medium.errorRate,
    stopOnError: opts.stopOnError === "letter",
    keyErrors: new Map(),
    // Internal, not part of the public shape.
    _burstRemaining: 0,
    _pauseRemaining: 0,
    _pauseTypos: 0,
    _carry: 0,
  };
}

/**
 * Advances a bot by `dtMs` of race time.
 *
 * Mutates in place and returns the same object: callers hold the bot inside a
 * room's player map, and allocating a new object per tick for eight bots at 10Hz
 * would be pure garbage-collector pressure.
 *
 * @param {BotState} bot
 * @param {number} dtMs          Race time elapsed since the last step.
 * @param {number} elapsedMs     Total race time, used for the finish stamp.
 * @param {number} totalChars    Length of the shared text.
 * @param {() => number} random
 * @param {{text?: string}} [opts]  `text` enables per-key error statistics.
 * @returns {BotState}
 */
export function stepBot(bot, dtMs, elapsedMs, totalChars, random, opts = {}) {
  if (bot.finished || dtMs <= 0) return bot;

  /* ── Speed model ── */
  const jitter = (random() * 2 - 1) * SPEED_JITTER;
  let target = bot.targetWpm * (1 + jitter);

  if (bot._pauseRemaining > 0) {
    bot._pauseRemaining -= 1;
    target *= 0.12; // still crawling: fixing a typo
  } else {
    if (random() < BURST_CHANCE) {
      bot._burstRemaining =
        BURST_SECONDS_MIN +
        Math.floor(random() * (BURST_SECONDS_MAX - BURST_SECONDS_MIN + 1));
    }
    if (bot._pauseRemaining === 0 && random() < PAUSE_CHANCE) {
      bot._pauseRemaining =
        PAUSE_SECONDS_MIN +
        Math.floor(random() * (PAUSE_SECONDS_MAX - PAUSE_SECONDS_MIN + 1));
      bot._pauseTypos =
        PAUSE_TYPOS_MIN +
        Math.floor(random() * (PAUSE_TYPOS_MAX - PAUSE_TYPOS_MIN + 1));
    }
  }

  if (bot._burstRemaining > 0) {
    bot._burstRemaining -= 1;
    target *= BURST_GAIN;
  }

  // Smoothed toward the target, so the speed never snaps between seconds.
  bot.currentWpm = clampWpm(bot.currentWpm * 0.6 + target * 0.4);

  /* ── Advance the cursor ── */
  bot.charsPerSec = (bot.currentWpm / 60) * 5;

  // Carried so a slow bot's fractional progress is not truncated every tick.
  bot._carry += (bot.charsPerSec * dtMs) / 1000;

  let steps = Math.floor(bot._carry);
  if (steps <= 0) return bot;
  bot._carry -= steps;

  const text = opts.text;

  /*
   * A stray typo, independent of the deliberate pauses below.
   *
   * Rolled per character rather than per tick so the rate means the same thing
   * whatever the bot's speed: a 100 WPM bot and a 25 WPM bot make proportionally
   * the same number of mistakes per character typed.
   */
  if (bot.errorRate > 0 && text) {
    for (let i = 0; i < steps; i += 1) {
      if (random() >= bot.errorRate) break;

      const expected = text[bot.correctChars];
      if (expected === undefined) break; // past the end of the text

      bot.errors += 1;
      bot.typedChars += 1;
      bot.keyErrors.set(expected, (bot.keyErrors.get(expected) ?? 0) + 1);

      /*
       * In "letter" mode the caret cannot move past a wrong character, so a bot
       * under that rule has to stop and fix it. Without this the bot would be
       * typing a rule it is not actually obeying, and would look faster than a
       * human on the same setting.
       */
      if (bot.stopOnError && bot._pauseRemaining === 0) bot._pauseRemaining = 1;
    }
  }

  // A typo costs a keystroke without advancing the cursor — exactly like a human
  // hitting a wrong key in permissive mode.
  if (bot._pauseTypos > 0) {
    const typos = Math.min(bot._pauseTypos, steps);
    bot._pauseTypos -= typos;
    bot.errors += typos;
    bot.typedChars += typos;
    steps -= typos;
  }

  const remaining = Math.max(0, totalChars - bot.correctChars);
  const advance = Math.min(steps, remaining);

  bot.correctChars += advance;
  bot.typedChars += advance;

  if (bot.correctChars >= totalChars && totalChars > 0) {
    bot.finished = true;
    bot.finishedAtMs = elapsedMs;
  }

  return bot;
}

/**
 * Advances a bot in whole-second steps.
 *
 * The speed model is defined per second, so stepping at a sub-second dt would
 * re-roll the jitter far more often and make the bot noticeably jittery. Called
 * from the server's 1Hz tick.
 */
export function tickBotOneSecond(bot, elapsedMs, totalChars, random, opts = {}) {
  return stepBot(bot, 1000, elapsedMs, totalChars, random, opts);
}

/* ── Reporting ────────────────────────────────────────────────── */

/**
 * Live figures for the lane and the results table.
 *
 * WPM is recomputed from the race clock rather than reported from `currentWpm`:
 * a player who pauses behind the bot should see it stop moving, and this is
 * what makes that true.
 */
export function botReport(bot, elapsedMs) {
  const minutes = Math.max(elapsedMs, 1) / 60000;
  return {
    wpm: Math.max(0, Math.round(bot.correctChars / 5 / minutes)),
    rawWpm: Math.max(0, Math.round(bot.typedChars / 5 / minutes)),
    accuracy:
      bot.typedChars > 0
        ? Math.round((bot.correctChars / bot.typedChars) * 100)
        : 100,
    progress: bot.progress ?? 0,
    errors: bot.errors,
    finished: bot.finished,
  };
}

/**
 * A bot's most-missed expected characters, for the results table.
 *
 * Shaped exactly like the human figure so the standings can render one row
 * regardless of who drove it.
 */
export function botProblemKeys(bot, limit = 3) {
  if (!bot.keyErrors || bot.keyErrors.size === 0) return [];
  return [...bot.keyErrors.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, limit);
}

/* ── Helpers ──────────────────────────────────────────────────── */

export function clampWpm(wpm) {
  const n = Number(wpm);
  if (!Number.isFinite(n)) return MIN_BOT_WPM;
  return Math.max(MIN_BOT_WPM, Math.min(MAX_BOT_WPM, n));
}

/** A name from the list that nobody in the room is already using. */
export function pickName(random, taken = []) {
  const used = new Set(taken);
  const free = BOT_NAMES.filter((n) => !used.has(n));
  const pool = free.length ? free : BOT_NAMES;
  return pool[Math.floor(random() * pool.length)];
}

/**
 * Resolves the bot difficulty band.
 *
 * `match` becomes a band around the player's own average so the field feels
 * evenly matched, which is the point of the option.
 */
export function resolveBotWpm(difficulty, playerAvgWpm, random) {
  const base =
    difficulty === "match"
      ? clampWpm(playerAvgWpm || DIFFICULTIES.medium.wpm)
      : (DIFFICULTIES[difficulty]?.wpm ?? DIFFICULTIES.medium.wpm);

  // ±10% per the spec, so no two bots in a room are identical.
  const spread = base * 0.1 * (random() * 2 - 1);
  return clampWpm(base + spread);
}

/** Every bot name, for tests and for the server's uniqueness pass. */
export function botNamePool() {
  return [...BOT_NAMES];
}

export { mulberry32 };
