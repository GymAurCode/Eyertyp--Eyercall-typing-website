import type {
  BarrelRuntime,
  BulletRuntime,
  Checkpoint,
  EnemyRuntime,
  HudTarget,
  LevelDef,
  MapLayout,
  PlayerRuntime,
  RadarBlip,
  RunSummary,
  WordTier,
} from "./types";
import { buildMap } from "./mapBuilder";
import { MapPhysics } from "./MapPhysics";
import { EffectsSystem } from "./EffectsSystem";
import { DifficultyDirector } from "./DifficultyDirector";
import { EnemySpawner } from "./EnemySpawner";
import { EnemyAI } from "./EnemyAI";
import { TypingSystem } from "./TypingSystem";
import { ProjectileSystem } from "./ProjectileSystem";
import { CombatSystem } from "./CombatSystem";
import { PlayerController } from "./PlayerController";
import { LevelManager } from "./LevelManager";
import { CAMERA, GAME, WEAPON_NAMES, levelById } from "./levels";
import type { AudioManager } from "./AudioManager";
import {
  applyRun,
  clearCheckpoint,
  playerLevelForXp,
  rankForRun,
  saveCheckpoint,
  xpProgress,
} from "./persistence";
import { useTacticalStore } from "../state/useTacticalStore";
import type { AltTarget } from "../state/useTacticalStore";

export type EnginePhase =
  | "idle"
  | "wave"
  | "cleared"
  | "bossIntro"
  | "boss"
  | "victory"
  | "defeat";

export interface RunStats {
  score: number;
  kills: number;
  combo: number;
  comboT: number;
  bestCombo: number;
  typedCorrect: number;
  typedTotal: number;
  wordsTyped: number;
  damageTaken: number;
  enemiesFaced: number;
}

/*
 * The mutable runtime. React mounts it once, drives `update()` from a single
 * useFrame, reads entity arrays directly for rendering, and receives HUD data
 * through the store at ~10 Hz. Typing enters through `typeChar` on keydown, not
 * through the render loop, so input latency never depends on frame rate.
 */
export class GameEngine {
  readonly level: LevelDef;
  readonly map: MapLayout;
  readonly physics: MapPhysics;
  readonly audio: AudioManager;
  readonly store = useTacticalStore;
  readonly player: PlayerRuntime;
  readonly barrels: BarrelRuntime[];
  readonly enemies: EnemyRuntime[] = [];
  readonly bullets: BulletRuntime[] = [];
  readonly effects = new EffectsSystem();
  readonly difficulty = new DifficultyDirector();
  readonly spawner: EnemySpawner;
  readonly typing: TypingSystem;
  readonly ai: EnemyAI;
  readonly projectiles: ProjectileSystem;
  readonly combat: CombatSystem;
  readonly playerController: PlayerController;
  readonly levelManager: LevelManager;

  readonly stats: RunStats;
  phase: EnginePhase = "idle";
  time = 0;
  realTime = 0;
  timeScale = 1;
  fovTarget: number = CAMERA.fov;
  cameraShake = 0;
  waveIndex = 0;
  totalWaves: number;
  currentTier: WordTier;
  running = false;
  paused = false;
  finished = false;
  playMs = 0;

  private slowMoT = 0;
  private hudT = 0;
  private targetT = 0;
  private radarT = 0;
  private musicT = 0;
  private altSig = "";
  private targetSig = "";

