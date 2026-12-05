/**
 * The game's data model.
 *
 * Two ideas drive everything in here:
 *
 *   1. AN ENCOUNTER IS A PARAGRAPH. `encounterEnemies` is derived from the
 *      paragraph's word count (see `words.ts`), not from a hand-written wave
 *      table, so "finish the paragraph" and "clear the field" are the same goal
 *      and can never drift apart.
 *   2. EVERY FIELD THE RENDER LOOP TOUCHES IS HERE AND NOWHERE ELSE. `Soldier`,
 *      `Bullet` and the camera read these values inside `useFrame`, so the
 *      engine mutates them in place and React never re-renders at 60fps.
 */

export type Phase =
  | "menu"
  | "countdown"
  | "playing"
  | "paused"
  /** Paragraph finished and the field is clear; waiting on the speed choice. */
  | "speed_choice"
  | "gameover"
  | "saved";

export type EnemyType = "basic" | "fast" | "heavy";

/** What an enemy is doing, which is also what its animation should be doing. */
export type EnemyStance = "approach" | "engage" | "dying";

export interface EnemyState {
  id: string;
  type: EnemyType;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  /** Where it wants to stand once it reaches the firing line. */
  holdZ: number;
  /** Current speed, damped toward the desired one so it never snaps. */
  speed: number;
  stance: EnemyStance;

  alive: boolean;
  dying: boolean;
  /** Seconds spent in the death animation. The character is recycled at 1. */
  dyingTime: number;

  /** `performance.now()` of the next scheduled shot. Game state, not a timer
   *  fired from an animation, so pausing cannot leave an enemy firing forever. */
  nextAttackAt: number;
  /** Seconds since that shot — drives the muzzle flash and the recoil pose. */
  fireFlash: number;
  /** Seconds since the last hit taken — drives the flinch and the flash. */
  hitFlash: number;
  /** Seconds since it spawned — drives the walk-in. */
  age: number;
  /** Per-enemy phase offset so a group does not march in lockstep. */
  strideSeed: number;
  /** Yaw, radians. The model's nose points down local -Z. */
  facing: number;
}

export interface BulletState {
  id: string;
  isPlayer: boolean;
  /** Who fired it — used to attribute a kill and to fade the trail correctly. */
  ownerId: string;
  /** World-space start of the flight path. */
  fromX: number;
  fromY: number;
  fromZ: number;
  /** World-space end of the flight path. */
  toX: number;
  toY: number;
  toZ: number;
  /** Length of the segment, cached so travel speed is constant. */
  distance: number;
  /** Progress along the segment, 0 at the muzzle and 1 at the target. */
  t: number;
  /** Units per second. */
  speed: number;
  alive: boolean;
  /** Decorative trail length in seconds. */
  age: number;
}

export interface GameState {
  phase: Phase;

  /** Stable id for this run. Paragraph records are keyed on it. */
  runId: string;
  score: number;
  hp: number;
  maxHp: number;
  combo: number;
  bestCombo: number;

  /** 1-based paragraph index. Shown as "ENCOUNTER". */
  encounter: number;
  /** Run total. Distinct from `encounterKills`, which resets each encounter. */
  enemiesDefeated: number;
  /** How many enemies this paragraph's roster contains. Fixed for the encounter. */
  encounterEnemies: number;
  /** How many of them are down. `encounterEnemies - encounterKills` is the HUD's
   *  remaining count, so it can never disagree with the field. */
  encounterKills: number;
  /** True once the paragraph's last character has been typed. */
  paragraphComplete: boolean;

  /** The speed the player is *aiming* at. Separate from `wpm`, which is what
   *  they actually did. Starts at 5 and only ever moves by +5. */
  targetWpm: number;
  /** Most recent speed decision, or null if none has been made yet. */
  speedChoice: SpeedChoice | null;
  /** The choice that is on screen, waiting to be answered. */
  pendingChoice: EncounterRecord | null;

  enemies: EnemyState[];
  bullets: BulletState[];

  /** The text in the typing panel. Refilled from the queue when it runs out. */
  paragraph: string;
  /**
   * The paragraph the encounter *started* with. Kept separately because the
   * panel's `paragraph` is replaced when a slow run needs a mop-up, and this is
   * the one the encounter record refers to.
   */
  encounterParagraph: string;
  /** Paragraphs waiting behind the current one, for mop-up after a slow run. */
  paragraphQueue: string[];
  typingPos: number;
  /** Per-character correctness, so the panel can mark a mistake in red. */
  typedMarks: boolean[];

  typedCorrect: number;
  typedIncorrect: number;
  elapsedMs: number;
  /** Measured, not targeted. */
  wpm: number;
  /** WPM for the paragraph just finished. */
  paragraphWpm: number;
  accuracy: number;
  /** Milliseconds spent on the current paragraph. */
  paragraphElapsedMs: number;
  /** Instantaneous pace in the last five seconds, which is what a human reads. */
  liveWpm: number;

  fireEnergy: number;
  playerX: number;
  playerZ: number;
  /** Yaw of the player's upper body, which tracks the active target. */
  playerFacing: number;
  /** Seconds of recoil left on the player's weapon. */
  playerRecoil: number;
  /** Seconds of flinch left after taking a hit. */
  playerHurt: number;

  cameraShake: number;
  isPersonalBest: boolean;

  /** Frozen at the moment the encounter completed, for the choice screen. */
  lastEncounterSummary: EncounterSummary | null;
}

export interface EncounterSummary {
  encounter: number;
  paragraph: string;
  targetWpm: number;
  actualWpm: number;
  accuracy: number;
  durationMs: number;
  enemiesEliminated: number;
  enemiesTotal: number;
  scoreGained: number;
}

export type SpeedChoice = "increase" | "stay";

