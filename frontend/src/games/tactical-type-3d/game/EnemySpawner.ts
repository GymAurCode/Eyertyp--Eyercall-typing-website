import type {
  BossDef,
  EnemyArchetype,
  EnemyKind,
  EnemyRuntime,
  SpawnDef,
  WaveDef,
  WordTier,
} from "./types";
import { ENEMY_ARCHETYPES, GAME } from "./levels";
import { chooseWord } from "./words";
import { RNG } from "./rng";
import type { GameEngine } from "./GameEngine";

interface PendingSpawn {
  kind: EnemyKind;
  at: number;
  x: number;
  distance: number;
}

/*
 * Schedules the soldiers and gives them their words.
 *
 * Every live word has a distinct first letter, which is what makes the "type
 * the first letter to lock" gesture unambiguous. Delays inside a wave are
 * compressed or stretched by the difficulty director.
 */
export class EnemySpawner {
  private pending: PendingSpawn[] = [];
  private nextId = 1;
  private rng = new RNG(0x51a7e);
  tier: WordTier = 0;

  constructor(private engine: GameEngine) {}

  get pendingCount(): number {
    return this.pending.length;
  }

  queueWave(wave: WaveDef): void {
    this.tier = wave.wordTier;
    this.pending = wave.spawns.map((spawn) => this.makePending(spawn, wave.wordTier));
  }

  private makePending(spawn: SpawnDef, tier: WordTier): PendingSpawn {
    const arch = ENEMY_ARCHETYPES[spawn.kind];
    const pace = this.engine.difficulty.spawnPace;
    const distance =
      spawn.distance ??
      this.rng.range(arch.distance[0], arch.distance[1]) +
        (tier > 1 ? 1.5 : 0);
    return {
      kind: spawn.kind,
      at: this.engine.time + (spawn.delay ?? 0) * pace,
      x: spawn.x ?? this.rng.range(-GAME.laneLimit + 0.5, GAME.laneLimit - 0.5),
      distance,
    };
  }

  clear(): void {
    this.pending.length = 0;
  }

  update(): void {
    if (this.pending.length === 0) return;
    const now = this.engine.time;
    for (let i = this.pending.length - 1; i >= 0; i -= 1) {
      const spawn = this.pending[i];
      if (spawn.at > now) continue;
      this.pending.splice(i, 1);
      this.spawn(spawn.kind, spawn.x, spawn.distance);
    }
  }

  spawn(kind: EnemyKind, x?: number, distance?: number): EnemyRuntime {
    const engine = this.engine;
    const arch = ENEMY_ARCHETYPES[kind];
    const player = engine.player;
    const dist = distance ?? this.rng.range(arch.distance[0], arch.distance[1]);
    const desiredX = clamp(
      x ?? player.x + this.rng.range(-GAME.laneLimit + 0.4, GAME.laneLimit - 0.4),
      -GAME.laneLimit + 0.3,
      GAME.laneLimit - 0.3,
    );
    const desiredZ = clampZ(player.z - dist, engine.map.length);
    const enemy = this.buildEnemy(kind, arch, desiredX, desiredZ, this.tier);
    engine.enemies.push(enemy);
    engine.stats.enemiesFaced += 1;
    engine.effects.dust(desiredX, 0.1, desiredZ - 5, engine.level.theme.dustColor, 8, 1.2);
    return enemy;
  }

  spawnBoss(def: BossDef): EnemyRuntime {
    const engine = this.engine;
    const arch = ENEMY_ARCHETYPES.boss;
    const x = clamp(engine.player.x * -0.3, -3.4, 3.4);
    const desiredZ = clampZ(engine.player.z - 27, engine.map.length);
    const enemy = this.buildEnemy("boss", arch, x, desiredZ, def.wordTier);
    enemy.isBoss = true;
    enemy.bossName = def.name;
    enemy.bossCallsign = def.callsign;
    enemy.hp = def.health;
    enemy.maxHp = def.health;
    enemy.phases = def.phases;
    enemy.phase = 1;
    enemy.invulnUntil = engine.time + 4;
    enemy.timerTotal = (arch.countdown + 1.2) * engine.level.timerScale;
    enemy.timer = enemy.timerTotal;
    // No word until the entrance cinematic ends; the HUD would otherwise offer
    // a target the player cannot actually damage during the intro.
    enemy.word = "";
    enemy.typed = 0;
    enemy.wordStartedAt = engine.time;
    // Walk in from further back for the cinematic beat.
    enemy.z = clampZ(desiredZ - 11, engine.map.length);
    engine.enemies.push(enemy);
    engine.stats.enemiesFaced += 1;
    engine.effects.dust(x, 0.15, enemy.z, engine.level.theme.dustColor, 22, 2.2);
    return enemy;
  }

  assignWord(enemy: EnemyRuntime, tier?: WordTier): void {
    const useTier = tier ?? this.tier;
    enemy.word = this.pickWord(useTier, enemy.id);
    enemy.typed = 0;
    enemy.wordStartedAt = this.engine.time;
    enemy.timerTotal = this.timerFor(enemy);
    enemy.timer = enemy.timerTotal;
  }

  private timerFor(enemy: EnemyRuntime): number {
    const base = enemy.arch.countdown * this.engine.level.timerScale;
    const adaptive = this.engine.difficulty.timerScale;
    const phasePressure = enemy.isBoss ? 1 - (enemy.phase - 1) * 0.1 : 1;
    return Math.max(2.2, base * adaptive * phasePressure * this.rng.range(0.94, 1.06));
  }

  private pickWord(tier: WordTier, excludeId?: number): string {
    const used = new Set<string>();
    for (const other of this.engine.enemies) {
      if (other.id === excludeId) continue;
      if (other.hp <= 0 || other.word.length === 0) continue;
      used.add(other.word[0]);
    }
    return chooseWord(tier, used, this.rng);
  }

  private buildEnemy(
    kind: EnemyKind,
    arch: EnemyArchetype,
    desiredX: number,
    desiredZ: number,
    tier: WordTier,
  ): EnemyRuntime {
    const engine = this.engine;
    const timer = arch.countdown * engine.level.timerScale * engine.difficulty.timerScale;
    const word = this.pickWord(tier);
    const id = this.nextId++;
    const spawnZ = clampZ(desiredZ - (kind === "boss" ? 0 : 5), engine.map.length);
    return {
      id,
      kind,
      arch,
      x: desiredX,
      y: 0,
      z: spawnZ,
      baseX: desiredX,
      yaw: 0,
      scale: arch.scale,
      hp: arch.hp,
      maxHp: arch.hp,
      state: "entering",
      stateT: 0,
      timer,
      timerTotal: timer,
      word,
      typed: 0,
      wordStartedAt: engine.time,
      wordCountdown: timer,
      fireFlash: 0,
      hitFlash: 0,
      aim: 0,
      isBoss: kind === "boss",
      phase: 1,
      phases: 1,
      invulnUntil: 0,
      coverSide: this.rng.chance(0.5) ? 1 : -1,
      nextStrafeAt: engine.time + this.rng.range(2.2, 4.6),
      strafeDir: this.rng.chance(0.5) ? 1 : -1,
      strafeUntil: 0,
      desiredX,
      desiredZ,
      spawnedAt: engine.time,
      lastFireAt: 0,
      burstLeft: 0,
      killed: false,
      killedBy: "rifle",
      damageFlashTint: 0,
      deathAt: 0,
      removeAt: 0,
      entrance: 0,
    };
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clampZ(z: number, length: number): number {
  const far = -length + 10;
  return z < far ? far : z > 10 ? 10 : z;
}
