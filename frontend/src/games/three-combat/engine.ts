/**
 * The simulation.
 *
 * Everything here is plain mutable state plus a `requestAnimationFrame` loop.
 * The four rules that keep it honest:
 *
 *   1. THE LOOP NEVER TOUCHES REACT. It mutates `this.state` in place and the
 *      scene reads that same object from `useFrame`, so a 60fps fight costs zero
 *      React renders. React is told only about *discrete* things — a spawn, a
 *      kill, a hit, a keystroke, a phase change, a metrics tick.
 *
 *   2. ENEMIES FIRE FROM STATE, NOT FROM ANIMATION. Each enemy holds the
 *      `performance.now()` timestamp of its next shot. Pausing cannot leave one
 *      mid-burst, resuming cannot fire a backlog, and the cadence is inspectable
 *      from a test.
 *
 *   3. THE ENCOUNTER IS THE PARAGRAPH. The roster size comes from
 *      `enemiesForParagraph`, the roster is a fixed list spawned exactly once,
 *      and the encounter ends when the paragraph is finished *and* that list is
 *      empty. Three counters — roster size, kills, derived remainder — are each
 *      written in exactly one place.
 *
 *   4. NOTHING IS AWARDED BY ACCIDENT. Speed progression changes the next
 *      paragraph's target and nothing else; the score only ever moves on an
 *      elimination, under the rules that were already in the game.
 */

import {
  ENEMY_BASE_HP,
  INITIAL_STATE,
  PLAYER_Z,
  TUNING,
  type BulletState,
  type EnemyState,
  type EnemyType,
  type EncounterRecord,
  type GameState,
  type SavedRun,
  type SpeedChoice,
} from "./types";
import {
  difficultyFor,
  enemiesForParagraph,
  pickParagraph,
  pickParagraphFor,
  rosterFor,
} from "./words";
import * as sounds from "./sounds";

export const SAVE_VERSION = 2;

/** Where enemies come from, where they hold station, and how wide the line is. */
const FIELD = {
  /*
   * Approach distances.
   *
   * Tuned against the clock, not in isolation. A paragraph takes roughly fifteen
   * seconds to type at a brisk pace, so the roster has to be fully on the field
   * and in contact inside that window: the last enemy leaves the gate at about
   * five seconds and is shooting well before fifteen.
   *
   * These numbers are also what set how big a soldier reads on screen. With the
   * gameplay camera roughly 11 units behind the player, an enemy holding at
   * z = -2.2 is about 13 units from the lens and covers ~105px of a 679px
   * stage; the same enemy at the old z = -8 was 60px, and at the old spawn line
   * of z = -17 it was 45px — a red speck with no readable silhouette. The whole
   * roster now fights inside the readable range instead of marching toward it.
   */
  spawnZ: -12.5,
  spawnJitter: 2.2,
  holdZMin: -6.4,
  holdZMax: -2.2,
  xLimit: 6.2,
  playerXLimit: 4.2,
} as const;

/** Muzzle and impact heights, so a tracer leaves the barrel not the navel. */
const MUZZLE_Y = 1.28;
const IMPACT_Y = 1.12;

let uidCounter = 0;
const uid = (): string => `e${++uidCounter}`;

