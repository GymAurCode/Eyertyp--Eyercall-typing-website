/* Shared vocabulary for Tactical Type 3D.
   Pure types only: everything here is safe to import from the runtime, the
   scene and the HUD without any of them depending on each other. */

export type Quality = "low" | "medium" | "high";

export type Screen =
  | "menu"
  | "levels"
  | "playing"
  | "paused"
  | "gameover"
  | "complete"
  | "stats"
  | "settings";

export type EnemyKind =
  | "rookie"
  | "rifleman"
  | "assault"
  | "sniper"
  | "heavy"
  | "boss";

export type EnemyState =
  | "entering"
  | "aiming"
  | "firing"
  | "staggered"
  | "reposition"
  | "dying"
  | "dead";

export type WeaponKind = "carbine" | "rifle" | "sniper" | "lmg" | "cannon";

export type GearKind =
  | "rookie"
  | "operator"
  | "assault"
  | "ghillie"
  | "heavy"
  | "boss";

export interface EnemyArchetype {
  kind: EnemyKind;
  name: string;
  /** Base seconds before the first shot. */
  countdown: number;
  hp: number;
  /** Damage per bullet that connects. */
  damage: number;
  /** 0..1: how tightly the muzzle is aimed at the player's chest. */
  accuracy: number;
  /** Seconds between shots after the first. */
  refire: number;
  scale: number;
  distance: [number, number];
  weapon: WeaponKind;
  gear: GearKind;
  camo: string;
  accent: string;
  visor: string;
  xp: number;
  /** Bullet speed in m/s. */
  bulletSpeed: number;
}

export type WordTier = 0 | 1 | 2 | 3;

export interface SpawnDef {
  kind: EnemyKind;
  delay?: number;
  distance?: number;
  x?: number;
}

export interface WaveDef {
  name: string;
  objective: string;
  wordTier: WordTier;
  spawns: SpawnDef[];
}

export interface BossDef {
  name: string;
  callsign: string;
  health: number;
  phases: number;
  wordTier: WordTier;
  intro: string;
  killLine: string;
}

export type Weather = "clear" | "dusk" | "night" | "dust" | "storm";
export type GroundKind = "grass" | "asphalt" | "sand" | "tarmac" | "dirt";
export type StructureStyle =
  | "training"
  | "city"
  | "base"
  | "desert"
  | "fortress";

export interface Theme {
  key: string;
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  ground: GroundKind;
  groundColor: string;
  groundAccent: string;
  roadColor: string;
  shoulderColor: string;
  dustColor: string;
  dustCount: number;
  weather: Weather;
  structures: StructureStyle;
  /** UI tint used by the level card, not by the world. */
  uiAccent: string;
}

export interface LevelDef {
  id: number;
  key: string;
  name: string;
  region: string;
  codename: string;
  description: string;
  briefing: string;
  difficulty: number;
  maxHp: number;
  /** Multiplies every enemy's base countdown. Lower is harder. */
  timerScale: number;
  waves: WaveDef[];
  boss: BossDef;
  theme: Theme;
}

/* ── Map layout ─────────────────────────────────────────────────────────── */

export type PropKind =
  | "crate"
  | "barrier"
  | "sandbag"
  | "tree"
  | "pine"
  | "rock"
  | "barrel"
  | "watchtower"
  | "building"
  | "container"
  | "truck"
  | "jeep"
  | "apc"
  | "targetboard"
  | "tent"
  | "streetlight"
  | "rubble"
  | "ruin"
  | "hangar"
  | "fence"
  | "bush"
  | "dune"
  | "wreck"
  | "gate"
  | "barbedwire"
  | "fuelTank"
  | "sandwall"
  | "antenna"
  | "crashedHeli"
  | "flak"
  | "log"
  | "signFactory"
  | "flag"
  | "pipe";

export interface MapProp {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  variant: number;
  color?: string;
  w?: number;
  h?: number;
  d?: number;
}

export interface MapCollider {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  rotY: number;
}

export interface BarrelDef {
  id: number;
  x: number;
  y: number;
  z: number;
  kind: "red" | "fuel";
}

export interface MapLayout {
  levelId: number;
  props: MapProp[];
  colliders: MapCollider[];
  barrels: BarrelDef[];
  roadWidth: number;
  length: number;
}

/* ── Runtime entities ───────────────────────────────────────────────────── */

export interface EnemyRuntime {
  id: number;
  kind: EnemyKind;
  arch: EnemyArchetype;
  x: number;
  y: number;
  z: number;
  baseX: number;
  yaw: number;
  scale: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  stateT: number;
  timer: number;
  timerTotal: number;
  word: string;
  typed: number;
  wordStartedAt: number;
  wordCountdown: number;
  fireFlash: number;
  hitFlash: number;
  aim: number;
  isBoss: boolean;
  phase: number;
  phases: number;
  invulnUntil: number;
  coverSide: 1 | -1;
  nextStrafeAt: number;
  strafeDir: 1 | -1;
  strafeUntil: number;
  /** Combat stance the AI walks toward while entering / repositioning. */
  desiredX: number;
  desiredZ: number;
  spawnedAt: number;
  lastFireAt: number;
  burstLeft: number;
  killed: boolean;
  killedBy: "rifle" | "barrel";
  /** Points to the boss definition, for bosses only. */
  bossName?: string;
  bossCallsign?: string;
  damageFlashTint: number;
  deathAt: number;
  removeAt: number;
  /** 0..1 animated entrance value consumed by the renderer. */
  entrance: number;
}

