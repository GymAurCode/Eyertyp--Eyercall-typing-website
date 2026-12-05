import { GAME } from "./levels";
import type { GameEngine } from "./GameEngine";

const PLAYER_RADIUS = 0.42;
const STRAFE_SPEED = 3.3;

/*
 * The runner.
 *
 * Movement is authored: the soldier advances down the lane automatically,
 * arrow keys add lateral pressure and Space rolls the body out of a firing
 * line. The roll is a genuine 2.4 m translation over 0.62 s, resolved against
 * the same level geometry as everything else, which is what lets an incoming
 * round miss. Nothing here cancels a hit that already connected.
 */
export class PlayerController {
  private stepT = 0;

  constructor(private engine: GameEngine) {}

  update(dt: number): void {
    const engine = this.engine;
    const p = engine.player;

    p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 2.2);
    p.hitAnim = Math.max(0, p.hitAnim - dt);
    p.recoil = Math.max(0, p.recoil - dt * 5.5);
    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 16);
    p.shotFlash = Math.max(0, p.shotFlash - dt * 10);
    p.shotAnim = Math.max(0, p.shotAnim - dt);
    p.aimWeight +=
      ((engine.typing.lockedId !== null ? 1 : 0) - p.aimWeight) *
      Math.min(1, dt * 6);

    if (p.dead) {
      p.deathT += dt;
      p.speed = 0;
      return;
    }

    if (p.reloading) {
      p.reloadT += dt;
      if (p.reloadT >= p.reloadTotal) this.finishReload();
    }

    if (p.strafeDir !== 0 && !p.dodge) {
      p.x += p.strafeDir * STRAFE_SPEED * dt;
    }

    if (p.dodge) {
      p.dodge.t += dt;
      const k = Math.min(1, p.dodge.t / p.dodge.total);
      const lateral = 2 * (1 - k) * (GAME.dodgeDistance / GAME.dodgeTime);
      p.x += p.dodge.dir * lateral * dt;
      if (p.dodge.t >= p.dodge.total) {
        p.dodge = null;
      }
    }

    p.z -= p.speed * dt;
    engine.physics.resolveCapsule(p, PLAYER_RADIUS, 1.8);
    engine.physics.clampToLane(p);

    if (p.speed > 0.2) {
      p.runPhase += dt * (4.4 + p.speed * 0.85);
      this.stepT += dt;
      const stepGap = p.speed > 1.4 ? 0.33 : 0.5;
      if (this.stepT >= stepGap) {
        this.stepT = 0;
        engine.audio.footprint(0);
      }
    }
  }

  startReload(): void {
    const p = this.engine.player;
    if (p.reloading || p.dead) return;
    if (p.ammo >= p.magSize) return;
    p.reloading = true;
    p.reloadT = 0;
    p.reloadTotal = GAME.reloadTime;
    this.engine.audio.reload();
  }

  private finishReload(): void {
    const engine = this.engine;
    const p = engine.player;
    const needed = p.magSize - p.ammo;
    const take = Math.min(needed, p.reserve);
    p.ammo += take;
    p.reserve -= take;
    p.reloading = false;
    p.reloadT = 0;
    if (take < needed) {
      // Never leave the player with an empty rifle for the rest of the run.
      p.ammo = p.magSize;
      if (p.reserve === 0) {
        engine.store.getState().notify({
          title: "FIELD RESUPPLY",
          detail: "Magazine topped up from captured stores",
          tone: "info",
        });
      }
    }
  }

  ensureAmmo(): void {
    const p = this.engine.player;
    if (p.ammo <= 0 && !p.reloading) this.startReload();
  }

  /** Space: a real lateral roll, away from the nearest incoming round. */
  triggerDodge(): boolean {
    const engine = this.engine;
    const p = engine.player;
    if (p.dead || p.dodge || p.dodgeCooldown > 0) return false;

    let dir: 1 | -1 = p.lastDodgeDir === 1 ? -1 : 1;
    let nearest = Infinity;
    for (const bullet of engine.bullets) {
      if (bullet.dead || bullet.owner !== "enemy") continue;
      const distance = Math.hypot(bullet.x - p.x, bullet.z - p.z);
      if (distance < nearest) {
        nearest = distance;
        dir = bullet.x >= p.x ? -1 : 1;
      }
    }
    if (p.x + dir * 2.4 > GAME.laneLimit) dir = -1;
    else if (p.x + dir * 2.4 < -GAME.laneLimit) dir = 1;

    p.dodge = { active: true, t: 0, total: GAME.dodgeTime, dir };
    p.dodgeCooldown = GAME.dodgeTime + 0.28;
    p.lastDodgeDir = dir;
    engine.audio.dodge();
    engine.effects.dust(p.x, 0.08, p.z, engine.level.theme.dustColor, 16, 2.8);
    engine.effects.ring(p.x, 0.06, p.z, 1.5, engine.level.theme.dustColor, false);
    return true;
  }

  setStrafe(dir: number): void {
    this.engine.player.strafeDir = dir < 0 ? -1 : dir > 0 ? 1 : 0;
  }
}