  constructor(levelId: number, checkpoint: Checkpoint | null, audio: AudioManager) {
    const level = levelById(levelId);
    const cp = checkpoint && checkpoint.levelId === levelId ? checkpoint : null;
    this.level = level;
    this.map = buildMap(level);
    this.physics = new MapPhysics(this.map);
    this.audio = audio;
    this.barrels = this.map.barrels.map((barrel) => ({ ...barrel, alive: true }));
    this.totalWaves = level.waves.length + 1;
    this.waveIndex = cp ? Math.min(cp.waveIndex, level.waves.length) : 0;
    this.currentTier =
      level.waves[this.waveIndex]?.wordTier ?? level.boss.wordTier;

    this.stats = {
      score: cp?.score ?? 0,
      kills: cp?.kills ?? 0,
      combo: cp?.combo ?? 0,
      comboT: 0,
      bestCombo: cp?.bestCombo ?? 0,
      typedCorrect: cp?.typedCorrect ?? 0,
      typedTotal: cp?.typedTotal ?? 0,
      wordsTyped: cp?.wordsTyped ?? 0,
      damageTaken: cp?.damageTaken ?? 0,
      enemiesFaced: 0,
    };
    this.playMs = cp?.playMs ?? 0;

    this.player = {
      x: 0,
      y: 0,
      z: 6,
      hp: cp ? Math.max(1, Math.min(level.maxHp, cp.hp)) : level.maxHp,
      maxHp: level.maxHp,
      speed: GAME.playerSpeed,
      baseSpeed: GAME.playerSpeed,
      ammo: GAME.magSize,
      magSize: GAME.magSize,
      reserve: GAME.startReserve + (cp ? Math.max(0, cp.waveIndex) * GAME.waveReserve : 0),
      reloading: false,
      reloadT: 0,
      reloadTotal: GAME.reloadTime,
      dodge: null,
      dodgeCooldown: 0,
      lastDodgeDir: 1,
      hitFlash: 0,
      hitAnim: 0,
      recoil: 0,
      aimWeight: 0,
      muzzleFlash: 0,
      shotFlash: 0,
      shotAnim: 0,
      dead: false,
      deathT: 0,
      runPhase: 0,
      strafeDir: 0,
      shotsFired: 0,
      wordsCompleted: 0,
    };

    this.spawner = new EnemySpawner(this);
    this.typing = new TypingSystem(this);
    this.ai = new EnemyAI(this);
    this.projectiles = new ProjectileSystem(this);
    this.combat = new CombatSystem(this);
    this.playerController = new PlayerController(this);
    this.levelManager = new LevelManager(this, this.waveIndex);
    this.fovTarget = CAMERA.fov;
  }

  get multiplier(): number {
    return 1 + Math.min(GAME.maxComboMultiplier - 1, Math.floor(this.stats.combo / 4) * 0.5);
  }

  get bossEnemy(): EnemyRuntime | null {
    for (const enemy of this.enemies) {
      if (enemy.isBoss && !enemy.killed) return enemy;
    }
    return null;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.finished = false;
    this.audio.setDucked(false);
    this.audio.setSettings(this.store.getState().settings);
    this.onAudioUnlocked();
    this.levelManager.start();
    this.syncNow();
  }

  /** Called after a real gesture unlocks the AudioContext. */
  onAudioUnlocked(): void {
    if (!this.running) return;
    this.audio.startAmbient(this.ambientTheme());
    this.audio.startMusic(this.phase === "boss" || this.phase === "bossIntro" ? 2 : 1);
    this.audio.setMusicIntensity(this.musicIntensity());
  }

  pause(): void {
    if (!this.running || this.finished || this.paused) return;
    this.paused = true;
    this.audio.suspend();
  }

  resume(): void {
    if (!this.running || this.finished || !this.paused) return;
    this.paused = false;
    this.audio.resume();
    this.audio.setDucked(false);
  }

  acceptsTyping(): boolean {
    return (
      this.running &&
      !this.paused &&
      !this.finished &&
      !this.player.dead &&
      (this.phase === "wave" || this.phase === "boss")
    );
  }

  acceptsInput(): boolean {
    return (
      this.running &&
      !this.paused &&
      !this.finished &&
      !this.player.dead &&
      this.phase !== "victory" &&
      this.phase !== "defeat"
    );
  }

