import { GAME } from "./levels";
import type { BarrelRuntime, EnemyRuntime } from "./types";
import type { GameEngine } from "./GameEngine";

/*
 * Damage, kills, score and barrels.
 *
 * A completed word resolves as an automatic aimed burst: muzzle flash, tracer,
 * recoil and a hit on the locked soldier. Enemy fire is the opposite — a real
 * projectile that has to travel, can hit cover, and can be dodged. Multi-stage
 * enemies expose a fresh word after every hit; bosses change phase and become
 * briefly invulnerable while they do it.
 */
export class CombatSystem {
  constructor(private engine: GameEngine) {}

  completeWord(enemy: EnemyRuntime): void {
    const engine = this.engine;
    if (enemy.killed || enemy.hp <= 0) return;
    const p = engine.player;
    const muzzle = {
      x: p.x + 0.26,
      y: 1.38,
      z: p.z - 0.62,
    };
    const target = {
      x: enemy.x + (enemy.id % 3 - 1) * 0.08,
      y: 1.12 * enemy.scale,
      z: enemy.z,
    };

    p.ammo = Math.max(0, p.ammo - 1);
    p.shotsFired += 1;
    p.muzzleFlash = 1;
    p.shotFlash = 1;
    p.shotAnim = 0.26;
    p.recoil = 1;
    engine.cameraShake = Math.min(0.4, engine.cameraShake + 0.055);
    engine.effects.muzzle(muzzle.x, muzzle.y, muzzle.z);
    engine.effects.tracer(muzzle.x, muzzle.y, muzzle.z, target.x, target.y, target.z);
    engine.effects.impact(target.x, target.y, target.z, 0, 0.2, 1, enemy.arch.accent);
    engine.audio.playerShot();

    engine.stats.wordsTyped += 1;
    p.wordsCompleted += 1;
    const reaction = Math.max(0.18, engine.time - enemy.wordStartedAt);
    engine.difficulty.recordReaction(reaction);

    engine.stats.combo += 1;
    engine.stats.comboT = GAME.comboWindow;
    engine.stats.bestCombo = Math.max(engine.stats.bestCombo, engine.stats.combo);
    engine.difficulty.recordCombo(engine.stats.combo);
    const mult = engine.multiplier;
    engine.addScore(Math.round((42 + enemy.word.length * 8 + enemy.arch.xp * 0.18) * mult));

    if (engine.stats.combo > 1 && engine.stats.combo % 4 === 0) {
      engine.audio.combo(engine.stats.combo);
      engine.store.getState().notify({
        title: `STREAK x${engine.stats.combo}`,
        detail: `Score multiplier ${mult.toFixed(2)}x`,
        tone: "good",
      });
    }

    this.applyHit(enemy, "rifle");
    engine.playerController.ensureAmmo();
    engine.markTargetDirty();
  }

  applyHit(enemy: EnemyRuntime, by: "rifle" | "barrel"): void {
    const engine = this.engine;
    if (enemy.killed || enemy.hp <= 0) return;

    enemy.hp -= 1;
    enemy.hitFlash = 1;
    enemy.damageFlashTint = 1;
    enemy.state = "staggered";
    enemy.stateT = 0;
    engine.effects.blood(enemy.x, 1.1 * enemy.scale, enemy.z);
    engine.audio.enemyHit();

    if (enemy.hp <= 0) {
      this.killEnemy(enemy, by);
      return;
    }

    if (enemy.isBoss) {
      const segment = enemy.maxHp / enemy.phases;
      const nextPhase = Math.min(
        enemy.phases,
        1 + Math.floor((enemy.maxHp - enemy.hp) / segment),
      );
      if (nextPhase > enemy.phase) {
        enemy.phase = nextPhase;
        engine.effects.ring(enemy.x, 0.12, enemy.z, 5.2, enemy.arch.accent, false);
        engine.effects.ring(enemy.x, enemy.y + 1, enemy.z, 3.4, "#FFFFFF", true);
        engine.effects.burst(enemy.x, 1.1, enemy.z, enemy.arch.accent, 24, 6.5, {
          size: 0.12,
          gravity: 2,
          ttl: 0.7,
        });
        engine.cameraShake = Math.min(0.9, engine.cameraShake + 0.55);
        engine.audio.phaseChange();
        engine.store.getState().notify({
          title: `PHASE ${enemy.phase} // ${enemy.bossName ?? "BOSS"}`,
          detail: "Armour re-engaged — keep typing",
          tone: "crit",
        });
      }
    }

    engine.spawner.assignWord(enemy);
    engine.markTargetDirty();
  }

