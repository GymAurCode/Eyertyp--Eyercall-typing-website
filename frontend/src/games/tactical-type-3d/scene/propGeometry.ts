import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LevelDef, MapProp, PropKind, Quality, Theme } from "../game/types";

/*
 * Static battlefield geometry.
 *
 * Every prop in `mapBuilder` is a data record. This file turns all of them into
 * four merged meshes — opaque, metal, emissive and foliage — with per-vertex
 * colour. A level with three hundred crates, towers, wrecks and windows is then
 * four draw calls per material rather than thirteen hundred, and none of it
 * needs to be traversed per frame.
 *
 * The barrels are the only props excluded: they explode, so they live in their
 * own instanced component.
 */

type BucketName = "solid" | "metal" | "glow" | "foliage";

interface Palette {
  concrete: string;
  concreteAlt: string;
  wood: string;
  woodAlt: string;
  metal: string;
  darkMetal: string;
  rust: string;
  foliage: string;
  foliageAlt: string;
  sand: string;
  cloth: string;
  stone: string;
  glow: string;
  accent: string;
}

function paletteFor(theme: Theme): Palette {
  const accent = theme.uiAccent;
  switch (theme.structures) {
    case "city":
      return {
        concrete: "#5B5750",
        concreteAlt: "#6A655C",
        wood: "#474747",
        woodAlt: "#5A5A5A",
        metal: "#3A3F42",
        darkMetal: "#26292B",
        rust: "#474747",
        foliage: "#464646",
        foliageAlt: "#565656",
        sand: "#7B7B7B",
        cloth: "#515151",
        stone: "#494641",
        glow: "#9E9E9E",
        accent,
      };
    case "base":
      return {
        concrete: "#4B5151",
        concreteAlt: "#3D4444",
        wood: "#4B4A3D",
        woodAlt: "#565656",
        metal: "#394246",
        darkMetal: "#242A2D",
        rust: "#404040",
        foliage: "#39473A",
        foliageAlt: "#525252",
        sand: "#7C7A66",
        cloth: "#3D4A42",
        stone: "#3D4343",
        glow: theme.uiAccent,
        accent,
      };
    case "desert":
      return {
        concrete: "#808080",
        concreteAlt: "#8E8E8E",
        wood: "#5A5A5A",
        woodAlt: "#6A6A6A",
        metal: "#474747",
        darkMetal: "#332F29",
        rust: "#4F4F4F",
        foliage: "#5D5D5D",
        foliageAlt: "#6F6F6F",
        sand: "#8F8F8F",
        cloth: "#7C7C7C",
        stone: "#787878",
        glow: "#D2D2D2",
        accent,
      };
    case "fortress":
      return {
        concrete: "#424242",
        concreteAlt: "#4E4E4E",
        wood: "#3C3C3C",
        woodAlt: "#4B4B4B",
        metal: "#3A3431",
        darkMetal: "#231F1D",
        rust: "#3B3B3B",
        foliage: "#3A3B2F",
        foliageAlt: "#484848",
        sand: "#696969",
        cloth: "#3C3C3C",
        stone: "#3F3733",
        glow: "#A2A2A2",
        accent,
      };
    default:
      return {
        concrete: "#7E7A6D",
        concreteAlt: "#8D887A",
        wood: "#585858",
        woodAlt: "#686868",
        metal: "#3F4441",
        darkMetal: "#292D2B",
        rust: "#4C4C4C",
        foliage: "#525252",
        foliageAlt: "#606060",
        sand: "#898989",
        cloth: "#696969",
        stone: "#837C6C",
        glow: "#E2E2E2",
        accent,
      };
  }
}

/* ── Unit geometry and a colour bucket ──────────────────────────────────── */

const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  cylinder6: new THREE.CylinderGeometry(1, 1, 1, 6, 1),
  sphere: new THREE.SphereGeometry(1, 10, 8),
  ico: new THREE.IcosahedronGeometry(1, 1),
  icoLow: new THREE.IcosahedronGeometry(1, 0),
  cone: new THREE.ConeGeometry(1, 1, 8),
  torus: new THREE.TorusGeometry(1, 0.08, 5, 14),
  plane: new THREE.PlaneGeometry(1, 1),
};

class Bucket {
  private parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, color: string): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(matrix);
    const count = g.getAttribute("position").count;
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = rgb.r;
      colors[i * 3 + 1] = rgb.g;
      colors[i * 3 + 2] = rgb.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
  }

  merge(): THREE.BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    if (merged) {
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
    }
    return merged;
  }
}

interface Builder {
  solid: Bucket;
  metal: Bucket;
  glow: Bucket;
  foliage: Bucket;
  pal: Palette;
  theme: Theme;
  detail: number;
}

function makeBuilder(level: LevelDef, quality: Quality): Builder {
  return {
    solid: new Bucket(),
    metal: new Bucket(),
    glow: new Bucket(),
    foliage: new Bucket(),
    pal: paletteFor(level.theme),
    theme: level.theme,
    detail: quality === "low" ? 0.55 : quality === "medium" ? 0.8 : 1,
  };
}

/* ── Authoring helpers ──────────────────────────────────────────────────── */

