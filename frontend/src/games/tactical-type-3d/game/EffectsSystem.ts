import type {
  EffectRuntime,
  FloatingText,
  Particle,
  RingFx,
  TracerFx,
} from "./types";
import { RNG } from "./rng";

const MAX_PARTICLES = 460;
const MAX_FLASHES = 28;
const MAX_TRACERS = 40;
const MAX_RINGS = 14;
const MAX_TEXTS = 26;

/*
 * One mutable effects buffer shared by the scene. Positions are world-space;
 * the scene syncs instanced meshes from these arrays every frame, so effects
 * never allocate React state or rerender the HUD.
 */
export class EffectsSystem {
  readonly fx: EffectRuntime = {
    particles: [],
    flashes: [],
    tracers: [],
    rings: [],
    texts: [],
  };

  private rng = new RNG(0xc0ffee);

  update(dt: number): void {
    const { particles, flashes, tracers, rings, texts } = this.fx;

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.ttl) {
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
      const drag = Math.max(0, 1 - p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy = Math.abs(p.vy) * 0.25;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
    }

    decay(flashes, dt);
    decay(tracers, dt);
    decay(rings, dt);
    decay(texts, dt);
  }

  burst(
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    speed: number,
    opts: { gravity?: number; size?: number; up?: number; spread?: number; drag?: number; ttl?: number } = {},
  ): void {
    const rgb = hexToRgb(color);
    for (let i = 0; i < count; i += 1) {
      if (this.fx.particles.length >= MAX_PARTICLES) this.fx.particles.shift();
      const lifeTtl = (opts.ttl ?? 0.55) * this.rng.range(0.55, 1.25);
      const size = (opts.size ?? 0.07) * this.rng.range(0.6, 1.5);
      const dir = this.rngDirection(opts.spread ?? 1);
      const v = speed * this.rng.range(0.35, 1);
      this.fx.particles.push({
        x,
        y,
        z,
        vx: dir.x * v,
        vy: dir.y * v + (opts.up ?? 1.4) * this.rng.range(0, 1),
        vz: dir.z * v,
        life: 0,
        ttl: lifeTtl,
        size,
        gravity: opts.gravity ?? 5.5,
        color: rgb,
        drag: opts.drag ?? 1.6,
      });
    }
  }

  muzzle(x: number, y: number, z: number, color = "#DDDDDD"): void {
    this.flash(x, y, z, 0.52, color, 0.07);
    this.burst(x, y, z, color, 4, 2.4, { size: 0.05, up: 0.2, ttl: 0.16, gravity: 0.5 });
  }

  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, color = "#D4D4D4"): void {
    this.flash(x, y, z, 0.3, color, 0.06);
    for (let i = 0; i < 8; i += 1) {
      if (this.fx.particles.length >= MAX_PARTICLES) this.fx.particles.shift();
      const d = this.rngDirection(1);
      const v = this.rng.range(1.4, 5.2);
      const p: Particle = {
        x,
        y,
        z,
        vx: (d.x * 0.7 + nx * 0.6) * v,
        vy: (d.y * 0.7 + ny * 0.5 + 0.6) * v,
        vz: (d.z * 0.7 + nz * 0.6) * v,
        life: 0,
        ttl: this.rng.range(0.22, 0.5),
        size: this.rng.range(0.035, 0.09),
        gravity: 6,
        color: hexToRgb(this.rng.chance(0.4) ? "#FFFFFF" : color),
        drag: 2.2,
      };
      this.fx.particles.push(p);
    }
  }

  blood(x: number, y: number, z: number, color = "#3A3A3A"): void {
    this.burst(x, y, z, color, 12, 3.4, { size: 0.06, gravity: 7, ttl: 0.6, up: 0.7 });
  }

  dust(x: number, y: number, z: number, color: string, count = 14, speed = 2.4): void {
    this.burst(x, y, z, color, count, speed, {
      size: 0.22,
      gravity: 0.9,
      ttl: 0.9,
      up: 0.4,
      drag: 2.4,
    });
  }

  explosion(x: number, y: number, z: number): void {
    this.flash(x, y, z, 2.6, "#D5D5D5", 0.26);
    this.ring(x, y + 0.2, z, 7.5, "#B9B9B9", false);
    this.burst(x, y, z, "#D2D2D2", 34, 10, { size: 0.16, gravity: 3.6, ttl: 0.7, up: 1.4, drag: 1.2 });
    this.burst(x, y, z, "#3C3634", 22, 5, { size: 0.4, gravity: -0.4, ttl: 1.8, up: 1.2, drag: 1.1 });
    this.burst(x, y + 0.4, z, "#7A7A7A", 16, 7, { size: 0.12, gravity: 2.2, ttl: 0.45, up: 1.2 });
  }

  flash(x: number, y: number, z: number, size: number, color: string, ttl: number): void {
    if (this.fx.flashes.length >= MAX_FLASHES) this.fx.flashes.shift();
    this.fx.flashes.push({ x, y, z, size, color, life: 0, ttl });
  }

  tracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = "#E4E4E4",
    ttl = 0.075,
  ): void {
    if (this.fx.tracers.length >= MAX_TRACERS) this.fx.tracers.shift();
    const t: TracerFx = { x1, y1, z1, x2, y2, z2, color, life: 0, ttl };
    this.fx.tracers.push(t);
  }

  ring(x: number, y: number, z: number, maxRadius: number, color: string, vertical = false): void {
    if (this.fx.rings.length >= MAX_RINGS) this.fx.rings.shift();
    const ring: RingFx = {
      x,
      y,
      z,
      life: 0,
      ttl: 0.55,
      maxRadius,
      color,
      vertical,
    };
    this.fx.rings.push(ring);
  }

  text(x: number, y: number, z: number, text: string, color = "#FFFFFF", scale = 1): void {
    if (this.fx.texts.length >= MAX_TEXTS) this.fx.texts.shift();
    const t: FloatingText = { x, y, z, text, color, scale, life: 0, ttl: 1.1 };
    this.fx.texts.push(t);
  }

  clear(): void {
    this.fx.particles.length = 0;
    this.fx.flashes.length = 0;
    this.fx.tracers.length = 0;
    this.fx.rings.length = 0;
    this.fx.texts.length = 0;
  }

  private rngDirection(spread: number): { x: number; y: number; z: number } {
    const theta = this.rng.range(0, Math.PI * 2);
    const y = this.rng.range(-spread, spread);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    return { x: Math.cos(theta) * r, y, z: Math.sin(theta) * r };
  }
}

function decay<T extends { life: number; ttl: number }>(list: T[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    item.life += dt;
    if (item.life >= item.ttl) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const value = Number.parseInt(
    clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean,
    16,
  );
  if (!Number.isFinite(value)) return [1, 1, 1];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