  update(rawDt: number): void {
    if (!this.running || this.paused || this.finished) return;
    // Playtime follows wall clock even when simulation steps are clamped, so a
    // slow machine cannot inflate WPM or cut the field-time stat.
    const frameReal = Math.min(0.5, Math.max(0, rawDt));
    const dtReal = Math.min(0.05, frameReal);
    this.realTime += frameReal;
    this.playMs += frameReal * 1000;

    if (this.slowMoT > 0) this.slowMoT = Math.max(0, this.slowMoT - dtReal);
    const desiredScale = this.slowMoT > 0 ? 0.34 : 1;
    this.timeScale += (desiredScale - this.timeScale) * Math.min(1, dtReal * 12);
    const dt = dtReal * this.timeScale;
    this.time += dt;

    this.playerController.update(dt);
    if (!this.finished) this.spawner.update();
    if (!this.finished) this.ai.update(dt);
    if (!this.finished) this.projectiles.update(dt);
    this.combat.update(dt);
    if (!this.finished) this.levelManager.update(dt, dtReal);
    this.effects.update(dt);
    this.cameraShake = Math.max(0, this.cameraShake - dtReal * 2.4);
    this.fovTarget =
      this.phase === "boss" || this.phase === "bossIntro" || this.phase === "victory"
        ? CAMERA.bossFov
        : CAMERA.fov;

    this.musicT += dtReal;
    if (this.musicT >= 0.8) {
      this.musicT = 0;
      this.audio.setMusicIntensity(this.musicIntensity());
    }

    this.hudT += dtReal;
    if (this.hudT >= 0.1) {
      this.hudT = 0;
      this.syncHud();
    }
    this.targetT += dtReal;
    if (this.targetT >= 0.12) {
      this.targetT = 0;
      this.syncTarget();
    }
    this.radarT += dtReal;
    if (this.radarT >= 0.2) {
      this.radarT = 0;
      this.syncRadar();
    }
  }

  /* ── Input ───────────────────────────────────────────────────────────── */

  typeChar(char: string): void {
    if (!this.acceptsTyping()) return;
    this.typing.type(char);
  }

  backspace(): void {
    if (!this.acceptsTyping()) return;
    this.typing.backspace();
  }

  dodge(): void {
    if (!this.acceptsInput()) return;
    this.playerController.triggerDodge();
  }

  setStrafe(dir: number): void {
    if (!this.acceptsInput()) {
      this.player.strafeDir = 0;
      return;
    }
    this.playerController.setStrafe(dir);
  }

  registerKeystroke(correct: boolean): void {
    this.stats.typedTotal += 1;
    if (correct) {
      this.stats.typedCorrect += 1;
      this.audio.key(true);
    }
    this.difficulty.recordKeystroke(correct);
    this.markTargetDirty();
  }

  onTyped(_enemy: EnemyRuntime): void {
    this.markTargetDirty();
  }

  onLocked(_enemy: EnemyRuntime): void {
    this.markTargetDirty();
  }

  onUnlocked(): void {
    this.markTargetDirty();
  }

  onWordComplete(enemy: EnemyRuntime): void {
    this.combat.completeWord(enemy);
    this.markTargetDirty();
  }

  onMissedKeystroke(): void {
    this.audio.error();
    this.store.getState().pulseError();
    this.cameraShake = Math.min(0.2, this.cameraShake + 0.02);
  }

  onWrongKeystroke(): void {
    this.audio.error();
    this.store.getState().pulseError();
  }

  fireEnemyShot(enemy: EnemyRuntime, count: number): void {
    this.projectiles.spawnVolley(enemy, count);
    if (enemy.isBoss) {
      this.cameraShake = Math.min(0.8, this.cameraShake + 0.16);
    }
  }

  /* ── Shared runtime helpers ──────────────────────────────────────────── */

  markTargetDirty(): void {
    this.targetT = 1;
  }

  enemyById(id: number): EnemyRuntime | null {
    for (const enemy of this.enemies) {
      if (enemy.id === id) return enemy;
    }
    return null;
  }

  aliveEnemies(): EnemyRuntime[] {
    return this.enemies.filter((enemy) => !enemy.killed && enemy.hp > 0);
  }

  addScore(amount: number): void {
    this.stats.score += Math.max(0, Math.round(amount));
  }

  heal(amount: number): void {
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
  }

  addReserve(amount: number): void {
    this.player.reserve += amount;
  }

