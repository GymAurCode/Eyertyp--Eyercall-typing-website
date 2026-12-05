import type { MapLayout } from "./types";

/*
 * Deterministic collision for the runtime.
 *
 * The map builder emits oriented boxes for every solid prop, plus a ground
 * plane at y = 0. Both the player capsule and every bullet query this same
 * data, so what stops the camera's soldier also stops a round. It is a small,
 * fixed cost per frame: boxes are broad-phased by z and only the nearby ones
 * are tested.
 */

export interface RayHit {
  t: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

interface Box {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  cos: number;
  sin: number;
  zMin: number;
  zMax: number;
}

const EPS = 1e-7;

export class MapPhysics {
  private boxes: Box[] = [];
  readonly laneLimit = 4.8;
  readonly length: number;

  constructor(layout: MapLayout) {
    this.length = layout.length;
    for (const c of layout.colliders) {
      const reach = c.hx + c.hz;
      this.boxes.push({
        cx: c.x,
        cy: c.y,
        cz: c.z,
        hx: c.hx,
        hy: c.hy,
        hz: c.hz,
        cos: Math.cos(c.rotY),
        sin: Math.sin(c.rotY),
        zMin: c.z - reach,
        zMax: c.z + reach,
      });
    }
  }

  /** Closest solid hit between two points, ignoring anything past `limit`. */
  raycast(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    limit = 1,
  ): RayHit | null {
    let best = limit;
    let hit: RayHit | null = null;
    const zLo = Math.min(az, bz) - 1;
    const zHi = Math.max(az, bz) + 1;

    // Ground plane.
    if (by < 0 && ay >= 0) {
      const t = ay / (ay - by);
      if (t >= 0 && t <= best) {
        best = t;
        hit = {
          t,
          x: ax + (bx - ax) * t,
          y: 0,
          z: az + (bz - az) * t,
          nx: 0,
          ny: 1,
          nz: 0,
        };
      }
    }

    for (const box of this.boxes) {
      if (box.zMax < zLo || box.zMin > zHi) continue;
      const found = rayBox(ax, ay, az, bx, by, bz, box, best);
      if (found) {
        best = found.t;
        hit = found;
      }
    }
    return hit;
  }

  /** True when a straight line is clear of level geometry (no ground test). */
  lineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    return this.raycast(ax, ay, az, bx, by, bz) === null;
  }

  /**
   * Push a vertical capsule out of every solid it overlaps. The player is a
   * kinematic body: movement is authored, then this resolves penetration.
   */
  resolveCapsule(pos: { x: number; z: number }, radius: number, height = 1.8): void {
    const yLow = 0.06;
    const yHigh = height;
    for (let pass = 0; pass < 2; pass += 1) {
      for (const box of this.boxes) {
        if (box.cy + box.hy < yLow || box.cy - box.hy > yHigh) continue;
        if (Math.abs(pos.z - box.cz) > box.hz + box.hx + radius + 1) continue;

        const dx = pos.x - box.cx;
        const dz = pos.z - box.cz;
        const lx = dx * box.cos - dz * box.sin;
        const lz = dx * box.sin + dz * box.cos;

        const closestX = clamp(lx, -box.hx, box.hx);
        const closestZ = clamp(lz, -box.hz, box.hz);
        let px = lx - closestX;
        let pz = lz - closestZ;
        const distSq = px * px + pz * pz;
        if (distSq >= radius * radius) continue;

        if (distSq > EPS) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px = (px / dist) * push;
          pz = (pz / dist) * push;
        } else {
          // Centre is inside the box: eject along the shallowest face.
          const faceX = box.hx + radius - Math.abs(lx);
          const faceZ = box.hz + radius - Math.abs(lz);
          if (faceX < faceZ) {
            px = Math.sign(lx || 1) * faceX;
            pz = 0;
          } else {
            px = 0;
            pz = Math.sign(lz || 1) * faceZ;
          }
        }

        // Local push back into world space.
        pos.x += px * box.cos + pz * box.sin;
        pos.z += -px * box.sin + pz * box.cos;
      }
    }
  }

  /** Clamp the runner to the lane and the ends of the map. */
  clampToLane(pos: { x: number; z: number }): void {
    pos.x = clamp(pos.x, -this.laneLimit, this.laneLimit);
    const far = -this.length + 22;
    if (pos.z < far) pos.z = far;
    if (pos.z > 14) pos.z = 14;
  }
}

function rayBox(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  box: Box,
  limit: number,
): RayHit | null {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const ox = ax - box.cx;
  const oy = ay - box.cy;
  const oz = az - box.cz;

  // World → box local (rotation is about Y only).
  const lax = ox * box.cos - oz * box.sin;
  const lay = oy;
  const laz = ox * box.sin + oz * box.cos;
  const ldx = dx * box.cos - dz * box.sin;
  const ldy = dy;
  const ldz = dx * box.sin + dz * box.cos;

  let tMin = 0;
  let tMax = Math.min(limit, 1);
  let axis = 0;
  let sign = 1;

  const slab = (origin: number, dir: number, half: number, axIndex: 0 | 1 | 2): boolean => {
    if (Math.abs(dir) < EPS) return Math.abs(origin) <= half;
    const inv = 1 / dir;
    let t1 = (-half - origin) * inv;
    let t2 = (half - origin) * inv;
    let s = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      axis = axIndex;
      sign = s;
    }
    if (t2 < tMax) tMax = t2;
    return tMin <= tMax;
  };

  if (!slab(lax, ldx, box.hx, 0)) return null;
  if (!slab(lay, ldy, box.hy, 1)) return null;
  if (!slab(laz, ldz, box.hz, 2)) return null;
  if (tMin < 0 || tMin > limit || tMin > 1) return null;

  const t = tMin;
  const nx = axis === 0 ? sign : 0;
  const ny = axis === 1 ? sign : 0;
  const nz = axis === 2 ? sign : 0;
  return {
    t,
    x: ax + dx * t,
    y: ay + dy * t,
    z: az + dz * t,
    nx: nx * box.cos + nz * box.sin,
    ny,
    nz: -nx * box.sin + nz * box.cos,
  };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