  killEnemy(enemy: EnemyRuntime, by: "rifle" | "barrel"): void {
    const engine = this.engine;
    if (enemy.killed) return;
    enemy.killed = true;
    enemy.hp = 0;
    enemy.killedBy = by;
    enemy.state = "dying";
    enemy.stateT = 0;
    enemy.deathAt = engine.time;
    enemy.removeAt = engine.time + 3.6;
    enemy.word = "";
    enemy.typed = 0;

    engine.stats.kills += 1;
    const mult = engine.multiplier;
    const base = enemy.isBoss
      ? 2400
      : Math.round(80 + enemy.arch.xp * 0.55 + enemy.arch.distance[0] * 2);
    const reward = Math.round(base * (by === "barrel" ? 0.7 : 1) * mult);
    engine.addScore(reward);

    engine.effects.blood(enemy.x, 1.15 * enemy.scale, enemy.z, "#353535");
    engine.effects.dust(
      enemy.x,
      0.08,
      enemy.z,
      engine.level.theme.dustColor,
      10,
      1.4,
    );
    engine.effects.text(
      enemy.x,
      1.9 * enemy.scale,
      enemy.z,
      `+${reward}`,
      enemy.isBoss ? "#7E7E7E" : "#E7E7E7",
      enemy.isBoss ? 1.8 : 1,
    );
    engine.effects.ring(
      enemy.x,
      0.1,
      enemy.z,
      enemy.isBoss ? 6 : 1.6,
      enemy.arch.accent,
      false,
    );
    engine.audio.enemyDeath(enemy.isBoss || enemy.kind === "heavy");
    engine.store.getState().pulseKill();
    engine.cameraShake = Math.min(0.8, engine.cameraShake + (enemy.isBoss ? 0.6 : 0.14));

    if (engine.typing.lockedId === enemy.id) engine.typing.unlock();

    if (enemy.isBoss) {
      engine.store.getState().notify({
        title: enemy.bossName ? `${enemy.bossName} ELIMINATED` : "BOSS ELIMINATED",
        detail: `+${reward} PTS`,
        tone: "crit",
      });
      engine.levelManager.onBossKilled();
    } else if (
      enemy.kind === "heavy" ||
      enemy.kind === "sniper" ||
      by === "barrel"
    ) {
      engine.store.getState().notify({
        title: by === "barrel" ? "BARREL KILL" : `${enemy.arch.name} DOWN`,
        detail: `+${reward} PTS`,
        tone: by === "barrel" ? "warn" : "good",
      });
    }

    engine.markTargetDirty();
  }

  damagePlayer(amount: number): void {
    const engine = this.engine;
    const p = engine.player;
    if (p.dead || amount <= 0) return;
    p.hp = Math.max(0, p.hp - amount);
    p.hitFlash = 1;
    p.hitAnim = 0.36;
    engine.stats.damageTaken += amount;
    engine.difficulty.recordHitTaken(amount / p.maxHp);
    engine.stats.combo = 0;
    engine.stats.comboT = 0;
    engine.cameraShake = Math.min(1, engine.cameraShake + 0.42);
    engine.audio.hitPlayer();
    engine.store.getState().pulseHit();
    engine.effects.text(p.x, 1.8, p.z + 0.5, `-${amount}`, "#7D7D7D", 1.1);
    engine.effects.burst(p.x, 1.1, p.z, "#333333", 10, 2.6, {
      size: 0.06,
      gravity: 6,
      ttl: 0.5,
    });
    if (p.hp <= 0) this.killPlayer();
    engine.markTargetDirty();
  }

  killPlayer(): void {
    const engine = this.engine;
    const p = engine.player;
    if (p.dead) return;
    p.dead = true;
    p.speed = 0;
    p.deathT = 0;
    p.dodge = null;
    p.reloading = false;
    engine.typing.unlock();
    engine.audio.playerDeath();
    engine.audio.setDucked(true);
    engine.store.getState().notify({
      title: "OPERATOR DOWN",
      detail: "Extraction failed",
      tone: "bad",
    });
    engine.levelManager.onPlayerDeath();
  }

  explodeBarrel(barrel: BarrelRuntime, depth = 0): void {
    const engine = this.engine;
    if (!barrel.alive || depth > 3) return;
    barrel.alive = false;
    const x = barrel.x;
    const z = barrel.z;
    engine.effects.explosion(x, 0.9, z);
    engine.audio.explosion();
    engine.cameraShake = Math.min(1, engine.cameraShake + 0.85);
    engine.addScore(60);

    for (const enemy of engine.enemies) {
      if (enemy.killed || enemy.hp <= 0) continue;
      const distance = Math.hypot(enemy.x - x, enemy.z - z);
      if (distance > 6.5) continue;
      enemy.hp -= enemy.isBoss ? 1 : 2;
      enemy.hitFlash = 1;
      enemy.damageFlashTint = 1;
      if (enemy.hp <= 0) {
        this.killEnemy(enemy, "barrel");
      } else {
        enemy.state = "staggered";
        enemy.stateT = 0;
        engine.spawner.assignWord(enemy);
      }
    }

    const player = engine.player;
    if (!player.dead && Math.hypot(player.x - x, player.z - z) < 5.5) {
      this.damagePlayer(16);
    }

    for (const other of engine.barrels) {
      if (!other.alive) continue;
      if (Math.hypot(other.x - x, other.z - z) < 5.2) {
        this.explodeBarrel(other, depth + 1);
      }
    }
    engine.markTargetDirty();
  }

  update(dt: number): void {
    const stats = this.engine.stats;
    if (stats.comboT > 0) {
      stats.comboT -= dt;
      if (stats.comboT <= 0) {
        stats.comboT = 0;
        stats.combo = 0;
      }
    }
  }
}