  refillMag(): void {
    this.player.ammo = this.player.magSize;
    this.player.reloading = false;
    this.player.reloadT = 0;
  }

  saveCheckpoint(): void {
    if (this.player.dead || this.finished) return;
    const cp: Checkpoint = {
      levelId: this.level.id,
      waveIndex: this.waveIndex,
      hp: Math.round(this.player.hp),
      score: this.stats.score,
      kills: this.stats.kills,
      combo: this.stats.combo,
      bestCombo: this.stats.bestCombo,
      typedCorrect: this.stats.typedCorrect,
      typedTotal: this.stats.typedTotal,
      playMs: Math.round(this.playMs),
      wordsTyped: this.stats.wordsTyped,
      damageTaken: this.stats.damageTaken,
      savedAt: Date.now(),
    };
    saveCheckpoint(cp);
    this.store.getState().setCheckpoint(cp);
  }

  enterVictory(): void {
    this.slowMoT = 1.7;
    this.player.speed = 0;
    this.projectiles.clear();
    this.spawner.clear();
    this.effects.ring(this.player.x, 0.12, this.player.z - 3, 8, "#43C0B1", false);
    this.audio.setDucked(true);
    this.audio.setMusicIntensity(2);
    this.audio.missionComplete();
    this.store.getState().setSlowMo(true);
    this.store.getState().notify({
      title: "MISSION COMPLETE",
      detail: `${this.level.name} secured`,
      tone: "good",
    });
    this.syncNow();
  }

  finish(completed: boolean): void {
    if (this.finished) return;
    this.finished = true;
    this.running = false;
    this.player.speed = 0;
    this.store.getState().setSlowMo(false);
    this.store.getState().setTarget(null);
    this.store.getState().setAltTargets([]);
    this.store.getState().setBossBanner(null);
    this.store.getState().setWaveBanner(null);

    const accuracy =
      this.stats.typedTotal > 0
        ? clamp((this.stats.typedCorrect / this.stats.typedTotal) * 100, 0, 100)
        : 100;
    const minutes = Math.max(this.playMs / 60000, 1 / 120);
    const wpm = Math.round(this.stats.typedCorrect / 5 / minutes);
    const hpRatio = this.player.hp / this.player.maxHp;
    const summary: RunSummary = {
      levelId: this.level.id,
      levelName: this.level.name,
      completed,
      score: Math.round(this.stats.score),
      kills: this.stats.kills,
      wpm,
      accuracy,
      bestCombo: this.stats.bestCombo,
      playMs: Math.round(this.playMs),
      damageTaken: Math.round(this.stats.damageTaken),
      wordsTyped: this.stats.wordsTyped,
      enemiesFaced: this.stats.enemiesFaced,
      typedCorrect: this.stats.typedCorrect,
      typedTotal: this.stats.typedTotal,
      rank: rankForRun(completed, accuracy, hpRatio, this.stats.score),
      xpGained: 0,
      playerLevel: 0,
    };

    const { profile, xpGained } = applyRun(this.store.getState().profile, summary);
    summary.xpGained = xpGained;
    summary.playerLevel = playerLevelForXp(profile.xp);
    this.store.getState().setProfile(profile);

    if (completed) {
      clearCheckpoint();
      this.store.getState().setCheckpoint(null);
      this.audio.setDucked(false);
    } else {
      this.audio.setDucked(true);
    }
    this.audio.setMusicIntensity(0);
    this.store.getState().setResult(summary);
    this.store.getState().setScreen(completed ? "complete" : "gameover");
  }

  syncNow(): void {
    this.hudT = 0;
    this.targetT = 0;
    this.radarT = 0;
    this.syncHud();
    this.syncTarget(true);
    this.syncRadar();
  }

  dispose(): void {
    this.running = false;
    this.paused = true;
    this.finished = true;
    this.projectiles.clear();
    this.enemies.length = 0;
    this.effects.clear();
    this.store.getState().setSlowMo(false);
    this.audio.setDucked(false);
    this.audio.setMusicIntensity(0);
  }

  /* ── HUD projection ──────────────────────────────────────────────────── */

