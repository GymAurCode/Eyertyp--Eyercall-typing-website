import { RNG } from "./rng";
import type { BarrelRuntime, BulletRuntime, EnemyRuntime } from "./types";
import type { GameEngine } from "./GameEngine";

const PLAYER_RADIUS = 0.42;
const PLAYER_LOW = 0.18;
const PLAYER_HIGH = 1.82;

/*
 * Enemy fire is simulated, not scripted damage. Each round has a muzzle
 * position, a velocity, and a world-space segment it travels along every
 * frame. It can hit cover, detonate a barrel, whistle past the player's ear,
 * or hit the player capsule. A roll moves that capsule out of the segment.
 */
export class ProjectileSystem {
  private nextId = 1;
  private rng = new RNG(0xba11e7);

  constructor(private engine: GameEngine) {}

  spawnVolley(enemy: EnemyRuntime, count: number): void {
    const engine = this.engine;
    const p = engine.player;
    const origin = {
      x: enemy.x + (enemy.arch.kind === "boss" ? 0.18 : 0.12),
      y: 1.24 * enemy.scale,
      z: enemy.z,
    };
    const aim = {
      x: p.x,
      y: 1.0 + this.rng.range(-0.05, 0.05),
      z: p.z,
    };
    const dx = aim.x - origin.x;
    const dy = aim.y - origin.y;
    const dz = aim.z - origin.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const accuracy = Math.min(
      0.995,
      enemy.arch.accuracy + engine.difficulty.accuracyBonus + (enemy.isBoss ? (enemy.phase - 1) * 0.02 : 0),
    );
    const spread = Math.max(0.004, (1 - accuracy) * 0.075);
    const speed = enemy.arch.bulletSpeed;

    for (let i = 0; i < count; i += 1) {
      const sweep = count > 1 ? (i - (count - 1) / 2) * 0.028 : 0;
      const yaw = this.rng.range(-spread, spread) + sweep;
      const pitch = this.rng.range(-spread, spread) * 0.6;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      let vx = dx * cos + dz * sin;
      let vz = -dx * sin + dz * cos;
      let vy = dy + len * pitch;
      const vlen = Math.hypot(vx, vy, vz) || 1;
      vx = (vx / vlen) * speed;
      vy = (vy / vlen) * speed;
      vz = (vz / vlen) * speed;

      const bullet: BulletRuntime = {
        id: this.nextId++,
        owner: "enemy",
        x: origin.x,
        y: origin.y,
        z: origin.z,
        px: origin.x,
        py: origin.y,
        pz: origin.z,
        vx,
        vy,
        vz,
        speed,
        damage: enemy.arch.damage,
        life: 0,
        ttl: 3.2,
        radius: enemy.isBoss ? 0.1 : 0.055,
        color: enemy.arch.accent,
        targetId: null,
        sourceId: enemy.id,
        dead: false,
        isBoss: enemy.isBoss,
        flybyPlayed: false,
      };
      engine.bullets.push(bullet);
    }

    engine.effects.muzzle(origin.x, origin.y, origin.z, enemy.arch.accent);
    const pan = clamp((enemy.x - p.x) / 16, -1, 1);
    const distance = Math.hypot(enemy.x - p.x, enemy.z - p.z);
    if (enemy.arch.kind === "sniper") engine.audio.sniperShot(distance, pan);
    else engine.audio.enemyShot(distance, pan, enemy.isBoss || enemy.kind === "heavy");
    engine.cameraShake = Math.min(0.5, engine.cameraShake + 0.03);
  }