export function newRunId(): string {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Yaw that points a model's nose — local -Z — at a world point.
 *
 * Rotating `(0,0,-1)` about Y by `ry` gives `(-sin ry, 0, -cos ry)`, so the
 * inverse is `ry = atan2(-dx, -dz)`.
 */
export function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

/**
 * Which enemy the player is shooting at, and which one they face.
 *
 * The closest living one — ground-plane distance, so "the one about to reach me"
 * always wins. Ties break on id so it cannot oscillate between two enemies
 * standing shoulder to shoulder.
 */
export function activeTargetOf(state: GameState): EnemyState | null {
  let best: EnemyState | null = null;
  let bestDist = Infinity;
  for (const e of state.enemies) {
    if (!e.alive || e.dying) continue;
    const d = dist2D(e.x, e.z, state.playerX, state.playerZ);
    if (d < bestDist - 1e-6 || (Math.abs(d - bestDist) < 1e-6 && best && e.id < best.id)) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

function makeEnemy(type: EnemyType, encounter: number, taken: number[]): EnemyState {
  const hp = Math.round(ENEMY_BASE_HP[type] * difficultyFor(encounter));

  /*
   * Spawn slots on a fixed ladder, stepped past whatever is occupied, so two
   * enemies can never arrive inside one another even when the random draw picks
   * the same slot twice.
   */
  const slots = [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4];
  let x = slots[Math.floor(Math.random() * slots.length)];
  for (let tries = 0; tries < slots.length; tries++) {
    if (!taken.some((t) => Math.abs(t - x) < TUNING.minEnemyGap)) break;
    x = slots[(slots.indexOf(x) + 1) % slots.length];
  }

  return {
    id: uid(),
    type,
    hp,
    maxHp: hp,
    x,
    z: FIELD.spawnZ - Math.random() * FIELD.spawnJitter,
    holdZ: FIELD.holdZMin + Math.random() * (FIELD.holdZMax - FIELD.holdZMin),
    speed: TUNING.enemySpeed[type] * difficultyFor(encounter),
    stance: "approach",
    alive: true,
    dying: false,
    dyingTime: 0,
    nextAttackAt: 0,
    fireFlash: 0,
    hitFlash: 0,
    age: 0,
    strideSeed: Math.random() * Math.PI * 2,
    facing: 0,
  };
}

function makeBullet(
  from: [number, number, number],
  to: [number, number, number],
  isPlayer: boolean,
  ownerId: string,
): BulletState {
  const distance = Math.max(
    0.001,
    Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
  );
  return {
    id: uid(),
    isPlayer,
    ownerId,
    fromX: from[0],
    fromY: from[1],
    fromZ: from[2],
    toX: to[0],
    toY: to[1],
    toZ: to[2],
    distance,
    t: 0,
    speed: isPlayer ? TUNING.playerBulletSpeed : TUNING.enemyBulletSpeed,
    alive: true,
    age: 0,
  };
}

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export type CombatEvent =
  | "change"
  | "spawn"
  | "kill"
  | "damage"
  | "typed"
  | "metrics"
  | "phase"
  | "encounter_complete"
  | "gameover";

export interface CombatEventPayload {
  event: CombatEvent;
  state: GameState;
  /** Present on `encounter_complete`; the record the page persists. */
  record?: EncounterRecord;
  enemy?: EnemyState;
}

type Listener = (payload: CombatEventPayload) => void;

export class CombatEngine {
  /** Live, mutable, and read directly by the render loop. Never cloned for R3F. */
  readonly state: GameState;

  private listeners = new Set<Listener>();
  private rafId: number | null = null;
  private lastTime = 0;
  private spawnQueue: EnemyType[] = [];
  private spawnTimer = 0;
  private lastMetricsAt = 0;
  /** Timestamps of recent correct keystrokes, for the live pace readout. */
  private recentHits: number[] = [];
  /** Paragraphs already used this run, so two in a row do not repeat. */
  private usedParagraphs: string[] = [];
  private scoreAtEncounterStart = 0;
  private correctAtParagraphStart = 0;
  private incorrectAtParagraphStart = 0;
  /**
   * The finished paragraph's numbers, captured the instant it finished.
   *
   * They have to be captured rather than derived at the end: `advanceParagraph`
   * resets the running counters and restarts the clock, so by the time the
   * encounter completes, "characters typed this paragraph" reads zero. That is
   * how the choice screen came to say "0 wpm, 0.0s" for a paragraph just typed
   * at a hundred.
   */
  private lastParagraph: { correct: number; incorrect: number; durationMs: number } = {
    correct: 0,
    incorrect: 0,
    durationMs: 0,
  };

  constructor(saved?: SavedRun | null) {
    this.state = saved ? restoreRun(saved) : this.freshRun();

    /*
     * A run resumed with its paragraph already finished has no live counter to
     * read, so the saved totals stand in for the finished paragraph. Without
     * this the choice screen would report zero for a paragraph that was typed.
     */
    if (saved?.paragraphComplete) {
      this.correctAtParagraphStart = 0;
      this.incorrectAtParagraphStart = 0;
      this.lastParagraph = {
        correct: saved.typedCorrect ?? 0,
        incorrect: saved.typedIncorrect ?? 0,
        durationMs: Math.round(saved.paragraphElapsedMs ?? 0),
      };
    }
  }

  private freshRun(): GameState {
    const s: GameState = { ...INITIAL_STATE, runId: newRunId() };
    this.beginEncounter(s, 1);
    return s;
  }

  /**
   * Resets everything an encounter owns and lays out its roster.
   *
   * The roster's *size* is the paragraph's to decide; `rosterFor` only decides
   * which enemies fill it.
   */
  private beginEncounter(s: GameState, encounter: number): void {
    s.encounter = encounter;
    s.encounterParagraph = pickParagraphFor(encounter, this.usedParagraphs);
    s.encounterEnemies = enemiesForParagraph(s.encounterParagraph);
    s.paragraph = s.encounterParagraph;
    s.paragraphQueue = [];
    s.typingPos = 0;
    s.typedMarks = [];
    s.paragraphComplete = false;
    s.encounterKills = 0;
    s.paragraphElapsedMs = 0;
    s.fireEnergy = 0;
    s.enemies = [];
    s.bullets = [];
    this.correctAtParagraphStart = s.typedCorrect;
    this.incorrectAtParagraphStart = s.typedIncorrect;
    this.scoreAtEncounterStart = s.score;
    this.lastParagraph = { correct: 0, incorrect: 0, durationMs: 0 };

    const roster = shuffle(rosterFor(s.encounterEnemies, encounter));
    this.spawnQueue = roster;
    this.spawnTimer = 0.4;
    this.recentHits = [];
  }

  // ── Subscription ────────────────────────────────────────────────

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /**
   * A copy for React.
   *
   * Enemies and bullets are copied one level deep — enough for any component
   * that keeps a value across renders, and cheap at a dozen enemies.
   */
  /** A copy of the live state for React. Read once per render, never per frame. */
  snapshotPublic(): GameState {
    return this.snapshot();
  }

  private snapshot(): GameState {
    const s = this.state;
    return {
      ...s,
      enemies: s.enemies.map((e) => ({ ...e })),
      bullets: s.bullets.map((b) => ({ ...b })),
      typedMarks: [...s.typedMarks],
      paragraphQueue: [...s.paragraphQueue],
      lastEncounterSummary: s.lastEncounterSummary ? { ...s.lastEncounterSummary } : null,
      pendingChoice: s.pendingChoice ? { ...s.pendingChoice } : null,
    };
  }

  private emit(event: CombatEvent, extra: Partial<CombatEventPayload> = {}): void {
    const payload: CombatEventPayload = { event, state: this.snapshot(), ...extra };
    for (const l of this.listeners) l(payload);
  }

  // ── Lifecycle ───────────────────────────────────────────────────

  startCountdown(): void {
    this.state.phase = "countdown";
    this.emit("phase");
  }

  /** Enters `playing` and starts the loop. Does not rebuild the encounter, so
   *  resuming a saved run picks up the fight exactly where it was saved. */
  startPlaying(): void {
    this.state.phase = "playing";
    this.lastTime = performance.now();
    this.lastMetricsAt = this.lastTime;
    this.loop();
    this.emit("phase");
  }

  pause(): void {
    if (this.state.phase !== "playing") return;
    this.state.phase = "paused";
    this.stopLoop();
    this.emit("phase");
  }

  resume(): void {
    if (this.state.phase !== "paused") return;
    this.state.phase = "playing";
    this.lastTime = performance.now();
    this.loop();
    this.emit("phase");
  }

  /** Stops the loop and drops listeners. Called on unmount so no RAF survives. */
  destroy(): void {
    this.stopLoop();
    this.listeners.clear();
  }

  private stopLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  // ── The loop ────────────────────────────────────────────────────

  /**
   * Advances the simulation by `dt` seconds, with no rendering and no waiting.
   *
   * The render loop is the only caller in the application. It exists so combat
   * can be driven from a test without a browser, a `requestAnimationFrame`, or
   * real time passing — which is the difference between the enemy-fire cadence
   * and the kill-once rule being verifiable and being merely asserted.
   */
  step(dt: number, now: number = performance.now()): void {
    if (this.state.phase !== "playing") return;
    this.advance(Math.min(dt, 0.05), now);
  }

  private loop = (): void => {
    if (this.state.phase !== "playing") {
      this.rafId = null;
      return;
    }
    const now = performance.now();
    /* Clamped, so a backgrounded tab does not teleport the whole fight. */
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this.advance(dt, now);

    if (this.state.phase === "playing") {
      this.rafId = requestAnimationFrame(this.loop);
    } else {
      this.rafId = null;
    }
  };

  /** One simulation step, separated so a test can step it deterministically. */
  private advance(dt: number, now: number): void {
    const s = this.state;

    s.elapsedMs += dt * 1000;
    s.paragraphElapsedMs += dt * 1000;

    this.updateMetrics(now);
    this.updateSpawning(dt, now);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateEnemyFire(now);
    this.updatePlayer(dt);
    this.updateEffects(dt);
    this.checkEncounterComplete();

    if (now - this.lastMetricsAt > 400) {
      this.lastMetricsAt = now;
      this.emit("metrics");
    }
  }

  private updateMetrics(now: number): void {
    const s = this.state;

    const minutes = Math.max(s.elapsedMs, 1) / 60000;
    s.wpm = Math.round(s.typedCorrect / 5 / minutes);

    const typed = s.typedCorrect + s.typedIncorrect;
    s.accuracy = typed > 0 ? Math.round((s.typedCorrect / typed) * 100) : 100;

    /*
     * Live pace over a five-second window.
     *
     * The run-wide average is the wrong number while you are reading the screen:
     * it barely moves and it says nothing about the paragraph in front of you.
     */
    while (this.recentHits.length > 0 && now - this.recentHits[0] > 5000) {
      this.recentHits.shift();
    }
    s.liveWpm = Math.round(this.recentHits.length / 5 / (5 / 60));
  }

  // ── Enemies ─────────────────────────────────────────────────────

  private updateSpawning(dt: number, now: number): void {
    if (this.spawnQueue.length === 0) return;
    const s = this.state;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const type = this.spawnQueue.shift()!;
    const enemy = makeEnemy(type, s.encounter, s.enemies.map((e) => e.x));
    /* Staggered first shots, so a wave never opens with a volley. */
    enemy.nextAttackAt = now + 1600 + Math.random() * 2400;
    s.enemies.push(enemy);

    this.spawnTimer = TUNING.spawnDelay;
    this.emit("spawn", { enemy });
  }

  private updateEnemies(dt: number): void {
    const s = this.state;

    for (let i = s.enemies.length - 1; i >= 0; i--) {
      const e = s.enemies[i];

      if (e.dying) {
        e.dyingTime += dt;
        /* Recycled only after the fall has finished playing. */
        if (e.dyingTime >= TUNING.deathSeconds) s.enemies.splice(i, 1);
        continue;
      }

      e.age += dt;
      if (e.fireFlash > 0) e.fireFlash = Math.max(0, e.fireFlash - dt);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.z < e.holdZ) {
        e.stance = "approach";
        e.z = Math.min(e.holdZ, e.z + e.speed * dt);
      } else {
        e.stance = "engage";
        /* A slow lateral drift, so the firing line is not a wall. */
        e.x += Math.sin(e.age * 0.55 + e.strideSeed) * 0.5 * dt;
      }

      e.x = clamp(e.x, -FIELD.xLimit, FIELD.xLimit);
      e.facing = yawToward(e.x, e.z, s.playerX, s.playerZ);
    }

    this.separate();
  }

  /**
   * Keeps enemies from stacking into one silhouette.
   *
   * A symmetric push apart in the ground plane applied to both parties, so the
   * group spreads instead of drifting along as a single blob.
   */
  private separate(): void {
    const list = this.state.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dying) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dying) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= TUNING.minEnemyGap || d < 1e-4) continue;
        const push = (TUNING.minEnemyGap - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x = clamp(a.x - nx * push, -FIELD.xLimit, FIELD.xLimit);
        b.x = clamp(b.x + nx * push, -FIELD.xLimit, FIELD.xLimit);
        a.holdZ = clamp(a.holdZ - nz * push * 0.5, FIELD.holdZMin, FIELD.holdZMax);
        b.holdZ = clamp(b.holdZ + nz * push * 0.5, FIELD.holdZMin, FIELD.holdZMax);
      }
    }
  }

  /**
   * Enemy shooting, driven entirely by state.
   *
   * `nextAttackAt` is the gate. There is no per-frame `Math.random()` deciding
   * whether an enemy happens to be feeling lucky, which is what made the old
   * build feel arbitrary: the same enemy could fire three times in a second and
   * then nothing for ten, and pausing did not stop it.
   */
  private updateEnemyFire(now: number): void {
    const s = this.state;
    const cooldownScale = difficultyFor(s.encounter);

    for (const e of s.enemies) {
      if (!e.alive || e.dying || e.stance !== "engage") continue;
      if (now < e.nextAttackAt) continue;

      const jitter = 0.85 + Math.random() * 0.3;
      e.nextAttackAt = now + TUNING.attackCooldown[e.type] * cooldownScale * jitter;
      e.fireFlash = 0.12;

      const dx = s.playerX - e.x;
      const dz = s.playerZ - e.z;
      const len = Math.max(0.001, Math.hypot(dx, dz));

      s.bullets.push(
        makeBullet(
          [e.x + (dx / len) * 0.55, MUZZLE_Y, e.z + (dz / len) * 0.55],
          [s.playerX, IMPACT_Y + 0.14, s.playerZ],
          false,
          e.id,
        ),
      );
      sounds.playEnemyShoot();
    }
  }

  // ── Projectiles ─────────────────────────────────────────────────

  private updateBullets(dt: number): void {
    const s = this.state;

    for (let i = s.bullets.length - 1; i >= 0; i--) {
      const b = s.bullets[i];
      b.age += dt;

      const from = b.t;
      const to = b.t + (b.speed / b.distance) * dt;

      /*
       * Three samples across the step. A player round covers ~0.77 units in a
       * 16ms frame at 46 u/s, so a single end-of-frame distance test would
       * tunnel straight past a 1.24-unit-wide target.
       */
      const samples = [from, (from + to) / 2, to];
      let consumed = false;

      if (b.isPlayer) {
        for (const t of samples) {
          const px = lerp(b.fromX, b.toX, t);
          const pz = lerp(b.fromZ, b.toZ, t);
          for (const e of s.enemies) {
            if (!e.alive || e.dying) continue;
            if (dist2D(px, pz, e.x, e.z) <= TUNING.enemyHitRadius) {
              this.damageEnemy(e);
              consumed = true;
              break;
            }
          }
          if (consumed) break;
        }
      } else {
        for (const t of samples) {
          const px = lerp(b.fromX, b.toX, t);
          const pz = lerp(b.fromZ, b.toZ, t);
          if (dist2D(px, pz, s.playerX, s.playerZ) <= TUNING.playerHitRadius) {
            this.damagePlayer();
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        s.bullets.splice(i, 1);
        continue;
      }

      b.t = to;
      if (b.t >= 1 || b.age > TUNING.bulletLife) s.bullets.splice(i, 1);
    }
  }

  private damageEnemy(e: EnemyState): void {
    const s = this.state;
    e.hp -= TUNING.playerBulletDamage;
    e.hitFlash = 0.22;

    if (e.hp > 0) {
      sounds.playEnemyHit();
      return;
    }

    /*
     * One elimination, once. `dying` is skipped by every hit test above, so a
     * second round arriving during the fall animation cannot score again — the
     * duplicate-elimination bug the old build had.
     */
    e.dying = true;
    e.stance = "dying";
    e.dyingTime = 0;

    s.encounterKills++;
    s.enemiesDefeated++;
    s.combo++;
    if (s.combo > s.bestCombo) s.bestCombo = s.combo;
    /* The original scoring rule, unchanged: points per elimination, with a
       small bonus every five of the chain. */
    s.score += Math.round(TUNING.killScore[e.type] * (1 + Math.floor(s.combo / 5) * 0.1));

    sounds.playEnemyDeath();
    this.emit("kill", { enemy: e });
  }

  private damagePlayer(): void {
    const s = this.state;
    s.hp = Math.max(0, s.hp - TUNING.playerDamage);
    s.playerHurt = 0.3;
    s.cameraShake = 0.26;
    sounds.playPlayerDamage();
    this.emit("damage");
    if (s.hp <= 0) this.gameOver();
  }

  // ── Player ──────────────────────────────────────────────────────

  private updatePlayer(dt: number): void {
    const s = this.state;
    const target = activeTargetOf(s);
    if (!target) return;

    /*
     * The upper body turns rather than the whole mesh snapping, and the feet
     * shuffle toward the target — so the player reads as aiming, not teleporting.
     */
    const want = yawToward(s.playerX, s.playerZ, target.x, target.z);
    s.playerFacing = approachAngle(s.playerFacing, want, TUNING.turnRate * dt);

    const dx = target.x - s.playerX;
    s.playerX = clamp(
      s.playerX + dx * Math.min(1, dt * 1.8),
      -FIELD.playerXLimit,
      FIELD.playerXLimit,
    );
  }

  private updateEffects(dt: number): void {
    const s = this.state;
    if (s.playerRecoil > 0) s.playerRecoil = Math.max(0, s.playerRecoil - dt);
    if (s.playerHurt > 0) s.playerHurt = Math.max(0, s.playerHurt - dt);
    if (s.cameraShake > 0) s.cameraShake = Math.max(0, s.cameraShake - dt * 1.6);
  }

  // ── Typing ──────────────────────────────────────────────────────

  /**
   * One keystroke.
   *
   * Returns true when the character was correct, which is what the page uses to
   * decide whether to play the key click. A wrong character still advances the
   * cursor — that is the rule of the game — and is recorded, so the panel can
   * show it in red instead of quietly pretending it was right.
   */
  handleKey(key: string): boolean {
    const s = this.state;
    if (s.phase !== "playing") return false;
    if (key.length !== 1) return false;
    if (s.typingPos >= s.paragraph.length) return false;

    const correct = key === s.paragraph[s.typingPos];
    s.typedMarks.push(correct);
    s.typingPos++;

    if (correct) {
      s.typedCorrect++;
      s.combo++;
      this.recentHits.push(performance.now());
      s.fireEnergy = Math.min(1, s.fireEnergy + 1 / TUNING.charsPerShot);
      if (s.combo % 5 === 0) sounds.playCombo(s.combo);
      if (s.fireEnergy >= 1) this.playerShoot();
    } else {
      s.typedIncorrect++;
      s.combo = 0;
    }

    if (s.typingPos >= s.paragraph.length) this.advanceParagraph();

    this.emit("typed");
    return correct;
  }

  /**
   * The paragraph is finished.
   *
   * The panel never goes blank: it pulls the next paragraph so there is always
   * something to type, because the encounter may not be over yet — a slow run
   * leaves enemies standing. Whether the encounter *is* over is decided in
   * `checkEncounterComplete`, which needs the paragraph done and the roster
   * empty.
   */
  private advanceParagraph(): void {
    const s = this.state;
    s.paragraphComplete = true;
    this.usedParagraphs.push(s.encounterParagraph);

    /*
     * Snapshot before anything is reset.
     *
     * Only for the paragraph this encounter is *about*. A slow run that runs out
     * of paragraph with hostiles still standing pulls a mop-up one, and that
     * text must not overwrite the record — by the time the encounter ends it has
     * barely been typed, which is how a finished paragraph came to report 0 wpm.
     */
    if (s.paragraph === s.encounterParagraph) {
      this.lastParagraph = {
        correct: s.typedCorrect - this.correctAtParagraphStart,
        incorrect: s.typedIncorrect - this.incorrectAtParagraphStart,
        durationMs: Math.round(s.paragraphElapsedMs),
      };
    }

    if (s.paragraphQueue.length < 3) {
      s.paragraphQueue.push(pickParagraph(this.usedParagraphs));
    }
    const next = s.paragraphQueue.shift();
    if (!next) return;

    s.paragraph = next;
    s.typingPos = 0;
    s.typedMarks = [];
    this.correctAtParagraphStart = s.typedCorrect;
    this.incorrectAtParagraphStart = s.typedIncorrect;
    s.paragraphElapsedMs = 0;
  }

  /** Fires at the active target. Nothing is spent when there is no target. */
  playerShoot(): void {
    const s = this.state;
    if (s.phase !== "playing") return;
    const target = activeTargetOf(s);
    if (!target) return;

    s.fireEnergy = 0;
    s.playerRecoil = 0.18;

    const dx = target.x - s.playerX;
    const dz = target.z - s.playerZ;
    const len = Math.max(0.001, Math.hypot(dx, dz));

    s.bullets.push(
      makeBullet(
        [s.playerX + (dx / len) * 0.45, MUZZLE_Y, s.playerZ + (dz / len) * 0.45],
        [target.x, IMPACT_Y, target.z],
        true,
        target.id,
      ),
    );
    sounds.playPlayerShoot();
  }

  // ── Encounter completion and the speed choice ───────────────────

  /** Hostiles the paragraph called for that have not gone down yet. */
  get enemiesRemaining(): number {
    return Math.max(0, this.state.encounterEnemies - this.state.encounterKills);
  }

  /**
   * The encounter is over when the paragraph is finished *and* the whole roster
   * is down and spawned. Both halves are checked here and nowhere else, so the
   * HUD's counter and the field can never disagree.
   */
  private checkEncounterComplete(): void {
    const s = this.state;
    if (s.phase !== "playing") return;
    if (!s.paragraphComplete) return;
    if (this.spawnQueue.length > 0) return;
    if (this.enemiesRemaining > 0) return;

    const p = this.lastParagraph;
    const typed = p.correct + p.incorrect;
    /* Words, over minutes. The milliseconds have to be *converted* here — the
       previous build divided by 60000 instead, which is why a paragraph typed
       at over a hundred wpm reported zero. */
    const minutes = Math.max(p.durationMs, 1000) / 60_000;
    const summary = {
      encounter: s.encounter,
      paragraph: s.encounterParagraph,
      targetWpm: s.targetWpm,
      actualWpm: Math.round(p.correct / 5 / minutes),
      accuracy: typed > 0 ? Math.round((p.correct / typed) * 100) : 100,
      durationMs: p.durationMs,
      enemiesEliminated: s.encounterKills,
      enemiesTotal: s.encounterEnemies,
      scoreGained: Math.round(s.score - this.scoreAtEncounterStart),
    };
    s.lastEncounterSummary = summary;

    const record: EncounterRecord = {
      id: `${s.runId}#${s.encounter}`,
      runId: s.runId,
      encounter: s.encounter,
      paragraph: s.encounterParagraph,
      completedAt: Date.now(),
      targetWpm: summary.targetWpm,
      actualWpm: summary.actualWpm,
      accuracy: summary.accuracy,
      durationMs: summary.durationMs,
      enemiesEliminated: summary.enemiesEliminated,
      enemiesTotal: summary.enemiesTotal,
      scoreGained: summary.scoreGained,
      speedChoice: null,
      nextTargetWpm: null,
      /* No progression bonus: the scoring rules award for eliminations only. */
      bonusPoints: 0,
    };

    s.pendingChoice = record;
    s.phase = "speed_choice";
    this.stopLoop();
    sounds.playEncounterComplete();
    this.emit("encounter_complete", { record });
  }

  /**
   * Answers the choice screen.
   *
   * `increase` adds exactly five to the target; `stay` changes nothing. Neither
   * awards a bonus, because there is no progression bonus in the rules to award.
   */
  chooseSpeed(choice: SpeedChoice): EncounterRecord | null {
    const s = this.state;
    if (s.phase !== "speed_choice") return null;
    const record = s.pendingChoice;
    if (!record) return null;

    if (choice === "increase") s.targetWpm += 5;
    s.speedChoice = choice;
    record.speedChoice = choice;
    record.nextTargetWpm = s.targetWpm;
    s.pendingChoice = null;

    this.emit("encounter_complete", { record });
    return record;
  }

  /** Lays out the next encounter with whatever target is now in force. */
  beginNextEncounter(): void {
    this.beginEncounter(this.state, this.state.encounter + 1);
    this.emit("phase");
  }

  private gameOver(): void {
    if (this.state.phase === "gameover") return;
    this.state.phase = "gameover";
    this.stopLoop();
    sounds.playGameOver();
    this.emit("gameover");
  }

  // ── Persistence ─────────────────────────────────────────────────

  toSave(): SavedRun {
    const s = this.state;
    return {
      version: SAVE_VERSION,
      runId: s.runId,
      score: s.score,
      hp: s.hp,
      combo: s.combo,
      encounter: s.encounter,
      encounterEnemies: s.encounterEnemies,
      encounterKills: s.encounterKills,
      paragraphComplete: s.paragraphComplete,
      targetWpm: s.targetWpm,
      speedChoice: s.speedChoice,
      enemiesDefeated: s.enemiesDefeated,
      typingPos: s.typingPos,
      paragraph: s.paragraph,
      encounterParagraph: s.encounterParagraph,
      paragraphQueue: [...s.paragraphQueue],
      typedMarks: [...s.typedMarks],
      typedCorrect: s.typedCorrect,
      typedIncorrect: s.typedIncorrect,
      elapsedMs: s.elapsedMs,
      paragraphElapsedMs: s.paragraphElapsedMs,
      fireEnergy: s.fireEnergy,
      playerX: s.playerX,
      playerZ: s.playerZ,
      enemies: s.enemies
        .filter((e) => !e.dying)
        .map((e) => ({
          type: e.type,
          hp: e.hp,
          maxHp: e.maxHp,
          x: e.x,
          z: e.z,
          holdZ: e.holdZ,
          stance: e.stance,
        })),
      savedAt: Date.now(),
    };
  }
}

// ── Helpers ───────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame-rate independent angular approach, wrapping through ±π. */
function approachAngle(current: number, target: number, maxStep: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

/**
 * Rebuilds a run from a save.
 *
 * A save written before speed progression has no `targetWpm` and no
 * `encounter`; rather than discarding a run in progress the missing pieces are
 * filled in, and the roster is re-derived from the paragraph so the counter
 * still matches the field.
 */
export function restoreRun(saved: SavedRun): GameState {
  const s: GameState = {
    ...INITIAL_STATE,
    runId: saved.runId || newRunId(),
    score: saved.score ?? 0,
    hp: saved.hp ?? TUNING.playerMaxHp,
    combo: saved.combo ?? 0,
    encounter: saved.encounter ?? 1,
    enemiesDefeated: saved.enemiesDefeated ?? 0,
    targetWpm: saved.targetWpm ?? 5,
    speedChoice: saved.speedChoice ?? null,
    typedCorrect: saved.typedCorrect ?? 0,
    typedIncorrect: saved.typedIncorrect ?? 0,
    elapsedMs: saved.elapsedMs ?? 0,
    paragraphElapsedMs: saved.paragraphElapsedMs ?? 0,
    fireEnergy: saved.fireEnergy ?? 0,
    playerX: saved.playerX ?? 0,
    playerZ: PLAYER_Z,
  };

  const paragraph = saved.paragraph || saved.encounterParagraph || "";
  s.encounterParagraph = saved.encounterParagraph || paragraph;
  s.paragraph = paragraph;
  s.paragraphQueue = [...(saved.paragraphQueue ?? [])];
  s.typedMarks = [...(saved.typedMarks ?? [])];
  s.typingPos = Math.min(saved.typingPos ?? 0, paragraph.length);

  /* The roster is a function of the paragraph, so it is recomputed rather than
     trusted — a stale count from an older build cannot desynchronise the HUD. */
  const required = enemiesForParagraph(s.encounterParagraph);
  s.encounterEnemies = Math.max(required, saved.encounterEnemies ?? 0);
  s.encounterKills = Math.max(0, Math.min(s.encounterEnemies, saved.encounterKills ?? 0));
  s.paragraphComplete = saved.paragraphComplete ?? false;

  const now = performance.now();
  s.enemies = (saved.enemies ?? [])
    .filter((e) => e.stance !== "dying")
    .map((e) => ({
      id: uid(),
      type: e.type,
      hp: e.hp,
      maxHp: e.maxHp,
      x: e.x,
      z: e.z,
      holdZ: e.holdZ ?? -6,
      speed: TUNING.enemySpeed[e.type] * difficultyFor(s.encounter),
      stance: e.stance ?? "approach",
      alive: true,
      dying: false,
      dyingTime: 0,
      /* Staggered on resume, so nothing fires the instant the loop restarts. */
      nextAttackAt: now + 1400 + Math.random() * 2200,
      fireFlash: 0,
      hitFlash: 0,
      age: Math.random(),
      strideSeed: Math.random() * Math.PI * 2,
      facing: yawToward(e.x, e.z, s.playerX, s.playerZ),
    }));

  /*
   * Anything the save does not account for is still owed a spawn, or the
   * encounter could never complete: the roster is a promise, and resuming has
   * to keep it.
   */
  const owed = s.encounterEnemies - s.encounterKills - s.enemies.length;
  const roster = shuffle(rosterFor(Math.max(0, owed), s.encounter));
  for (const type of roster) {
    const enemy = makeEnemy(type, s.encounter, s.enemies.map((e) => e.x));
    enemy.nextAttackAt = now + 1600 + Math.random() * 2400;
    s.enemies.push(enemy);
  }

  return s;
}