  private musicIntensity(): number {
    if (this.phase === "boss" || this.phase === "bossIntro") return 2;
    return this.aliveEnemies().length > 0 ? 1 : 0;
  }

  private ambientTheme(): string {
    if (this.level.theme.weather === "night") return "night";
    return this.level.theme.key;
  }

  private syncHud(): void {
    const state = this.store.getState();
    const profile = state.profile;
    const p = this.player;
    const waves = this.level.waves;
    const boss = this.bossEnemy;
    const bossPhase = this.phase === "boss" || this.phase === "bossIntro";
    const bossLinked = bossPhase || this.phase === "victory";
    const alive = this.aliveEnemies().length;
    const remaining = alive + this.spawner.pendingCount;
    const accuracy =
      this.stats.typedTotal > 0
        ? (this.stats.typedCorrect / this.stats.typedTotal) * 100
        : 100;
    const minutes = Math.max(this.playMs / 60000, 1 / 120);
    const wpm = Math.round(this.stats.typedCorrect / 5 / minutes);
    const wave = waves[Math.min(this.waveIndex, waves.length - 1)];
    const xp = xpProgress(profile.xp);

    let missionProgress = 0;
    if (this.phase === "victory") {
      missionProgress = 100;
    } else if (this.waveIndex >= waves.length) {
      const frac = boss ? 1 - boss.hp / boss.maxHp : 0;
      missionProgress = clamp(((waves.length + frac) / this.totalWaves) * 100, 0, 100);
    } else {
      const frac = this.levelManager.phase === "cleared" ? 1 : 0.4;
      missionProgress = clamp(((this.waveIndex + frac) / this.totalWaves) * 100, 0, 100);
    }

    let threat = 0;
    for (const enemy of this.enemies) {
      if (enemy.killed || enemy.hp <= 0) continue;
      const urgency =
        enemy.state === "firing"
          ? 1
          : clamp(1 - enemy.timer / Math.max(0.01, enemy.timerTotal), 0, 1);
      threat = Math.max(threat, urgency);
    }
    for (const bullet of this.bullets) {
      if (bullet.dead || bullet.owner !== "enemy") continue;
      const distance = Math.hypot(bullet.x - p.x, bullet.z - p.z);
      if (distance < 18) threat = Math.max(threat, 1 - distance / 24);
    }

    state.syncHud({
      callsign: profile.callsign,
      playerLevel: playerLevelForXp(profile.xp),
      xp: xp.into,
      xpToNext: xp.need,
      hp: Math.max(0, Math.round(p.hp)),
      maxHp: p.maxHp,
      levelId: this.level.id,
      levelName: this.level.name,
      levelCodename: this.level.codename,
      wave: bossLinked ? this.totalWaves : Math.min(waves.length, this.waveIndex + 1),
      totalWaves: this.totalWaves,
      waveName: bossLinked ? this.level.boss.name : wave.name,
      objective:
        this.phase === "victory"
          ? `${this.level.boss.name} DOWN // SECTOR SECURED`
          : bossPhase
            ? `NEUTRALIZE ${this.level.boss.name}`
            : this.levelManager.phase === "cleared"
              ? "REGROUP // ADVANCE"
              : wave.objective,
      remaining,
      kills: this.stats.kills,
      score: Math.round(this.stats.score),
      wpm,
      accuracy: Math.round(accuracy * 10) / 10,
      combo: this.stats.combo,
      multiplier: this.multiplier,
      ammo: p.ammo,
      magSize: p.magSize,
      reserve: p.reserve,
      reloading: p.reloading,
      reloadProgress: p.reloading
        ? clamp(p.reloadT / Math.max(0.01, p.reloadTotal), 0, 1)
        : 1,
      weaponName: WEAPON_NAMES.carbine,
      threat: Math.round(clamp(threat, 0, 1) * 100),
      dodge: p.dodge ? "rolling" : p.dodgeCooldown > 0 ? "recovering" : "ready",
      slowMo: this.slowMoT > 0,
      bossActive: Boolean(boss) && (this.phase === "boss" || this.phase === "bossIntro"),
      bossName: boss?.bossName ?? this.level.boss.name,
      bossHealth: boss?.hp ?? 0,
      bossMaxHealth: boss?.maxHp ?? this.level.boss.health,
      bossPhase: boss?.phase ?? 1,
      bossPhases: boss?.phases ?? this.level.boss.phases,
      activeEnemyCount: alive,
      missionProgress,
      fps: state.fps || state.hud.fps,
    });
  }

