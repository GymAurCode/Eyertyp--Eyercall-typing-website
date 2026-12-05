import * as THREE from "three";
import type { GroundKind, Quality } from "../game/types";

/* Procedural surfaces.
 *
 * The game ships three GLB files and no raster art. Everything the world stands
 * on — grass, asphalt, sand, tarmac, fabric, muzzle flashes — is painted into a
 * canvas at load time and cached by its parameters. That keeps the download at
 * the size of the characters alone, and it means a palette change in `levels.ts`
 * flows through the ground, the dust and the sky without a new asset. */

const cache = new Map<string, THREE.Texture>();

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, repeat?: [number, number]): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function detailFor(quality: Quality): number {
  return quality === "low" ? 256 : quality === "medium" ? 384 : 512;
}

/* ── Ground ─────────────────────────────────────────────────────────────── */

export function groundTexture(
  kind: GroundKind,
  base: string,
  accent: string,
  quality: Quality,
): THREE.Texture {
  const key = `ground:${kind}:${base}:${accent}:${quality}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const size = detailFor(quality);
  const [c, ctx] = canvas(size);
  const rand = rng(0x51f0 + kind.length * 971);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  if (kind === "grass") {
    for (let i = 0; i < 5200; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const tone = rand();
      ctx.strokeStyle = tone > 0.72 ? accent : tone > 0.36 ? "#515151" : "#404040";
      ctx.globalAlpha = 0.25 + rand() * 0.4;
      ctx.lineWidth = 1 + rand();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 3, y - 3 - rand() * 6);
      ctx.stroke();
    }
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? accent : "#656565";
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 3 + rand() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "sand") {
    for (let i = 0; i < 160; i += 1) {
      const y = rand() * size;
      ctx.strokeStyle = rand() > 0.5 ? accent : "#696969";
      ctx.globalAlpha = 0.09 + rand() * 0.12;
      ctx.lineWidth = 1 + rand() * 3;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const wave = Math.sin(x * 0.035 + y * 0.01) * 4 + Math.sin(x * 0.01 + y) * 2;
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 1400; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? accent : "#5C5C5C";
      ctx.globalAlpha = 0.2;
      ctx.fillRect(rand() * size, rand() * size, 1, 1);
    }
  } else {
    /* Asphalt, tarmac and packed dirt share an aggregate bed with different
       speck sizes and patch frequencies. */
    const coarse = kind === "dirt" ? 140 : kind === "asphalt" ? 900 : 520;
    for (let i = 0; i < coarse * 3; i += 1) {
      const v = rand();
      ctx.fillStyle = v > 0.66 ? accent : v > 0.3 ? base : "#1D1F20";
      ctx.globalAlpha = kind === "dirt" ? 0.1 + rand() * 0.14 : 0.12 + rand() * 0.18;
      const s = kind === "dirt" ? 1 + rand() * 3 : 0.6 + rand() * 2;
      ctx.fillRect(rand() * size, rand() * size, s, s);
    }
    const patches = kind === "tarmac" ? 26 : 14;
    for (let i = 0; i < patches; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? "#000000" : accent;
      ctx.globalAlpha = 0.035 + rand() * 0.05;
      ctx.beginPath();
      ctx.ellipse(
        rand() * size,
        rand() * size,
        8 + rand() * 40,
        6 + rand() * 24,
        rand() * 3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    if (kind !== "dirt") {
      for (let i = 0; i < 9; i += 1) {
        ctx.strokeStyle = "#101214";
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 0.8 + rand();
        ctx.beginPath();
        let x = rand() * size;
        let y = rand() * size;
        ctx.moveTo(x, y);
        for (let j = 0; j < 8; j += 1) {
          x += (rand() - 0.5) * 26;
          y += (rand() - 0.3) * 22;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }

  ctx.globalAlpha = 1;
  const tex = finish(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cache.set(key, tex);
  return tex;
}

/** The carriageway itself: darker, finer, with faint wheel polish. */
export function roadTexture(color: string, quality: Quality): THREE.Texture {
  const key = `road:${color}:${quality}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = detailFor(quality);
  const [c, ctx] = canvas(size);
  const rand = rng(0x9a51 + color.length * 17);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3200; i += 1) {
    ctx.fillStyle = rand() > 0.55 ? "#B9B4A8" : "#141618";
    ctx.globalAlpha = 0.05 + rand() * 0.12;
    ctx.fillRect(rand() * size, rand() * size, 1 + rand(), 1 + rand());
  }
  for (let lane = 0; lane < 2; lane += 1) {
    const x = size * (0.32 + lane * 0.36);
    const grad = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.5, "rgba(0,0,0,0.22)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x - 26, 0, 52, size);
  }
  for (let i = 0; i < 7; i += 1) {
    ctx.strokeStyle = "#0C0D0E";
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    let x = rand() * size;
    let y = rand() * size;
    ctx.moveTo(x, y);
    for (let j = 0; j < 6; j += 1) {
      x += (rand() - 0.5) * 18;
      y += rand() * 20;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = finish(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cache.set(key, tex);
  return tex;
}

/* ── Character fabric ───────────────────────────────────────────────────── */

export function fabricTexture(base: string, accent: string, seed: number): THREE.Texture {
  const key = `fabric:${base}:${accent}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = 256;
  const [c, ctx] = canvas(size);
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  /* Soft-edged camo islands rather than hard blobs: at third-person distance
     the pattern should read as cloth mottling, not as a texture test card. */
  for (let i = 0; i < 46; i += 1) {
    ctx.fillStyle = rand() > 0.55 ? accent : rand() > 0.5 ? "#242820" : "#4E4E4E";
    ctx.globalAlpha = 0.1 + rand() * 0.22;
    ctx.beginPath();
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 28;
    for (let a = 0; a < 10; a += 1) {
      const ang = (a / 10) * Math.PI * 2;
      const rr = r * (0.55 + rand() * 0.55);
      const px = x + Math.cos(ang) * rr;
      const py = y + Math.sin(ang) * rr * 0.7;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  /* Weave. */
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = "#000000";
  for (let i = 0; i < size; i += 3) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  /* Scuffs. */
  for (let i = 0; i < 24; i += 1) {
    ctx.globalAlpha = 0.08 + rand() * 0.1;
    ctx.fillStyle = rand() > 0.5 ? "#C3C3C3" : "#11120F";
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 8, 1 + rand() * 2);
  }
  ctx.globalAlpha = 1;
  const tex = finish(c, [1, 1]);
  cache.set(key, tex);
  return tex;
}

/* ── FX sprites ─────────────────────────────────────────────────────────── */

export function flashTexture(): THREE.Texture {
  const hit = cache.get("fx:flash");
  if (hit) return hit;
  const [c, ctx] = canvas(128);
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.22, "rgba(233, 233, 233, 0.95)");
  grad.addColorStop(0.5, "rgba(166, 166, 166, 0.55)");
  grad.addColorStop(1, "rgba(127, 127, 127, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = "lighter";
  ctx.translate(64, 64);
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    const g2 = ctx.createLinearGradient(0, 0, 0, -60);
    g2.addColorStop(0, "rgba(255,255,255,0.95)");
    g2.addColorStop(1, "rgba(180, 180, 180, 0)");
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(0, -52 - (i % 2) * 10);
    ctx.lineTo(4, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = finish(c);
  cache.set("fx:flash", tex);
  return tex;
}

export function softTexture(): THREE.Texture {
  const hit = cache.get("fx:soft");
  if (hit) return hit;
  const [c, ctx] = canvas(64);
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = finish(c);
  cache.set("fx:soft", tex);
  return tex;
}

export function smokeTexture(): THREE.Texture {
  const hit = cache.get("fx:smoke");
  if (hit) return hit;
  const size = 128;
  const [c, ctx] = canvas(size);
  const rand = rng(0x5eed);
  for (let i = 0; i < 26; i += 1) {
    const x = 20 + rand() * (size - 40);
    const y = 20 + rand() * (size - 40);
    const r = 10 + rand() * 30;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.11)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = finish(c);
  cache.set("fx:smoke", tex);
  return tex;
}

/** A soft ring used for the barrel detonation shockwave. */
export function ringTexture(): THREE.Texture {
  const hit = cache.get("fx:ring");
  if (hit) return hit;
  const size = 128;
  const [c, ctx] = canvas(size);
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(64, 64, 50, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  ctx.arc(64, 64, 57, 0, Math.PI * 2);
  ctx.stroke();
  const tex = finish(c);
  cache.set("fx:ring", tex);
  return tex;
}