export interface BulletRuntime {
  id: number;
  owner: "player" | "enemy";
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  damage: number;
  life: number;
  ttl: number;
  radius: number;
  color: string;
  targetId: number | null;
  sourceId: number | null;
  dead: boolean;
  isBoss: boolean;
  flybyPlayed: boolean;
}

export interface PlayerRuntime {
  x: number;
  z: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  baseSpeed: number;
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadT: number;
  reloadTotal: number;
  dodge: {
    active: boolean;
    t: number;
    total: number;
    dir: 1 | -1;
  } | null;
  dodgeCooldown: number;
  lastDodgeDir: 1 | -1;
  hitFlash: number;
  hitAnim: number;
  recoil: number;
  aimWeight: number;
  muzzleFlash: number;
  shotFlash: number;
  /** Seconds of trigger-pull animation to hold after an auto-aim shot. */
  shotAnim: number;
  dead: boolean;
  deathT: number;
  runPhase: number;
  /** −1 / 0 / 1, driven by the arrow keys. */
  strafeDir: number;
  shotsFired: number;
  wordsCompleted: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  ttl: number;
  size: number;
  gravity: number;
  color: [number, number, number];
  drag: number;
}

export interface FlashFx {
  x: number;
  y: number;
  z: number;
  life: number;
  ttl: number;
  size: number;
  color: string;
}

export interface TracerFx {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  life: number;
  ttl: number;
  color: string;
}

export interface RingFx {
  x: number;
  y: number;
  z: number;
  life: number;
  ttl: number;
  maxRadius: number;
  color: string;
  vertical: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  z: number;
  text: string;
  life: number;
  ttl: number;
  color: string;
  scale: number;
}

export interface EffectRuntime {
  particles: Particle[];
  flashes: FlashFx[];
  tracers: TracerFx[];
  rings: RingFx[];
  texts: FloatingText[];
}

export interface BarrelRuntime extends BarrelDef {
  alive: boolean;
}

/* ── Progress, settings, HUD ────────────────────────────────────────────── */

export interface Settings {
  quality: Quality;
  master: number;
  music: number;
  sfx: number;
  screenShake: boolean;
  showFps: boolean;
  highContrast: boolean;
}

export interface LevelBest {
  score: number;
  wpm: number;
  accuracy: number;
  combo: number;
  cleared: boolean;
  rank: string;
  missions: number;
}

export interface Profile {
  version: 1;
  callsign: string;
  xp: number;
  totalKills: number;
  bestScore: number;
  highestCombo: number;
  totalCorrectChars: number;
  totalTypedChars: number;
  wpmSum: number;
  runCount: number;
  totalPlayMs: number;
  missionsCompleted: number;
  wordsTyped: number;
  damageTaken: number;
  levelBests: Record<string, LevelBest>;
  updatedAt: number;
}

export interface Checkpoint {
  levelId: number;
  waveIndex: number;
  hp: number;
  score: number;
  kills: number;
  combo: number;
  bestCombo: number;
  typedCorrect: number;
  typedTotal: number;
  playMs: number;
  wordsTyped: number;
  damageTaken: number;
  savedAt: number;
}

export interface RunSummary {
  levelId: number;
  levelName: string;
  completed: boolean;
  score: number;
  kills: number;
  wpm: number;
  accuracy: number;
  bestCombo: number;
  playMs: number;
  damageTaken: number;
  wordsTyped: number;
  enemiesFaced: number;
  typedCorrect: number;
  typedTotal: number;
  rank: string;
  xpGained: number;
  playerLevel: number;
}

export interface Notice {
  id: number;
  title: string;
  detail?: string;
  tone: "info" | "good" | "warn" | "bad" | "crit";
}

export interface RadarBlip {
  id: number;
  /** -1..1 across the radar, up is forward. */
  rx: number;
  ry: number;
  kind: "enemy" | "bullet" | "boss";
  threat: number;
}

export interface HudTarget {
  id: number;
  name: string;
  kind: EnemyKind;
  word: string;
  typed: number;
  wrongChar: string;
  hp: number;
  maxHp: number;
  remaining: number;
  total: number;
  threat: number;
  distance: number;
  isBoss: boolean;
  locked: boolean;
  state: EnemyState;
  phase: number;
  phases: number;
  bossName?: string;
  bossCallsign?: string;
}

export interface HudRuntime {
  callsign: string;
  playerLevel: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  levelId: number;
  levelName: string;
  levelCodename: string;
  wave: number;
  totalWaves: number;
  waveName: string;
  objective: string;
  remaining: number;
  kills: number;
  score: number;
  wpm: number;
  accuracy: number;
  combo: number;
  multiplier: number;
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  weaponName: string;
  threat: number;
  dodge: "ready" | "rolling" | "recovering";
  slowMo: boolean;
  bossActive: boolean;
  bossName: string;
  bossHealth: number;
  bossMaxHealth: number;
  bossPhase: number;
  bossPhases: number;
  activeEnemyCount: number;
  missionProgress: number;
  radar: RadarBlip[];
  fps: number;
}