  private syncTarget(force = false): void {
    const state = this.store.getState();
    const enemy = this.typing.locked;
    const target = enemy ? this.buildTarget(enemy) : null;
    const sig = target
      ? `${target.id}:${target.typed}:${target.hp}:${target.word}:${target.remaining.toFixed(1)}:${target.wrongChar}`
      : "none";
    if (force || sig !== this.targetSig) {
      this.targetSig = sig;
      state.setTarget(target);
    }

    const alts: AltTarget[] = [];
    for (const other of this.enemies) {
      if (other.killed || other.hp <= 0 || other.id === enemy?.id) continue;
      if (!other.word) continue;
      if (other.state === "entering" && other.entrance < 0.5) continue;
      alts.push({
        id: other.id,
        name: other.isBoss ? other.bossName ?? "COMMANDER" : other.arch.name,
        char: other.word[0],
        threat: Math.round(
          clamp(1 - other.timer / Math.max(0.01, other.timerTotal), 0, 1) * 100,
        ),
      });
    }
    alts.sort((a, b) => b.threat - a.threat);
    const altSig = alts
      .slice(0, 5)
      .map((alt) => `${alt.id}${alt.char}${alt.threat}`)
      .join("|");
    if (altSig !== this.altSig) {
      this.altSig = altSig;
      state.setAltTargets(alts.slice(0, 5));
    }
  }

  private buildTarget(enemy: EnemyRuntime): HudTarget {
    const p = this.player;
    return {
      id: enemy.id,
      name: enemy.isBoss ? enemy.bossName ?? enemy.arch.name : enemy.arch.name,
      kind: enemy.kind,
      word: enemy.word,
      typed: enemy.typed,
      wrongChar: this.typing.lockedId === enemy.id ? this.typing.recentWrong() : "",
      hp: Math.max(0, enemy.hp),
      maxHp: enemy.maxHp,
      remaining: Math.max(0, enemy.timer),
      total: Math.max(0.01, enemy.timerTotal),
      threat: clamp(1 - enemy.timer / Math.max(0.01, enemy.timerTotal), 0, 1),
      distance: Math.hypot(enemy.x - p.x, enemy.z - p.z),
      isBoss: enemy.isBoss,
      locked: true,
      state: enemy.state,
      phase: enemy.phase,
      phases: enemy.phases,
      bossName: enemy.bossName,
      bossCallsign: enemy.bossCallsign,
    };
  }

  private syncRadar(): void {
    const p = this.player;
    const blips: RadarBlip[] = [];
    for (const enemy of this.enemies) {
      if (enemy.killed || enemy.hp <= 0) continue;
      blips.push({
        id: enemy.id,
        rx: clamp((enemy.x - p.x) / 22, -1, 1),
        ry: clamp((p.z - enemy.z) / 55, -1, 1),
        kind: enemy.isBoss ? "boss" : "enemy",
        threat: clamp(1 - enemy.timer / Math.max(0.01, enemy.timerTotal), 0, 1),
      });
      if (blips.length >= 7) break;
    }
    for (const bullet of this.bullets) {
      if (bullet.dead || bullet.owner !== "enemy") continue;
      const distance = Math.hypot(bullet.x - p.x, bullet.z - p.z);
      if (distance > 22) continue;
      blips.push({
        id: 100000 + bullet.id,
        rx: clamp((bullet.x - p.x) / 22, -1, 1),
        ry: clamp((p.z - bullet.z) / 55, -1, 1),
        kind: "bullet",
        threat: 1,
      });
      if (blips.length >= 9) break;
    }
    this.store.getState().setRadar(blips);
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