/** One row per completed paragraph. Persisted; never duplicated. */
export interface EncounterRecord {
  /** `${runId}#${encounter}` — the deduplication key. */
  id: string;
  runId: string;
  encounter: number;
  paragraph: string;
  completedAt: number;
  targetWpm: number;
  actualWpm: number;
  accuracy: number;
  durationMs: number;
  enemiesEliminated: number;
  enemiesTotal: number;
  /** Score added during this encounter, so the choice screen can show context. */
  scoreGained: number;
  /** Filled in when the player answers the choice screen. */
  speedChoice: SpeedChoice | null;
  /** The target speed in force after the choice. Null until they answer. */
  nextTargetWpm: number | null;
  /**
   * Bonus points from the speed choice. Always 0: the game's scoring rules
   * award points for eliminations only, and inventing a progression bonus here
   * would be points out of thin air.
   */
  bonusPoints: number;
}

export interface SavedRun {
  /**
   * Save schema version. A save written before speed progression existed has
   * no `targetWpm` and no `encounter`; `restoreRun` migrates it rather than
   * discarding a run in progress.
   */
  version: number;
  runId: string;
  score: number;
  hp: number;
  combo: number;
  encounter: number;
  encounterEnemies: number;
  encounterKills: number;
  paragraphComplete: boolean;
  targetWpm: number;
  speedChoice: SpeedChoice | null;
  enemiesDefeated: number;
  typingPos: number;
  paragraph: string;
  encounterParagraph: string;
  paragraphQueue: string[];
  typedMarks: boolean[];
  typedCorrect: number;
  typedIncorrect: number;
  elapsedMs: number;
  paragraphElapsedMs: number;
  fireEnergy: number;
  playerX: number;
  playerZ: number;
  /** Enemies still standing, so a resumed run picks up mid-fight. */
  enemies: {
    type: EnemyType;
    hp: number;
    maxHp: number;
    x: number;
    z: number;
    holdZ: number;
    stance: EnemyStance;
  }[];
  savedAt: number;
}

export interface PersonalBest {
  score: number;
  encounter: number;
  wpm: number;
  accuracy: number;
  enemiesDefeated: number;
}

export const PLAYER_Z = 5;

/** Roster size, movement, HP and cadence. One place, so it reads as one design. */
export const TUNING = {
  /** Characters that must be typed correctly to earn one shot. */
  charsPerShot: 4,

  playerMaxHp: 100,
  /**
   * Damage per enemy round that connects.
   *
   * Deliberately small. Enemy rounds are aimed at where the player was when
   * they were fired and the player drifts across the field while typing, so
   * many of them miss — but the ones that land should cost enough that a
   * paragraph costs something, and not so much that three of them end a run.
   */
  playerDamage: 6,

  playerBulletSpeed: 46,
  enemyBulletSpeed: 20,

  /** How long a bullet lives before it is treated as spent, in seconds. */
  bulletLife: 1.2,

  /**
   * 12, so a basic enemy (22hp) takes two rounds, a fast one (12hp) takes one
   * and a heavy (44hp) takes four. One round per basic enemy made hostiles die
   * the instant they appeared, which is not a fight.
   */
  playerBulletDamage: 12,
  enemyHitRadius: 0.62,
  /** Tighter than the soldier: movement has to be able to save you. */
  playerHitRadius: 0.62,

  /** Score for one elimination, by type. Unchanged from the original rules. */
  killScore: { basic: 50, fast: 100, heavy: 150 } as Record<EnemyType, number>,

  /** The player turns to this angle after each elimination. */
  turnRate: 2.6,

  /** Base movement speed by type, before the encounter modifier. */
  enemySpeed: { basic: 2.0, fast: 3.2, heavy: 1.4 } as Record<EnemyType, number>,

  /** Seconds between an enemy's shots, before the encounter modifier. */
  attackCooldown: { basic: 5.5, fast: 3.8, heavy: 7.5 } as Record<EnemyType, number>,

  /** Seconds an enemy takes to fall over before it is recycled. */
  deathSeconds: 0.95,

  /**
   * Seconds between spawns.
   *
   * Enough that a roster arrives as a trickle rather than all at once, and short
   * enough that the last one is in contact before a brisk typist reaches the end
   * of the paragraph. See `FIELD` in the engine, which is where this was tuned.
   */
  spawnDelay: 1.15,

  /** Closest two enemies may stand to each other, in world units. */
  minEnemyGap: 1.15,
} as const;

export const ENEMY_BASE_HP: Record<EnemyType, number> = {
  basic: 22,
  fast: 12,
  heavy: 44,
};

export const INITIAL_STATE: GameState = {
  phase: "menu",
  runId: "",
  score: 0,
  hp: TUNING.playerMaxHp,
  maxHp: TUNING.playerMaxHp,
  combo: 0,
  bestCombo: 0,
  encounter: 1,
  enemiesDefeated: 0,
  encounterEnemies: 0,
  encounterKills: 0,
  paragraphComplete: false,
  targetWpm: 5,
  speedChoice: null,
  pendingChoice: null,
  enemies: [],
  bullets: [],
  paragraph: "",
  encounterParagraph: "",
  paragraphQueue: [],
  typingPos: 0,
  typedMarks: [],
  typedCorrect: 0,
  typedIncorrect: 0,
  elapsedMs: 0,
  paragraphElapsedMs: 0,
  wpm: 0,
  paragraphWpm: 0,
  accuracy: 100,
  liveWpm: 0,
  fireEnergy: 0,
  playerX: 0,
  playerZ: PLAYER_Z,
  playerFacing: 0,
  playerRecoil: 0,
  playerHurt: 0,
  cameraShake: 0,
  isPersonalBest: false,
  lastEncounterSummary: null,
};