function local(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

function part(
  b: Builder,
  bucket: BucketName,
  geo: THREE.BufferGeometry,
  color: string,
  propM: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  b[bucket].add(geo, propM.clone().multiply(local(x, y, z, rx, ry, rz, sx, sy, sz)), color);
}

const box = (b: Builder, bucket: BucketName, color: string, m: THREE.Matrix4, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  part(b, bucket, UNIT.box, color, m, x, y, z, rx, ry, rz, w, h, d);

const cyl = (b: Builder, bucket: BucketName, color: string, m: THREE.Matrix4, r: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg6 = false) =>
  part(b, bucket, seg6 ? UNIT.cylinder6 : UNIT.cylinder, color, m, x, y, z, rx, ry, rz, r, h, r);

const sphere = (b: Builder, bucket: BucketName, color: string, m: THREE.Matrix4, r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, low = false) =>
  part(b, bucket, low ? UNIT.icoLow : UNIT.sphere, color, m, x, y, z, 0, 0, 0, r * sx, r * sy, r * sz);

const cone = (b: Builder, bucket: BucketName, color: string, m: THREE.Matrix4, r: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  part(b, bucket, UNIT.cone, color, m, x, y, z, rx, ry, rz, r, h, r);

const torus = (b: Builder, bucket: BucketName, color: string, m: THREE.Matrix4, r: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  part(b, bucket, UNIT.torus, color, m, x, y, z, rx, ry, rz, r, r, r);

const propMatrix = (p: MapProp): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(p.x, p.y, p.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.rotY, 0)),
    new THREE.Vector3(p.scale, p.scale, p.scale),
  );

const mix = (a: string, b: string, t: number): string =>
  `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

/* ── Prop builders ──────────────────────────────────────────────────────── */

function crate(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const tone = p.variant === 1 ? pal.woodAlt : p.variant === 2 ? mix(pal.wood, pal.metal, 0.35) : pal.wood;
  box(b, "solid", tone, m, 1, 1, 1, 0, 0.5, 0);
  for (const [x, z] of [[-0.47, -0.47], [0.47, -0.47], [-0.47, 0.47], [0.47, 0.47]] as const) {
    box(b, "solid", pal.woodAlt, m, 0.1, 1.02, 0.1, x, 0.51, z);
  }
  box(b, "solid", pal.woodAlt, m, 1.03, 0.08, 0.1, 0, 0.22, 0.5);
  box(b, "solid", pal.woodAlt, m, 1.03, 0.08, 0.1, 0, 0.78, 0.5);
  box(b, "solid", pal.woodAlt, m, 0.1, 0.08, 1.03, 0.5, 0.22, 0);
  box(b, "solid", pal.woodAlt, m, 0.1, 0.08, 1.03, 0.5, 0.78, 0);
  box(b, "metal", "#5A5A52", m, 0.22, 0.06, 0.02, 0, 0.52, 0.505);
  if (p.variant === 2) {
    box(b, "glow", pal.accent, m, 0.34, 0.1, 0.02, 0, 0.34, 0.505);
  }
}

function barrier(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  box(b, "solid", b.pal.concrete, m, 2.2, 0.34, 0.68, 0, 0.17, 0);
  box(b, "solid", b.pal.concreteAlt, m, 2.0, 0.5, 0.38, 0, 0.58, 0);
  box(b, "solid", b.pal.concreteAlt, m, 1.72, 0.16, 0.3, 0, 0.9, 0);
  for (const z of [-0.34, 0.34]) {
    box(b, "glow", z > 0 ? "#B5B5B5" : "#D7D7D7", m, 0.28, 0.12, 0.015, -0.6, 0.48, z);
    box(b, "glow", z > 0 ? "#D7D7D7" : "#B5B5B5", m, 0.28, 0.12, 0.015, 0.6, 0.48, z);
  }
}

function sandbags(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const rows = p.kind === "sandwall" ? 3 : 2;
  for (let row = 0; row < rows; row += 1) {
    const count = 4 - (row > 1 ? 1 : 0);
    for (let i = 0; i < count; i += 1) {
      const x = (i - (count - 1) / 2) * 0.62 + (row % 2) * 0.18;
      const color = (i + row) % 3 === 0 ? mix(pal.sand, "#B2B2B2", 0.35) : pal.sand;
      sphere(b, "solid", color, m, 0.34, x, 0.2 + row * 0.32, 0.02 * (i % 2), 1.05, 0.62, 0.78, true);
    }
  }
  box(b, "solid", mix(pal.sand, "#525252", 0.35), m, 2.6, 0.08, 0.7, 0, 0.03, 0);
}

function tree(b: Builder, p: MapProp, pine: boolean): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const h = pine ? 3.6 : 3.1;
  cyl(b, "solid", mix(pal.wood, "#262626", 0.3), m, 0.2, h, 0, h / 2, 0, 0, 0, 0, true);
  if (pine) {
    for (let i = 0; i < 4; i += 1) {
      const y = 1.3 + i * 0.85;
      const r = 1.5 - i * 0.26;
      cone(b, "foliage", i % 2 ? pal.foliageAlt : pal.foliage, m, r, 1.7, 0, y, 0);
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      const a = p.variant + i * 2.1;
      cyl(b, "solid", pal.wood, m, 0.08, 1.4, Math.cos(a) * 0.7, 2.6 + i * 0.3, Math.sin(a) * 0.7, 0.4, 0, Math.cos(a) * 0.5);
      sphere(
        b,
        "foliage",
        i % 2 ? pal.foliageAlt : pal.foliage,
        m,
        1.35 - i * 0.15,
        Math.cos(a) * 0.8,
        3.25 + i * 0.55,
        Math.sin(a) * 0.8,
        1.1,
        0.82,
        1,
        true,
      );
    }
    sphere(b, "foliage", pal.foliage, m, 1.15, 0, 4.4, 0, 1, 0.75, 1, true);
  }
}

function rock(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const col = p.variant === 1 ? mix(b.pal.stone, "#6B6B63", 0.4) : b.pal.stone;
  sphere(b, "solid", col, m, 0.95, 0, 0.5, 0, 1.2, 0.7, 1, true);
  sphere(b, "solid", mix(col, "#3A3631", 0.3), m, 0.55, 0.55, 0.28, 0.4, 1, 0.8, 1, true);
  sphere(b, "solid", col, m, 0.42, -0.62, 0.24, -0.32, 1, 0.7, 1, true);
}

function watchtower(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const leg = 0.16;
  for (const x of [-1.5, 1.5]) {
    for (const z of [-1.5, 1.5]) {
      box(b, "metal", pal.metal, m, leg, 3.6, leg, x, 1.8, z);
      box(b, "metal", pal.darkMetal, m, 0.06, 3.6, 0.06, x * 0.94, 1.8, z * 0.94, 0, 0, x * 0.02);
    }
  }
  for (const y of [1.1, 2.3]) {
    box(b, "metal", pal.darkMetal, m, 3.3, 0.08, 0.08, 0, y, -1.5);
    box(b, "metal", pal.darkMetal, m, 3.3, 0.08, 0.08, 0, y, 1.5);
    box(b, "metal", pal.darkMetal, m, 0.08, 0.08, 3.3, -1.5, y, 0);
    box(b, "metal", pal.darkMetal, m, 0.08, 0.08, 3.3, 1.5, y, 0);
  }
  box(b, "solid", mix(pal.wood, "#343434", 0.4), m, 3.6, 0.22, 3.6, 0, 3.6, 0);
  for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]] as const) {
    box(b, "metal", pal.metal, m, 0.08, 1.05, 0.08, x, 4.2, z);
  }
  box(b, "metal", pal.metal, m, 3.5, 0.07, 0.07, 0, 4.72, -1.7);
  box(b, "metal", pal.metal, m, 3.5, 0.07, 0.07, 0, 4.72, 1.7);
  box(b, "metal", pal.metal, m, 0.07, 0.07, 3.5, -1.7, 4.72, 0);
  box(b, "metal", pal.metal, m, 0.07, 0.07, 3.5, 1.7, 4.72, 0);
  cone(b, "solid", mix(pal.metal, "#202322", 0.4), m, 2.8, 1.1, 0, 5.3, 0, 0, Math.PI / 4, Math.PI / 4);
  box(b, "glow", "#E3E3E3", m, 0.22, 0.22, 0.22, 0.9, 3.85, 1.55);
  box(b, "metal", pal.darkMetal, m, 0.55, 0.55, 0.3, 0.9, 3.8, 1.8);
  /* Ladder. */
  for (let i = 0; i < 9; i += 1) {
    box(b, "metal", pal.darkMetal, m, 0.7, 0.05, 0.05, 0, 0.4 + i * 0.36, 1.78);
  }
  box(b, "metal", pal.metal, m, 0.04, 3.2, 0.04, -0.33, 1.8, 1.78);
  box(b, "metal", pal.metal, m, 0.04, 3.2, 0.04, 0.33, 1.8, 1.78);
}

function building(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const w = p.w ?? 12;
  const h = p.h ?? 10;
  const d = p.d ?? 12;
  const base = p.color ?? pal.concrete;
  box(b, "solid", base, m, w, h, d, 0, h / 2, 0);
  box(b, "solid", mix(base, "#000000", 0.18), m, w + 0.4, 0.35, d + 0.4, 0, h + 0.12, 0);
  box(b, "solid", mix(base, "#FFFFFF", 0.12), m, w + 0.18, 0.5, d + 0.18, 0, 0.25, 0);
  box(b, "solid", mix(base, "#000000", 0.25), m, 1.2, 2.1, 0.12, -w * 0.18, 1.05, d / 2 + 0.03);

  /* Windows only on the avenue-facing side. */
  const roadFace = p.x >= 0 ? -1 : 1;
  const faceX = roadFace * (w / 2 + 0.02);
  const rows = Math.max(2, Math.floor(h / 3.1));
  const cols = Math.max(2, Math.floor(d / 2.4));
  const lit = Math.round(rows * cols * 0.28 * b.detail);
  let index = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (index >= lit && b.detail > 0.7) continue;
      const windowCol = (r + c + p.variant) % 4 === 0 ? "#A6A6A6" : (r * 3 + c) % 3 === 0 ? pal.glow : "#3A3F42";
      const isLit = (r + c + p.variant) % 3 === 0;
      index += 1;
      box(
        b,
        isLit ? "glow" : "solid",
        windowCol,
        m,
        0.06,
        1.1,
        1.15,
        faceX,
        2.1 + r * 3.1,
        -d / 2 + 1.6 + c * 2.5,
      );
    }
  }

  /* Roof clutter. */
  box(b, "metal", pal.metal, m, Math.min(4, w * 0.35), 1.1, Math.min(3.4, d * 0.3), w * 0.18, h + 0.55, -d * 0.15);
  box(b, "metal", pal.darkMetal, m, 2.6, 0.6, 1.8, -w * 0.22, h + 0.55, d * 0.14);
  cyl(b, "metal", pal.metal, m, 0.05, Math.min(4.5, h * 0.4), w * 0.3, h + 1.9, -d * 0.24);
  box(b, "glow", "#898989", m, 0.09, 0.09, 0.09, w * 0.3, h + Math.min(4.5, h * 0.4) + 0.1, -d * 0.24);
  if (p.variant % 3 === 0) {
    /* Fire escape. */
    for (let f = 0; f < Math.min(4, rows); f += 1) {
      box(b, "metal", pal.darkMetal, m, 1.6, 0.06, 0.9, faceX - roadFace * 0.45, 1.9 + f * 3, d * 0.28);
      box(b, "metal", pal.metal, m, 1.6, 0.5, 0.04, faceX - roadFace * 0.45, 2.15 + f * 3, d * 0.28 + 0.45);
    }
  }
}

function container(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const colors = ["#474747", "#2F9C90", "#525252", "#5B5B5B"];
  const color = colors[p.variant % colors.length];
  box(b, "metal", color, m, 6, 2.6, 2.5, 0, 1.3, 0);
  box(b, "metal", mix(color, "#000000", 0.3), m, 6.04, 0.12, 2.54, 0, 2.62, 0);
  box(b, "metal", mix(color, "#000000", 0.3), m, 6.04, 0.12, 2.54, 0, 0.04, 0);
  for (let i = -2; i <= 2; i += 1) {
    box(b, "metal", mix(color, "#FFFFFF", 0.06), m, 0.08, 2.5, 2.54, i * 1.15, 1.3, 0);
    box(b, "metal", mix(color, "#000000", 0.2), m, 6.02, 2.5, 0.06, 0, 1.3, i * 1.15);
  }
  box(b, "metal", "#5A5F5C", m, 0.1, 2.3, 0.12, 2.98, 1.2, 0.9);
  box(b, "metal", "#5A5F5C", m, 0.1, 2.3, 0.12, 2.98, 1.2, -0.9);
  box(b, "glow", p.variant % 2 ? "#BBBBBB" : "#C2C2C2", m, 0.9, 0.2, 0.02, 1.5, 2.2, 1.26);
}

function wheels(b: Builder, m: THREE.Matrix4, xs: number[], zs: number[], r: number, color: string): void {
  for (const x of xs) {
    for (const z of zs) {
      cyl(b, "metal", "#17191A", m, r, 0.3, x, r, z, 0, 0, Math.PI / 2, true);
      cyl(b, "metal", color, m, r * 0.5, 0.32, x, r, z, 0, 0, Math.PI / 2, true);
    }
  }
}

function vehicle(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const color = p.kind === "wreck" ? mix(pal.rust, "#2B2B2B", 0.55) : p.variant === 1 ? "#505050" : p.variant === 2 ? "#586050" : "#4C5147";

  if (p.kind === "apc") {
    box(b, "metal", color, m, 2.6, 1.2, 5.6, 0, 1.0, 0);
    box(b, "metal", mix(color, "#000000", 0.2), m, 2.2, 0.8, 3.2, 0, 1.8, -0.6);
    box(b, "metal", mix(color, "#FFFFFF", 0.05), m, 2.0, 0.7, 2.0, 0, 1.9, 1.5, -0.12);
    box(b, "metal", pal.darkMetal, m, 1.3, 0.6, 1.3, 0, 2.4, -0.4);
    cyl(b, "metal", pal.metal, m, 0.055, 1.4, 0, 2.55, 0.45, Math.PI / 2);
    box(b, "glow", "#D5D5D5", m, 0.3, 0.16, 0.06, -0.8, 1.1, 2.82);
    box(b, "glow", "#D5D5D5", m, 0.3, 0.16, 0.06, 0.8, 1.1, 2.82);
    wheels(b, m, [-1.2, 1.2], [-1.8, 1.9], 0.58, pal.metal);
    return;
  }

  if (p.kind === "truck") {
    box(b, "metal", mix(color, "#000000", 0.15), m, 2.1, 0.5, 5.8, 0, 0.82, 0);
    box(b, "metal", color, m, 2.2, 1.05, 1.9, 0, 1.55, 1.8);
    box(b, "metal", mix(color, "#FFFFFF", 0.08), m, 2.1, 0.75, 1.75, 0, 2.2, 1.75);
    box(b, "solid", mix(pal.cloth, "#515151", 0.5), m, 2.3, 2.0, 3.4, 0, 1.9, -0.8);
    for (let i = -1; i <= 1; i += 1) {
      box(b, "metal", pal.darkMetal, m, 0.06, 2.0, 0.08, i * 1.1, 1.9, -0.8);
    }
    box(b, "glow", "#E6E6E6", m, 0.85, 0.55, 0.04, -0.55, 2.28, 2.64);
    box(b, "glow", "#E6E6E6", m, 0.85, 0.55, 0.04, 0.55, 2.28, 2.64);
    box(b, "glow", "#D5D5D5", m, 0.3, 0.18, 0.06, -0.8, 1.25, 2.86);
    box(b, "glow", "#D5D5D5", m, 0.3, 0.18, 0.06, 0.8, 1.25, 2.86);
    wheels(b, m, [-0.95, 0.95], [-1.5, 2.0], 0.55, pal.metal);
    return;
  }

  if (p.kind === "jeep") {
    box(b, "metal", color, m, 1.8, 0.65, 3.6, 0, 0.95, 0);
    box(b, "metal", mix(color, "#FFFFFF", 0.06), m, 1.7, 0.35, 1.4, 0, 1.4, 0.9);
    box(b, "metal", pal.darkMetal, m, 1.5, 0.65, 0.08, 0, 1.75, 0.25, -0.2);
    box(b, "glow", "#6BDDD0", m, 1.35, 0.55, 0.03, 0, 1.72, 0.28, -0.2);
    box(b, "solid", mix(pal.cloth, "#2C3029", 0.4), m, 1.5, 0.3, 1.2, 0, 1.25, -0.9);
    cyl(b, "metal", "#222222", m, 0.42, 0.28, -0.82, 1.12, -0.5, 0, 0, Math.PI / 2, true);
    cyl(b, "metal", "#222222", m, 0.42, 0.28, 0.82, 1.12, -0.5, 0, 0, Math.PI / 2, true);
    wheels(b, m, [-0.92, 0.92], [-1.15, 1.15], 0.46, pal.metal);
    box(b, "glow", "#D5D5D5", m, 0.26, 0.16, 0.06, -0.62, 1.05, 1.82);
    box(b, "glow", "#D5D5D5", m, 0.26, 0.16, 0.06, 0.62, 1.05, 1.82);
    return;
  }

  /* Truck-like wreck used on every street. */
  box(b, "metal", color, m, 2.0, 0.55, 5.0, 0, 0.8, 0);
  box(b, "metal", mix(color, "#000000", 0.2), m, 1.9, 1.1, 1.7, 0, 1.5, 1.4);
  box(b, "metal", mix(color, "#000000", 0.35), m, 1.8, 1.2, 2.4, 0, 1.7, -0.7);
  box(b, "solid", "#2A2724", m, 1.7, 0.7, 1.1, 0.2, 2.1, 0.6, 0.6, 0.3);
  wheels(b, m, [-0.9, 0.9], [-1.4, 1.4], 0.5, pal.metal);
}

function targetboard(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  box(b, "solid", "#474747", m, 0.1, 1.9, 0.1, -0.55, 0.95, 0);
  box(b, "solid", "#474747", m, 0.1, 1.9, 0.1, 0.55, 0.95, 0);
  box(b, "solid", "#ADADAD", m, 1.4, 1.7, 0.09, 0, 1.2, 0);
  box(b, "solid", "#242526", m, 1.1, 1.35, 0.02, 0, 1.2, 0.055);
  for (let i = 0; i < 3; i += 1) {
    const r = 0.48 - i * 0.15;
    part(
      b,
      "glow",
      UNIT.torus,
      i % 2 ? "#E2E2E2" : b.pal.accent,
      m,
      0,
      1.2,
      0.07,
      0,
      0,
      0,
      r,
      r,
      r,
    );
  }
  box(b, "glow", "#7D7D7D", m, 0.1, 0.1, 0.02, 0, 1.2, 0.075);
}

function tent(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const cloth = p.variant ? mix(pal.cloth, "#464646", 0.4) : pal.cloth;
  box(b, "solid", mix(cloth, "#000000", 0.2), m, 3.6, 0.06, 3.2, 0, 0.03, 0);
  box(b, "solid", cloth, m, 2.4, 1.15, 3.4, 0, 0.72, 0);
  box(b, "solid", cloth, m, 2.9, 0.08, 3.6, -0.85, 1.55, 0, 0, 0, 0.75);
  box(b, "solid", cloth, m, 2.9, 0.08, 3.6, 0.85, 1.55, 0, 0, 0, -0.75);
  box(b, "solid", mix(cloth, "#000000", 0.25), m, 0.08, 1.7, 3.4, -1.28, 0.85, 0);
  box(b, "solid", mix(cloth, "#000000", 0.25), m, 0.08, 1.7, 3.4, 1.28, 0.85, 0);
  box(b, "solid", mix(cloth, "#000000", 0.4), m, 0.9, 1.2, 0.05, 0, 0.6, 1.72);
  box(b, "solid", mix(cloth, "#FFFFFF", 0.08), m, 0.9, 1.2, 0.05, 0.85, 0.6, 1.72, 0, 0.4, 0);
  box(b, "glow", "#DBDBDB", m, 0.18, 0.12, 0.06, 0, 1.35, 1.73);
  for (let i = 0; i < 4; i += 1) {
    sphere(b, "solid", pal.sand, m, 0.28, -1.5 + i * 0.9, 0.18, 2.2, 1, 0.6, 0.8, true);
  }
}

function streetlight(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  cyl(b, "metal", pal.darkMetal, m, 0.14, 0.35, 0, 0.17, 0);
  cyl(b, "metal", pal.metal, m, 0.09, 6, 0, 3.1, 0, 0, 0, 0, true);
  box(b, "metal", pal.metal, m, 1.5, 0.1, 0.1, 0.7, 6.05, 0);
  box(b, "metal", pal.darkMetal, m, 0.55, 0.18, 0.3, 1.4, 5.95, 0);
  box(b, "glow", b.theme.weather === "night" ? "#E5E5E5" : "#E9E9E9", m, 0.45, 0.05, 0.22, 1.4, 5.85, 0);
  box(b, "glow", b.pal.accent, m, 0.06, 0.3, 0.06, 0, 0.6, 0.12);
}

function rubble(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  for (let i = 0; i < 6; i += 1) {
    const a = p.variant + i * 1.7;
    const s = 0.3 + ((i * 37) % 10) / 18;
    box(
      b,
      "solid",
      i % 2 ? pal.concrete : pal.concreteAlt,
      m,
      s,
      s * 0.6,
      s * 1.3,
      Math.cos(a) * 1.2,
      s * 0.3,
      Math.sin(a) * 0.9,
      a * 0.4,
      a,
      a * 0.2,
    );
  }
  for (let i = 0; i < 3; i += 1) {
    cyl(b, "metal", pal.rust, m, 0.025, 1.3, -0.6 + i * 0.7, 0.45, 0.2, 1.2, 0.2, i * 0.8);
  }
}

function ruin(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const w = p.w ?? 8;
  const h = p.h ?? 4;
  const d = p.d ?? 0.9;
  const color = p.color ?? pal.stone;
  const lower = h * 0.45;
  const upper = h * 0.3;
  const gap = w * 0.22;
  box(b, "solid", color, m, w, lower, d, 0, lower / 2, 0);
  const sideW = (w - gap) / 2;
  box(b, "solid", color, m, sideW, upper, d * 0.92, -(gap / 2 + sideW / 2), lower + upper / 2, 0);
  box(b, "solid", color, m, sideW, upper, d * 0.92, gap / 2 + sideW / 2, lower + upper / 2, 0);
  box(b, "solid", mix(color, "#000000", 0.12), m, w * 0.8, 0.18, d, 0, h + 0.04, 0);
  for (let i = 0; i < 4; i += 1) {
    const x = -w / 2 + 0.5 + i * (w / 4);
    box(b, "solid", mix(color, "#FFFFFF", 0.06), m, 0.16, lower, 0.05, x, lower / 2, d / 2 + 0.01);
  }
  for (let i = 0; i < 4; i += 1) {
    cyl(b, "metal", pal.rust, m, 0.022, 0.7, -gap * 0.4 + i * 0.25, lower + 0.2, d / 2, 0.3, 0, 0.1 * i);
  }
  for (let i = 0; i < 4; i += 1) {
    box(b, "solid", pal.concrete, m, 0.55, 0.35, 0.7, -w / 2 + 0.8 + i * 1.7, 0.18, d / 2 + 0.6, i, i * 0.6, 0);
  }
  if ((p.variant ?? 0) % 2 === 0) {
    box(b, "glow", "#C2C2C2", m, 0.32, 0.22, 0.03, w * 0.2, lower + upper * 0.5, d / 2 + 0.02);
  }
}

function hangar(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const w = p.w ?? 26;
  const h = p.h ?? 9;
  const d = p.d ?? 20;
  const color = p.color ?? pal.metal;
  box(b, "metal", color, m, w, h, d, 0, h / 2, 0);
  const roof = new THREE.CylinderGeometry(w / 2, w / 2, d, 18, 1, true, 0, Math.PI);
  part(b, "metal", roof, mix(color, "#FFFFFF", 0.05), m, 0, h, 0, Math.PI / 2, 0, 0, 1, 1, 1);
  roof.dispose();
  box(b, "metal", mix(color, "#000000", 0.2), m, w * 0.55, h * 0.75, 0.12, 0, h * 0.38, d / 2 + 0.03);
  for (let i = 0; i < 4; i += 1) {
    box(b, "metal", mix(color, "#000000", 0.3), m, 0.12, h * 0.75, 0.16, -w * 0.24 + i * (w * 0.16), h * 0.38, d / 2 + 0.06);
  }
  box(b, "glow", b.pal.glow, m, w * 0.5, 0.18, 0.05, 0, h * 0.78, d / 2 + 0.08);
  for (const side of [-1, 1]) {
    box(b, "metal", mix(color, "#000000", 0.35), m, 0.6, h, 0.6, side * (w / 2 + 0.1), h / 2, d / 2);
  }
  box(b, "glow", "#D3D3D3", m, 1.2, 0.3, 0.1, 0, h * 0.9, d / 2 + 0.09);
}

function fence(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  for (let i = 0; i < 4; i += 1) {
    box(b, "metal", pal.metal, m, 0.08, 2.4, 0.08, -3 + i * 2, 1.2, 0);
  }
  for (let i = 0; i < 3; i += 1) {
    box(b, "metal", mix(pal.metal, "#6F7A72", 0.25), m, 6, 0.05, 0.03, 0, 0.6 + i * 0.8, 0);
  }
  for (let i = 0; i < 12; i += 1) {
    box(b, "metal", pal.darkMetal, m, 0.03, 0.65, 0.03, -2.75 + (i % 4) * 1.8, 0.32 + Math.floor(i / 4) * 0.8, 0.02, 0, 0, 0.28);
  }
}

function bush(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.1 + p.variant;
    sphere(
      b,
      "foliage",
      i % 2 ? pal.foliageAlt : pal.foliage,
      m,
      0.55 + (i % 2) * 0.18,
      Math.cos(a) * 0.45,
      0.42 + (i % 2) * 0.22,
      Math.sin(a) * 0.4,
      1.15,
      0.85,
      1,
      true,
    );
  }
}

function dune(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  sphere(b, "solid", pal.sand, m, 1, 0, 0.02, 0, 16, 2.2, 10, false);
  sphere(b, "solid", mix(pal.sand, "#BFBFBF", 0.32), m, 1, 0.3, 0.4, 0.2, 9, 1.5, 6, false);
}

function gate(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const w = p.w ?? 12;
  const h = p.h ?? 6;
  const d = p.d ?? 1.5;
  const color = p.color ?? pal.concrete;
  for (const side of [-1, 1]) {
    box(b, "solid", color, m, 1.9, h, d + 0.7, side * (w / 2 + 0.8), h / 2, 0);
    box(b, "solid", mix(color, "#000000", 0.2), m, 2.2, 0.4, d + 1, side * (w / 2 + 0.8), h + 0.15, 0);
    box(b, "metal", pal.darkMetal, m, 1.5, h * 0.7, 0.1, side * (w / 2 + 0.8), h * 0.45, d / 2 + 0.36);
  }
  box(b, "metal", pal.metal, m, w + 3.6, 0.65, 0.7, 0, h - 0.2, 0);
  box(b, "glow", pal.accent, m, w * 0.55, 0.35, 0.05, 0, h - 1.2, d / 2 + 0.4, 0, 0, 0);
  box(b, "metal", pal.darkMetal, m, w, 0.12, 0.12, 0, h - 2.2, 0);
  for (let i = 0; i < 6; i += 1) {
    box(b, "glow", i % 2 ? "#BABABA" : "#252525", m, 0.5, 0.5, 0.04, -w / 2 + 0.6 + i * (w / 6), 1.5, d / 2 + 0.38, 0, 0, Math.PI / 4);
  }
}

function barbedwire(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  for (let i = 0; i < 3; i += 1) {
    cyl(b, "metal", pal.darkMetal, m, 0.05, 1.5, -2 + i * 2, 0.75, 0, 0, 0, 0, true);
    cyl(b, "metal", mix(pal.metal, "#6F6F64", 0.2), m, 0.012, 2, 0, 0.5 + i * 0.42, 0, 0, 0, Math.PI / 2);
    for (let j = 0; j < 4; j += 1) {
      torus(b, "metal", pal.metal, m, 0.14, -1.5 + j, 0.5 + i * 0.42, 0, Math.PI / 2, 0, 0);
    }
  }
}

function fuelTank(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const color = p.variant === 1 ? mix(pal.metal, "#6C6C6C", 0.35) : p.variant === 2 ? mix(pal.concrete, "#8C8C80", 0.2) : "#6B725F";
  cyl(b, "metal", color, m, 2.2, 3.6, 0, 2.0, 0);
  sphere(b, "metal", color, m, 2.22, 0, 3.8, 0, 1, 0.5, 1);
  cyl(b, "metal", mix(color, "#000000", 0.25), m, 2.26, 0.18, 0, 0.2, 0);
  cyl(b, "metal", mix(color, "#000000", 0.25), m, 2.26, 0.18, 0, 3.4, 0);
  for (let i = 0; i < 3; i += 1) {
    cyl(b, "solid", "#A4A4A4", m, 2.27, 0.14, 0, 0.9 + i * 1.1, 0);
  }
  box(b, "metal", pal.darkMetal, m, 0.12, 3.2, 0.5, 2.2, 1.8, 0);
  for (let i = 0; i < 9; i += 1) {
    box(b, "metal", pal.metal, m, 0.36, 0.05, 0.05, 2.35, 0.5 + i * 0.36, 0);
  }
  cyl(b, "metal", pal.rust, m, 0.16, 1.8, -1.4, 1.0, 2.2, 0, 0, Math.PI / 2);
  cyl(b, "metal", pal.rust, m, 0.16, 1.8, -1.4, 1.0, -2.2, 0, 0, Math.PI / 2);
  box(b, "glow", "#939393", m, 0.5, 0.16, 0.03, 0, 3.9, 2.18);
}

function antenna(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  cyl(b, "metal", pal.darkMetal, m, 0.3, 0.35, 0, 0.17, 0);
  for (let i = 0; i < 3; i += 1) {
    const r = 1.7 - i * 0.25;
    const h = 4.5 - i * 0.3;
    cyl(b, "metal", mix(pal.metal, "#7D8A86", 0.2), m, 0.05, h, Math.cos(i * 2.1) * r, 0.35 + h / 2, Math.sin(i * 2.1) * r, 0, 0, 0.08 * i);
    cyl(b, "metal", pal.metal, m, 0.035, h * 0.7, Math.cos(i * 2.1) * r, 0.35 + h * 0.35, Math.sin(i * 2.1) * r, 0, 0, -0.25);
  }
  cyl(b, "metal", pal.metal, m, 0.12, 8, 0, 4.2, 0, 0, 0, 0, true);
  box(b, "metal", pal.darkMetal, m, 2.6, 0.1, 0.1, 0, 6.2, 0);
  box(b, "metal", pal.darkMetal, m, 2.0, 0.1, 0.1, 0, 7.1, 0);
  part(b, "metal", UNIT.sphere, pal.concreteAlt, m, 0, 4.6, 0, 0.7, 0, 0, 0.2, 0.2, 2.4);
  box(b, "glow", "#7D7D7D", m, 0.12, 0.12, 0.12, 0, 8.25, 0);
}

function crashedHeli(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  const color = mix(pal.metal, "#5D6152", 0.25);
  box(b, "metal", color, m, 2.2, 1.7, 5.6, 0, 1.25, 0.5, 0.05);
  box(b, "metal", mix(color, "#FFFFFF", 0.06), m, 2.0, 0.9, 1.9, 0, 1.7, 1.8, -0.18);
  box(b, "glow", "#CBCBCB", m, 1.5, 0.55, 0.06, 0, 1.85, 2.78, -0.18);
  cyl(b, "metal", color, m, 0.42, 5.0, 0, 2.4, -2.8, Math.PI / 2, 0, 0.1);
  box(b, "metal", color, m, 0.3, 1.5, 1.1, 0, 3.4, -5.0, 0.25);
  box(b, "metal", pal.darkMetal, m, 0.2, 5.5, 0.16, 0, 2.4, -3.2, 0.1, 0.3, Math.PI / 2);
  box(b, "metal", pal.darkMetal, m, 0.2, 4.6, 0.16, 0.7, 2.5, -3.2, 0.15, -0.5, Math.PI / 2);
  cyl(b, "metal", pal.darkMetal, m, 0.35, 1.4, 0, 0.5, 0.2, 0, 0, Math.PI / 2);
  cyl(b, "metal", pal.darkMetal, m, 0.35, 1.4, 0, 0.5, 3.2, 0, 0, Math.PI / 2);
  box(b, "solid", "#1B1A18", m, 1.4, 0.3, 2.2, 0.6, 0.2, 0.2, 0.3);
  box(b, "solid", "#1B1A18", m, 0.9, 0.4, 1.4, -0.8, 0.18, 1.1, 0.1, 0.5);
  box(b, "glow", "#939393", m, 0.3, 0.2, 0.05, -0.75, 1.05, 2.45);
}

function flak(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  box(b, "solid", pal.concrete, m, 3.6, 0.5, 3.6, 0, 0.25, 0);
  cyl(b, "metal", pal.metal, m, 1.25, 0.35, 0, 0.68, 0);
  box(b, "metal", pal.darkMetal, m, 1.6, 1.0, 1.6, 0, 1.25, 0);
  for (let i = -1; i <= 1; i += 1) {
    cyl(b, "metal", pal.metal, m, 0.08, 2.6, i * 0.32, 2.4, 0.65, Math.PI / 2 - 0.5, 0, 0);
  }
  box(b, "metal", pal.metal, m, 1.9, 0.7, 0.12, 0, 1.5, 0.85);
  box(b, "metal", pal.metal, m, 0.12, 0.7, 1.6, -0.95, 1.5, 0);
  box(b, "metal", pal.metal, m, 0.12, 0.7, 1.6, 0.95, 1.5, 0);
  box(b, "metal", pal.darkMetal, m, 0.8, 0.5, 0.6, 1.1, 0.9, -1.0);
  sphere(b, "solid", pal.sand, m, 0.35, -1.4, 0.32, 1.4, 1, 0.6, 1, true);
}

function log(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  cyl(b, "solid", mix(pal.wood, "#3E3E3E", 0.2), m, 0.32, 3.4, 0, 0.32, 0, 0, 0, Math.PI / 2);
  cyl(b, "solid", mix(pal.woodAlt, "#737373", 0.4), m, 0.33, 0.04, -1.7, 0.32, 0, 0, 0, Math.PI / 2);
  cyl(b, "solid", mix(pal.woodAlt, "#737373", 0.4), m, 0.33, 0.04, 1.7, 0.32, 0, 0, 0, Math.PI / 2);
  box(b, "solid", pal.wood, m, 0.5, 0.18, 0.9, 0.45, 0.12, 0.4, 0, 0.3, 0);
}

function signFactory(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  box(b, "metal", pal.darkMetal, m, 0.18, 4.2, 0.18, -2.2, 2.1, 0);
  box(b, "metal", pal.darkMetal, m, 0.18, 4.2, 0.18, 2.2, 2.1, 0);
  box(b, "solid", mix(pal.concrete, "#7D8078", 0.4), m, 5.4, 1.8, 0.22, 0, 3.7, 0);
  box(b, "glow", pal.accent, m, 4.4, 0.18, 0.04, 0, 4.2, 0.14);
  for (let i = 0; i < 4; i += 1) {
    box(b, "glow", "#DBDBDB", m, 0.55, 0.6, 0.04, -1.65 + i * 1.1, 3.5, 0.14);
  }
  cyl(b, "metal", pal.metal, m, 0.06, 4.4, 2.25, 2.2, 0.1);
  box(b, "glow", "#7D7D7D", m, 0.12, 0.12, 0.12, 2.25, 4.5, 0.1);
}

function flag(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  cyl(b, "metal", pal.metal, m, 0.06, 5.6, 0, 2.8, 0, 0, 0, 0, true);
  box(b, "metal", pal.darkMetal, m, 0.7, 0.15, 0.7, 0, 0.08, 0);
  box(b, "solid", pal.accent, m, 0.05, 1.2, 1.8, 0.03, 4.7, 0.92);
  box(b, "glow", mix(pal.accent, "#FFFFFF", 0.4), m, 0.04, 0.18, 1.5, 0.04, 5.1, 0.85);
}

function pipe(b: Builder, p: MapProp): void {
  const m = propMatrix(p);
  const pal = b.pal;
  cyl(b, "metal", mix(pal.metal, "#676F64", 0.3), m, 0.38, 6.4, 0, 0.42, 0, 0, 0, Math.PI / 2);
  cyl(b, "metal", mix(pal.metal, "#000000", 0.2), m, 0.48, 0.2, -2.4, 0.42, 0, 0, 0, Math.PI / 2);
  cyl(b, "metal", mix(pal.metal, "#000000", 0.2), m, 0.48, 0.2, 0, 0.42, 0, 0, 0, Math.PI / 2);
  cyl(b, "metal", mix(pal.metal, "#000000", 0.2), m, 0.48, 0.2, 2.4, 0.42, 0, 0, 0, Math.PI / 2);
  box(b, "metal", pal.rust, m, 0.3, 0.1, 0.1, -1.2, 0.8, 0);
  box(b, "glow", "#C7C7C7", m, 0.05, 0.5, 0.05, 0, 0.95, 0.38);
}

const BUILDERS: Record<PropKind, (b: Builder, p: MapProp) => void> = {
  crate,
  barrier,
  sandbag: sandbags,
  sandwall: sandbags,
  tree: (b, p) => tree(b, p, false),
  pine: (b, p) => tree(b, p, true),
  rock,
  barrel: () => {},
  watchtower,
  building,
  container,
  truck: vehicle,
  jeep: vehicle,
  apc: vehicle,
  wreck: vehicle,
  targetboard,
  tent,
  streetlight,
  rubble,
  ruin,
  hangar,
  fence,
  bush,
  dune,
  gate,
  barbedwire,
  fuelTank,
  antenna,
  crashedHeli,
  flak,
  log,
  signFactory,
  flag,
  pipe,
};

export interface PropGeometrySet {
  solid: THREE.BufferGeometry | null;
  metal: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  foliage: THREE.BufferGeometry | null;
}

export function buildLevelPropGeometries(
  level: LevelDef,
  props: MapProp[],
  quality: Quality,
): PropGeometrySet {
  const b = makeBuilder(level, quality);
  for (const p of props) {
    const fn = BUILDERS[p.kind];
    if (fn) fn(b, p);
  }
  return {
    solid: b.solid.merge(),
    metal: b.metal.merge(),
    glow: b.glow.merge(),
    foliage: b.foliage.merge(),
  };
}