  update(dt: number): void {
    const engine = this.engine;
    const bullets = engine.bullets;
    const player = engine.player;

    for (let i = bullets.length - 1; i >= 0; i -= 1) {
      const b = bullets[i];
      b.life += dt;
      if (b.life > b.ttl) {
        removeBullet(bullets, i);
        continue;
      }

      b.px = b.x;
      b.py = b.y;
      b.pz = b.z;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      let bestT = 2;
      let mode: "none" | "world" | "player" | "barrel" = "none";
      let barrel: BarrelRuntime | null = null;

      const world = engine.physics.raycast(b.px, b.py, b.pz, b.x, b.y, b.z);
      if (world) {
        bestT = world.t;
        mode = "world";
      }

      if (!player.dead) {
        const t = segmentCapsule(
          b.px,
          b.pz,
          b.x,
          b.z,
          player.x,
          player.z,
          PLAYER_RADIUS + b.radius,
        );
        if (t !== null && t < bestT) {
          const y = b.py + (b.y - b.py) * t;
          if (y >= PLAYER_LOW && y <= PLAYER_HIGH) {
            bestT = t;
            mode = "player";
          }
        }
      }

      for (const barrelDef of engine.barrels) {
        if (!barrelDef.alive) continue;
        const t = segmentCapsule(
          b.px,
          b.pz,
          b.x,
          b.z,
          barrelDef.x,
          barrelDef.z,
          0.55 + b.radius,
        );
        if (t === null || t >= bestT) continue;
        const y = b.py + (b.y - b.py) * t;
        if (y >= 0.08 && y <= 1.16) {
          bestT = t;
          mode = "barrel";
          barrel = barrelDef;
        }
      }

      if (mode === "player") {
        const hx = b.px + (b.x - b.px) * bestT;
        const hy = b.py + (b.y - b.py) * bestT;
        const hz = b.pz + (b.z - b.pz) * bestT;
        engine.effects.impact(hx, hy, hz, 0, 0.4, 1, "#898989");
        engine.effects.blood(hx, hy, hz);
        engine.combat.damagePlayer(b.damage);
        removeBullet(bullets, i);
        continue;
      }

      if (mode === "barrel" && barrel) {
        engine.combat.explodeBarrel(barrel);
        removeBullet(bullets, i);
        continue;
      }

      if (mode === "world") {
        const hx = b.px + (b.x - b.px) * bestT;
        const hy = b.py + (b.y - b.py) * bestT;
        const hz = b.pz + (b.z - b.pz) * bestT;
        const nx = world?.nx ?? 0;
        const ny = world?.ny ?? 1;
        const nz = world?.nz ?? 0;
        engine.effects.impact(hx, hy, hz, nx, ny, nz, engine.level.theme.dustColor);
        engine.audio.impact(clamp((b.x - player.x) / 18, -1, 1));
        removeBullet(bullets, i);
        continue;
      }

      if (!b.flybyPlayed && !player.dead) {
        const dist = segmentPointDistance(
          b.px,
          b.py,
          b.pz,
          b.x,
          b.y,
          b.z,
          player.x,
          1.35,
          player.z,
        );
        if (dist < 2.8) {
          b.flybyPlayed = true;
          engine.audio.bulletFlyby(clamp((b.x - player.x) / 10, -1, 1));
          engine.cameraShake = Math.min(0.45, engine.cameraShake + 0.02);
        }
      }
    }
  }

  clear(): void {
    this.engine.bullets.length = 0;
  }
}

function removeBullet(list: BulletRuntime[], index: number): void {
  list[index] = list[list.length - 1];
  list.pop();
}

/** 2D (XZ) segment vs circle, returning the first contact fraction. */
function segmentCapsule(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  radius: number,
): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return Math.hypot(ax - cx, az - cz) <= radius ? 0 : null;
  const t = clamp(((cx - ax) * dx + (cz - az) * dz) / lenSq, 0, 1);
  const px = ax + dx * t;
  const pz = az + dz * t;
  return Math.hypot(px - cx, pz - cz) <= radius ? t : null;
}

function segmentPointDistance(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  px: number,
  py: number,
  pz: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < 1e-8) return Math.hypot(px - ax, py - ay, pz - az);
  const t = clamp(((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t), pz - (az + dz * t));
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
