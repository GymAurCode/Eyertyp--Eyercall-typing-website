import { GAME } from "./levels";
import type { EnemyRuntime } from "./types";
import type { GameEngine } from "./GameEngine";

/*
 * Enemy positioning and trigger discipline.
 *
 * Enemies jog into a standoff in front of the runner, strafe between lanes so
 * the player cannot just memorise a silhouette, retreat when the runner closes
 * inside their minimum range, and fire on their own countdown. The countdown
 * is the word's deadline: let it reach zero and a real projectile is launched
 * at the player, whether the word is finished or not.
 */
export class EnemyAI {
  constructor(private engine: GameEngine) {}

  update(dt: number): void {
    const engine = this.engine;
    const player = engine.player;
    const pdx = player.x;
    const pz = player.z;

    for (let i = engine.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = engine.enemies[i];
      if (enemy.state === "dying" || enemy.state === "dead") {
        if (engine.time >= enemy.removeAt) {
          engine.enemies.splice(i, 1);
        }
        continue;
      }

      enemy.fireFlash = Math.max(0, enemy.fireFlash - dt * 4.5);
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 3.2);
      enemy.damageFlashTint = Math.max(0, enemy.damageFlashTint - dt * 2.4);
      enemy.stateT += dt;

      const dx = pdx - enemy.x;
      const dz = pz - enemy.z;
      enemy.yaw = Math.atan2(dx, dz);

      if (player.dead) {
        enemy.aim += (1 - enemy.aim) * Math.min(1, dt * 4);
        continue;
      }

      if (enemy.state === "entering") {
        enemy.entrance = Math.min(1, enemy.entrance + dt / 1.6);
        enemy.aim += (1 - enemy.aim) * Math.min(1, dt * 3);
        const arrived = this.moveToward(enemy, enemy.desiredX, enemy.desiredZ, 4.4, dt);
        if (arrived || enemy.entrance >= 1) {
          enemy.state = "aiming";
          enemy.stateT = 0;
          enemy.entrance = 1;
          enemy.desiredX = enemy.x;
          enemy.desiredZ = enemy.z;
          enemy.timer = Math.min(enemy.timer, enemy.timerTotal);
        }
        continue;
      }

      // Continuous standoff and lateral shuffle.
      const minRange = enemy.arch.kind === "sniper" ? 15 : enemy.arch.kind === "boss" ? 18 : 11;
      if (pz - enemy.z < minRange) {
        enemy.desiredZ = clampZ(pz - (minRange + 6), engine.map.length);
      }

      if (engine.time >= enemy.nextStrafeAt) {
        enemy.strafeDir = enemy.strafeDir === 1 ? -1 : 1;
        const towardPlayer = clamp(pdx - enemy.baseX, -1.6, 1.6);
        enemy.baseX = clamp(enemy.baseX + towardPlayer * 0.35, -GAME.laneLimit + 0.6, GAME.laneLimit - 0.6);
        const reach = enemy.kind === "sniper" ? 0.8 : 1.5;
        enemy.desiredX = clamp(
          enemy.baseX + enemy.strafeDir * reach * (0.6 + (enemy.id % 3) * 0.2),
          -GAME.laneLimit + 0.4,
          GAME.laneLimit - 0.4,
        );
        enemy.nextStrafeAt = engine.time + (enemy.isBoss ? 2.2 : 2.6 + (enemy.id % 4) * 0.7);
        enemy.strafeUntil = engine.time + 1.1;
      }

      const speed = enemy.isBoss ? 1.35 : enemy.kind === "sniper" ? 1.7 : 2.2;
      this.moveToward(enemy, enemy.desiredX, enemy.desiredZ, speed, dt);

      const targetAim = enemy.state === "firing" ? 1 : 0.82;
      enemy.aim += (targetAim - enemy.aim) * Math.min(1, dt * 5);

      if (enemy.state === "staggered") {
        if (enemy.stateT >= 0.46) {
          enemy.state = "aiming";
          enemy.stateT = 0;
        }
        continue;
      }

      if (enemy.state === "firing") {
        if (enemy.stateT >= (enemy.isBoss ? 0.52 : 0.3)) {
          enemy.state = "aiming";
          enemy.stateT = 0;
        }
        continue;
      }

      // aiming: the word timer is also the firing deadline.
      if (engine.time < enemy.invulnUntil) continue;
      if (enemy.kind === "sniper") {
        enemy.timer -= dt * 0.94;
      } else if (enemy.isBoss) {
        enemy.timer -= dt * (1 + (enemy.phase - 1) * 0.08);
      } else {
        enemy.timer -= dt;
      }
      enemy.wordCountdown = Math.max(0, enemy.timer);
      if (enemy.timer > 0) continue;

      this.fire(enemy);
    }
  }

  private fire(enemy: EnemyRuntime): void {
    const engine = this.engine;
    enemy.state = "firing";
    enemy.stateT = 0;
    enemy.fireFlash = 1;
    const bossPhase = enemy.isBoss ? enemy.phase : 0;
    const shots = enemy.isBoss ? (bossPhase >= 3 ? 5 : bossPhase === 2 ? 3 : 1) : enemy.kind === "heavy" ? 2 : 1;
    engine.fireEnemyShot(enemy, shots);
    const refire = enemy.arch.refire * engine.level.timerScale * engine.difficulty.timerScale;
    const phaseFactor = enemy.isBoss ? Math.max(0.62, 1 - (enemy.phase - 1) * 0.14) : 1;
    enemy.timer = Math.max(1.25, refire * phaseFactor);
    enemy.timerTotal = Math.max(enemy.timerTotal, enemy.timer);
    enemy.lastFireAt = engine.time;
    enemy.wordCountdown = enemy.timer;
  }

  private moveToward(
    enemy: EnemyRuntime,
    x: number,
    z: number,
    speed: number,
    dt: number,
  ): boolean {
    const dx = x - enemy.x;
    const dz = z - enemy.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.12) return true;
    const step = Math.min(dist, speed * dt);
    enemy.x += (dx / dist) * step;
    enemy.z += (dz / dist) * step;
    return dist - step < 0.08;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clampZ(z: number, length: number): number {
  const far = -length + 10;
  return z < far ? far : z > 10 ? 10 : z;
}
