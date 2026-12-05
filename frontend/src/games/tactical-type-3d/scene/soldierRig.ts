import * as THREE from "three";
import { RoundedBoxGeometry } from "three-stdlib";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CharacterAnimator } from "../game/CharacterAnimator";
import type { EnemyRuntime, GearKind, PlayerRuntime, Quality, WeaponKind } from "../game/types";
import { fabricTexture } from "./textures";

/*
 * The soldier.
 *
 * A Quaternius humanoid (65 bones, 43 clips) is the animated body; the pack is
 * a bare-skinned base mesh, so the tactical kit is built here and attached to
 * the skeleton itself. Every plate, pouch and boot is a rigid piece bound to
 * the bone it belongs on, which means it follows the real animation instead of
 * floating beside a proxy rig. The under-suit is recoloured to camo fabric, so
 * limbs never read as skin between the armour.
 *
 * `root` is the world transform (position, Y yaw, archetype scale). `visual`
 * carries lean and bob and never affects gameplay. `weapon` is a rig-level
 * object driven by aim/recoil state rather than bone-parented: at third-person
 * range that reads as a two-handed carry without needing IK, and it keeps the
 * muzzle aligned with the muzzle flashes the combat system already emits.
 */

const GEO = new Map<string, THREE.BufferGeometry>();

function rbox(w: number, h: number, d: number, r = 0.02): THREE.BufferGeometry {
  const key = `r${w}|${h}|${d}|${r}`;
  let g = GEO.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 2, r);
    GEO.set(key, g);
  }
  return g;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg = 12,
  open = false,
): THREE.BufferGeometry {
  const key = `c${rt}|${rb}|${h}|${seg}|${open}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    GEO.set(key, g);
  }
  return g;
}

function sph(r: number, seg = 14, rings = 10): THREE.BufferGeometry {
  const key = `s${r}|${seg}|${rings}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, rings);
    GEO.set(key, g);
  }
  return g;
}

function cone(r: number, h: number, seg = 8): THREE.BufferGeometry {
  const key = `k${r}|${h}|${seg}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.ConeGeometry(r, h, seg);
    GEO.set(key, g);
  }
  return g;
}

function torus(r: number, tube: number, seg = 16, rad = 8): THREE.BufferGeometry {
  const key = `t${r}|${tube}|${seg}|${rad}`;
  let g = GEO.get(key);
  if (!g) {
    g = new THREE.TorusGeometry(r, tube, rad, seg);
    GEO.set(key, g);
  }
  return g;
}

const range = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function shade(hex: string, factor: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(factor).getHexString()}`;
}

export interface SoldierPalette {
  camo: string;
  vest: string;
  gear: string;
  boots: string;
  accent: string;
  visor: string;
}

export function paletteFor(opts: {
  camo: string;
  accent: string;
  visor: string;
  isPlayer?: boolean;
}): SoldierPalette {
  if (opts.isPlayer) {
    return {
      camo: opts.camo,
      vest: "#2B3128",
      gear: "#21251F",
      boots: "#191B17",
      accent: "#6BDDD0",
      visor: "#6BDDD0",
    };
  }
  return {
    camo: opts.camo,
    vest: shade(opts.camo, 0.66),
    gear: shade(opts.camo, 0.44),
    boots: shade(opts.camo, 0.32),
    accent: opts.accent,
    visor: opts.visor,
  };
}

interface SoldierMaterials {
  fabric: THREE.MeshStandardMaterial;
  vest: THREE.MeshStandardMaterial;
  gear: THREE.MeshStandardMaterial;
  boots: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  visor: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  flashable: THREE.MeshStandardMaterial[];
}

function makeMaterials(p: SoldierPalette, seed: number): SoldierMaterials {
  const fabric = new THREE.MeshStandardMaterial({
    map: fabricTexture(p.camo, shade(p.camo, 1.28), seed),
    roughness: 0.94,
    metalness: 0.02,
  });
  const vest = new THREE.MeshStandardMaterial({
    color: p.vest,
    roughness: 0.78,
    metalness: 0.08,
  });
  const gear = new THREE.MeshStandardMaterial({
    color: p.gear,
    roughness: 0.85,
    metalness: 0.04,
  });
  const boots = new THREE.MeshStandardMaterial({
    color: p.boots,
    roughness: 0.72,
    metalness: 0.06,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: "#2C2F33",
    roughness: 0.38,
    metalness: 0.72,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: "#1D2022",
    roughness: 0.62,
    metalness: 0.22,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: p.accent,
    roughness: 0.45,
    metalness: 0.25,
    emissive: p.accent,
    emissiveIntensity: 0.28,
  });
  const visor = new THREE.MeshStandardMaterial({
    color: p.visor,
    roughness: 0.16,
    metalness: 0.55,
    emissive: p.visor,
    emissiveIntensity: 1.35,
  });
  const foliage = new THREE.MeshStandardMaterial({
    color: p.camo,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });
  const cloth = new THREE.MeshStandardMaterial({
    color: shade(p.vest, 0.55),
    roughness: 0.98,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  return {
    fabric,
    vest,
    gear,
    boots,
    metal,
    polymer,
    accent,
    visor,
    foliage,
    cloth,
    flashable: [fabric, vest, gear, boots, polymer],
  };
}

export interface WeaponHandle {
  group: THREE.Group;
  flash: THREE.Sprite;
  muzzle: THREE.Object3D;
  muzzleZ: number;
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  shadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

export function buildWeapon(
  kind: WeaponKind,
  mats: SoldierMaterials,
  flashTexture: THREE.Texture,
): WeaponHandle {
  const group = new THREE.Group();
  group.name = `weapon:${kind}`;
  const muzzleZ =
    kind === "sniper" ? 0.86 : kind === "cannon" ? 0.82 : kind === "lmg" ? 0.72 : 0.66;

  if (kind === "cannon") {
    addPart(group, rbox(0.11, 0.13, 0.42, 0.02), mats.metal, 0, 0.04, 0.12);
    addPart(group, cyl(0.052, 0.058, 0.62, 12), mats.metal, 0, 0.045, 0.5, Math.PI / 2);
    addPart(group, rbox(0.14, 0.11, 0.16, 0.02), mats.polymer, 0, 0.045, 0.78);
    addPart(group, cyl(0.135, 0.135, 0.12, 14), mats.polymer, 0, -0.12, 0.08, 0, 0, Math.PI / 2);
    addPart(group, torus(0.06, 0.012, 14, 6), mats.accent, 0, 0.045, 0.22, Math.PI / 2);
    addPart(group, torus(0.06, 0.012, 14, 6), mats.accent, 0, 0.045, 0.34, Math.PI / 2);
    addPart(group, rbox(0.06, 0.16, 0.08, 0.02), mats.polymer, 0, -0.11, -0.02, 0.25);
    addPart(group, rbox(0.075, 0.09, 0.24, 0.02), mats.polymer, 0, 0.02, -0.22);
  } else if (kind === "sniper") {
    addPart(group, rbox(0.08, 0.09, 0.4, 0.018), mats.polymer, 0, 0.02, 0.08);
    addPart(group, cyl(0.017, 0.019, 0.62, 10), mats.metal, 0, 0.03, 0.52, Math.PI / 2);
    addPart(group, cyl(0.026, 0.026, 0.16, 12), mats.metal, 0, 0.03, 0.82, Math.PI / 2);
    addPart(group, cyl(0.028, 0.028, 0.2, 14), mats.metal, 0, 0.13, 0.16, Math.PI / 2);
    addPart(group, cyl(0.034, 0.034, 0.05, 14), mats.visor, 0, 0.13, 0.27, Math.PI / 2);
    addPart(group, cyl(0.034, 0.034, 0.03, 14), mats.visor, 0, 0.13, 0.05, Math.PI / 2);
    addPart(group, rbox(0.05, 0.13, 0.07, 0.015), mats.polymer, 0, -0.095, 0.02, 0.22);
    addPart(group, rbox(0.06, 0.07, 0.22, 0.02), mats.polymer, 0, 0.0, -0.18);
    addPart(group, rbox(0.012, 0.16, 0.012), mats.metal, -0.03, -0.09, 0.5, 0, 0, 0.32, 1, 1, 1, false);
    addPart(group, rbox(0.012, 0.16, 0.012), mats.metal, 0.03, -0.09, 0.5, 0, 0, -0.32, 1, 1, 1, false);
  } else if (kind === "lmg") {
    addPart(group, rbox(0.105, 0.12, 0.44, 0.02), mats.metal, 0, 0.03, 0.1);
    addPart(group, cyl(0.026, 0.028, 0.5, 10), mats.metal, 0, 0.04, 0.5, Math.PI / 2);
    addPart(group, cyl(0.04, 0.04, 0.26, 12, true), mats.polymer, 0, 0.04, 0.44, Math.PI / 2);
    addPart(group, rbox(0.15, 0.14, 0.14, 0.025), mats.polymer, 0, -0.11, 0.12);
    addPart(group, rbox(0.05, 0.14, 0.07, 0.015), mats.polymer, 0, -0.1, -0.04, 0.25);
    addPart(group, rbox(0.08, 0.09, 0.22, 0.02), mats.polymer, 0, 0.01, -0.2);
    addPart(group, rbox(0.07, 0.025, 0.12, 0.008), mats.gear, 0, 0.1, 0.1);
  } else {
    const long = kind === "rifle";
    addPart(group, rbox(0.082, 0.095, long ? 0.42 : 0.36, 0.018), mats.polymer, 0, 0.02, long ? 0.1 : 0.08);
    addPart(group, cyl(0.017, 0.019, long ? 0.38 : 0.32, 10), mats.metal, 0, 0.03, long ? 0.44 : 0.4, Math.PI / 2);
    addPart(group, rbox(0.072, 0.068, long ? 0.26 : 0.22, 0.02), mats.gear, 0, 0.02, long ? 0.3 : 0.27);
    addPart(group, cyl(0.024, 0.024, 0.06, 12), mats.metal, 0, 0.03, long ? 0.65 : 0.59, Math.PI / 2);
    addPart(group, rbox(0.05, 0.14, 0.075, 0.015), mats.polymer, 0, -0.1, 0.04, 0.22);
    addPart(group, rbox(0.048, 0.13, 0.065, 0.012), mats.metal, 0, -0.07, 0.14, 0.12);
    addPart(group, rbox(0.062, 0.075, 0.2, 0.02), mats.polymer, 0, 0.005, -0.17);
    addPart(group, rbox(0.05, 0.05, 0.11, 0.015), mats.gear, 0, 0.08, 0.08);
    addPart(group, rbox(0.012, 0.028, 0.012), mats.metal, 0, 0.12, 0.16);
    addPart(group, rbox(0.012, 0.024, 0.012), mats.metal, 0, 0.105, -0.03);
    addPart(group, rbox(0.016, 0.02, 0.09), mats.gear, 0, 0.045, -0.05, 0, 0, 0, 1, 1, 1, false);
  }

  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flashTexture,
      color: "#DDDDDD",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );
  const flashY = kind === "sniper" ? 0.13 : 0.04;
  flash.position.set(0, flashY, muzzleZ);
  flash.scale.setScalar(kind === "cannon" ? 0.8 : kind === "sniper" ? 0.62 : 0.5);
  flash.visible = false;
  group.add(flash);

  const muzzle = new THREE.Object3D();
  muzzle.position.copy(flash.position);
  group.add(muzzle);

  return { group, flash, muzzle, muzzleZ };
}

/* ── Gear ───────────────────────────────────────────────────────────────── */

function headGear(parent: THREE.Object3D, mats: SoldierMaterials, kind: GearKind): void {
  const helm = kind === "heavy" ? 1.09 : kind === "boss" ? 1.1 : 1;

  if (kind === "ghillie") {
    addPart(parent, sph(1), mats.foliage, 0, 1.7, -0.005, 0, 0, 0, 0.165, 0.15, 0.175);
    addPart(parent, cyl(0.02, 0.02, 0.03, 8), mats.gear, 0, 1.83, -0.01);
    addPart(parent, cyl(0.3, 0.3, 0.012, 18), mats.foliage, 0, 1.79, -0.01);
    addPart(parent, sph(1), mats.gear, 0, 1.66, 0.075, 0, 0, 0, 0.1, 0.1, 0.065);
  } else if (kind === "rookie") {
    addPart(parent, sph(1), mats.gear, 0, 1.66, -0.005, 0, 0, 0, 0.125, 0.142, 0.132);
    addPart(parent, cyl(0.135, 0.14, 0.075, 14), mats.foliage, 0, 1.79, -0.01, 0, 0, 0, 1, 1, 1.02);
    addPart(parent, rbox(0.19, 0.025, 0.11, 0.01), mats.foliage, 0, 1.755, 0.09);
    addPart(parent, rbox(0.17, 0.028, 0.06, 0.01), mats.accent, 0, 1.785, 0.05, 0.08);
  } else {
    addPart(parent, sph(1), mats.gear, 0, 1.66, -0.005, 0, 0, 0, 0.128 * helm, 0.143 * helm, 0.134 * helm);
    addPart(parent, sph(1), mats.vest, 0, 1.725, -0.012, 0, 0, 0, 0.162 * helm, 0.152 * helm, 0.172 * helm);
    addPart(parent, cyl(0.158 * helm, 0.164 * helm, 0.045, 16, true), mats.gear, 0, 1.665, -0.012);
    addPart(parent, rbox(0.215 * helm, 0.082, 0.03, 0.012), mats.visor, 0, 1.715, 0.15);
    addPart(parent, rbox(0.1 * helm, 0.05, 0.03, 0.01), mats.gear, 0, 1.79, 0.14);
    addPart(parent, cyl(0.018, 0.018, 0.035, 8), mats.visor, 0, 1.79, 0.163, Math.PI / 2);
    for (const side of [-1, 1]) {
      addPart(
        parent,
        cyl(0.058, 0.058, 0.035, 12),
        mats.gear,
        side * 0.153 * helm,
        1.69,
        -0.012,
        0,
        0,
        Math.PI / 2,
      );
      addPart(
        parent,
        rbox(0.028, 0.055, 0.075),
        mats.accent,
        side * 0.165 * helm,
        1.745,
        0.04,
        0,
        0,
        0,
        1,
        1,
        1,
        false,
      );
    }
    addPart(parent, cyl(0.006, 0.008, 0.24, 6), mats.metal, 0.14 * helm, 1.83, -0.08);
    addPart(parent, sph(0.02, 8, 6), mats.accent, 0.14 * helm, 1.95, -0.08);
  }

  if (kind === "heavy") {
    addPart(parent, rbox(0.24, 0.1, 0.06, 0.02), mats.metal, 0, 1.7, 0.16);
    addPart(parent, rbox(0.22, 0.09, 0.02, 0.01), mats.visor, 0, 1.71, 0.19);
  }

  if (kind === "boss") {
    for (const side of [-1, 1]) {
      addPart(parent, cone(0.05, 0.2, 5), mats.metal, side * 0.16, 1.85, -0.02, 0, 0, side * -0.45);
      addPart(parent, rbox(0.02, 0.14, 0.09, 0.008), mats.accent, side * 0.16, 1.9, 0.12, 0, 0, side * -0.3);
    }
    addPart(parent, rbox(0.3, 0.045, 0.05, 0.012), mats.accent, 0, 1.76, 0.15, 0, 0, 0, 1, 0.4, 1, false);
  }
}

function torsoGear(parent: THREE.Object3D, mats: SoldierMaterials, kind: GearKind): void {
  const heavy = kind === "heavy" || kind === "boss";
  const bulk = heavy ? 1.12 : 1;

  addPart(parent, rbox(0.35 * bulk, 0.36 * bulk, 0.13, 0.028), mats.vest, 0, 1.265, 0.07);
  addPart(parent, rbox(0.33 * bulk, 0.33 * bulk, 0.1, 0.026), mats.vest, 0, 1.26, -0.085);
  for (const side of [-1, 1]) {
    addPart(parent, rbox(0.03, 0.27, 0.2, 0.008), mats.gear, side * 0.18 * bulk, 1.26, -0.005);
    addPart(parent, rbox(0.075, 0.055, 0.25, 0.018), mats.gear, side * 0.105, 1.455, 0.005);
    addPart(parent, rbox(0.05, 0.05, 0.03, 0.01), mats.accent, side * 0.105, 1.455, 0.135);
  }

  addPart(parent, rbox(0.09, 0.105, 0.055, 0.012), mats.gear, -0.1, 1.14, 0.145);
  addPart(parent, rbox(0.09, 0.105, 0.055, 0.012), mats.gear, 0, 1.14, 0.15);
  addPart(parent, rbox(0.09, 0.105, 0.055, 0.012), mats.gear, 0.1, 1.14, 0.145);
  addPart(parent, rbox(0.14, 0.055, 0.03, 0.008), mats.polymer, 0, 1.36, 0.145);
  addPart(parent, rbox(0.055, 0.02, 0.012), mats.accent, 0.095, 1.33, 0.15);

  if (heavy) {
    addPart(parent, rbox(0.4 * bulk, 0.2, 0.16, 0.03), mats.metal, 0, 1.37, 0.08);
    addPart(parent, rbox(0.17, 0.05, 0.02, 0.008), mats.visor, 0, 1.4, 0.17);
    for (const side of [-1, 1]) {
      addPart(parent, rbox(0.09, 0.16, 0.08, 0.02), mats.gear, side * 0.17, 1.15, 0.13);
    }
  }

  addPart(parent, cyl(0.183, 0.183, 0.075, 16, true), mats.gear, 0, 1.015, -0.015, 0, 0, 0, 1, 1, 0.75);
  addPart(parent, rbox(0.075, 0.05, 0.028, 0.01), mats.metal, 0, 1.015, 0.125);
  addPart(parent, rbox(0.055, 0.06, 0.09, 0.015), mats.gear, -0.19, 0.99, 0.04);

  addPart(parent, rbox(0.3 * bulk, 0.34 * bulk, 0.17, 0.035), mats.vest, 0, 1.25, -0.2);
  addPart(parent, cyl(0.055, 0.055, 0.34, 12), mats.gear, 0, 1.43, -0.2, 0, 0, Math.PI / 2);
  addPart(parent, cyl(0.005, 0.007, 0.32, 6), mats.metal, 0.13, 1.51, -0.24);
  addPart(parent, sph(0.015, 8, 6), mats.accent, 0.13, 1.69, -0.24);
  if (kind === "heavy") {
    addPart(parent, rbox(0.11, 0.16, 0.1, 0.02), mats.metal, 0.18, 1.23, -0.2);
    addPart(parent, rbox(0.11, 0.16, 0.1, 0.02), mats.metal, -0.18, 1.23, -0.2);
  }
}

function limbGear(parent: THREE.Object3D, mats: SoldierMaterials, kind: GearKind): void {
  const heavy = kind === "heavy" || kind === "boss";
  for (const side of [-1, 1]) {
    addPart(
      parent,
      rbox(heavy ? 0.2 : 0.145, heavy ? 0.14 : 0.1, heavy ? 0.23 : 0.18, 0.03),
      kind === "boss" ? mats.metal : mats.vest,
      side * 0.255,
      1.47,
      -0.02,
    );
    if (kind === "boss") {
      addPart(parent, cone(0.045, 0.18, 5), mats.metal, side * 0.28, 1.57, -0.02, 0, 0, side * -0.8);
      addPart(parent, rbox(0.03, 0.03, 0.12), mats.accent, side * 0.26, 1.5, 0.04, 0, 0, 0, 1, 1, 1, false);
    }
    addPart(parent, rbox(0.12, 0.09, 0.12, 0.025), mats.gear, side * 0.47, 1.455, -0.07);
    addPart(parent, cyl(0.052, 0.058, 0.06, 10), mats.gear, side * 0.67, 1.455, -0.065, 0, 0, Math.PI / 2);
    addPart(parent, rbox(0.11, 0.075, 0.155, 0.025), mats.boots, side * 0.735, 1.455, -0.055);
    addPart(parent, rbox(0.04, 0.02, 0.08, 0.008), mats.gear, side * 0.745, 1.492, -0.03);
  }

  addPart(parent, rbox(0.095, 0.14, 0.09, 0.02), mats.gear, -0.14, 0.815, 0.055);
  addPart(parent, rbox(0.05, 0.075, 0.025, 0.01), mats.metal, -0.14, 0.76, 0.11);
  addPart(parent, rbox(0.09, 0.12, 0.07, 0.02), mats.gear, 0.145, 0.83, 0.075);
  for (const side of [-1, 1]) {
    addPart(parent, rbox(0.145, 0.155, 0.105, 0.035), mats.gear, side * 0.114, 0.555, 0.075);
    addPart(parent, rbox(0.11, 0.16, 0.04, 0.015), mats.vest, side * 0.114, 0.34, 0.085);
    addPart(parent, rbox(0.15, 0.045, 0.31, 0.02), mats.boots, side * 0.114, 0.028, 0.01);
    addPart(parent, rbox(0.14, 0.17, 0.29, 0.03), mats.boots, side * 0.114, 0.1, -0.01);
    addPart(parent, rbox(0.13, 0.085, 0.08, 0.025), mats.gear, side * 0.114, 0.055, 0.15);
    addPart(parent, cyl(0.075, 0.082, 0.07, 10), mats.boots, side * 0.114, 0.2, -0.02);
  }
}

function ghillieStrands(mats: SoldierMaterials): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  let seed = 0x41c64e6d;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i += 1) {
    const g = new THREE.BoxGeometry(0.014, 0.16 + next() * 0.2, 0.01);
    const m = new THREE.Matrix4();
    const angle = next() * Math.PI * 2;
    const radius = 0.2 + next() * 0.2;
    m.makeRotationY(angle);
    m.setPosition(
      Math.cos(angle) * radius,
      1.42 + next() * 0.34,
      Math.sin(angle) * radius * 0.55,
    );
    g.applyMatrix4(m);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  const mesh = new THREE.Mesh(merged, mats.foliage);
  mesh.castShadow = true;
  return mesh;
}

interface RigBones {
  pelvis: THREE.Bone;
  spine03: THREE.Bone;
  head: THREE.Bone;
  neck: THREE.Bone;
}

function findBones(scene: THREE.Object3D): RigBones | null {
  const get = (name: string) => scene.getObjectByName(name) as THREE.Bone | undefined;
  const pelvis = get("pelvis");
  const spine03 = get("spine_03");
  const head = get("Head");
  const neck = get("neck_01");
  if (!pelvis || !spine03 || !head || !neck) return null;
  return { pelvis, spine03, head, neck };
}

export interface SoldierOptions {
  isPlayer: boolean;
  gear: GearKind;
  camo: string;
  accent: string;
  visor: string;
  weapon: WeaponKind;
  quality: Quality;
}

export interface SoldierHandle {
  root: THREE.Group;
  visual: THREE.Group;
  animator: CharacterAnimator;
  weapon: WeaponHandle;
  setEnemy(enemy: EnemyRuntime, dt: number): void;
  setPlayer(player: PlayerRuntime, locked: boolean, dt: number): void;
  setMenuPose(t: number, dt: number): void;
  dispose(): void;
}

export function createSoldier(
  model: THREE.Object3D,
  clips: THREE.AnimationClip[],
  opts: SoldierOptions,
  flashTex: THREE.Texture,
): SoldierHandle {
  const palette = paletteFor(opts);
  const mats = makeMaterials(palette, opts.isPlayer ? 0x51ee : opts.camo.length * 997);
  const cloned = cloneSkeleton(model) as THREE.Object3D;
  const ownedGeo: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [
    mats.fabric,
    mats.vest,
    mats.gear,
    mats.boots,
    mats.metal,
    mats.polymer,
    mats.accent,
    mats.visor,
    mats.foliage,
    mats.cloth,
  ];

  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (mesh.name === "Eyes" || mesh.name === "Eyebrows") {
      mesh.visible = false;
      return;
    }
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.material = mats.fabric;
    } else if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        const dup = m.clone();
        ownedMats.push(dup);
        return dup;
      });
    } else {
      const dup = mesh.material.clone();
      ownedMats.push(dup);
      mesh.material = dup;
    }
  });

  const bones = findBones(cloned);
  if (bones) {
    cloned.updateMatrixWorld(true);

    const headHolder = new THREE.Group();
    headGear(headHolder, mats, opts.gear);
    for (const child of [...headHolder.children]) {
      bones.head.attach(child);
    }

    const gaiter = new THREE.Mesh(cyl(0.088, 0.1, 0.13, 10), mats.gear);
    gaiter.position.set(0, 1.555, -0.01);
    gaiter.castShadow = true;
    bones.neck.attach(gaiter);

    const chest = new THREE.Group();
    torsoGear(chest, mats, opts.gear);
    for (const child of [...chest.children]) {
      if (child.position.y < 1.05) bones.pelvis.attach(child);
      else bones.spine03.attach(child);
    }

    const limbs = new THREE.Group();
    limbGear(limbs, mats, opts.gear);
    for (const child of [...limbs.children]) {
      const x = child.position.x;
      const y = child.position.y;
      const side = x < 0 ? "r" : "l";
      let boneName = "spine_03";
      if (y > 1.08) {
        if (Math.abs(x) > 0.7) boneName = `hand_${side}`;
        else if (Math.abs(x) > 0.39) boneName = `lowerarm_${side}`;
        else if (Math.abs(x) > 0.14) boneName = `upperarm_${side}`;
      } else if (y < 0.24) {
        boneName = `foot_${side}`;
      } else if (y < 0.62) {
        boneName = `calf_${side}`;
      } else if (y < 0.95) {
        boneName = `thigh_${side}`;
      }
      const bone = cloned.getObjectByName(boneName) as THREE.Bone | undefined;
      (bone ?? bones.spine03).attach(child);
    }

    if (opts.gear === "ghillie") {
      const strands = ghillieStrands(mats);
      ownedGeo.push(strands.geometry);
      bones.spine03.attach(strands);
    }

    if (opts.gear === "boss") {
      const capeGeo = new THREE.CylinderGeometry(
        0.09,
        0.55,
        1.25,
        10,
        1,
        true,
        Math.PI * 0.58,
        Math.PI * 0.84,
      );
      ownedGeo.push(capeGeo);
      const cape = new THREE.Mesh(capeGeo, mats.cloth);
      cape.position.set(0, 0.74, -0.2);
      cape.rotation.x = 0.06;
      cape.castShadow = true;
      bones.spine03.attach(cape);
    }
  }

  const visual = new THREE.Group();
  visual.add(cloned);
  const weapon = buildWeapon(opts.weapon, mats, flashTex);
  visual.add(weapon.group);
  const root = new THREE.Group();
  root.add(visual);

  if (opts.isPlayer) {
    // The player rig faces away from the camera, so the fill sits behind the
    // shoulder where the lens can actually see it.
    const fill = new THREE.PointLight("#E4E4E4", 9, 4.2, 2);
    fill.position.set(0.45, 2.15, -1.35);
    root.add(fill);
  }

  const animator = new CharacterAnimator(cloned, clips, opts.isPlayer);

  const applyHitFlash = (value: number) => {
    for (const mat of mats.flashable) {
      mat.emissive.setRGB(value * 0.75, value * 0.04, value * 0.02);
      mat.emissiveIntensity = 1;
    }
  };

  const setWeaponFlash = (v: number) => {
    weapon.flash.visible = v > 0.04;
    weapon.flash.material.opacity = Math.min(1, v * 1.4);
    const s =
      (opts.weapon === "cannon" ? 0.85 : opts.weapon === "sniper" ? 0.7 : 0.55) *
      (0.8 + v * 0.9);
    weapon.flash.scale.setScalar(s);
    weapon.flash.material.rotation = (v * 97) % Math.PI;
  };

  return {
    root,
    visual,
    animator,
    weapon,
    setEnemy(enemy, dt) {
      root.position.set(enemy.x, enemy.y, enemy.z);
      root.rotation.y = enemy.yaw;
      root.scale.setScalar(enemy.scale);
      animator.setEnemy(enemy.state);
      animator.update(dt);

      const running = enemy.state === "entering" || enemy.state === "reposition";
      const raised = range(enemy.aim, 0, 1);
      const recoil = enemy.fireFlash;
      weapon.group.position.set(
        -0.17,
        lerp(1.04, 1.275, raised) +
          (running ? Math.sin(enemy.stateT * 8 + enemy.id) * 0.012 : 0),
        lerp(-0.05, 0.16, raised) - recoil * 0.055,
      );
      weapon.group.rotation.set(lerp(0.42, 0.015, raised) - recoil * 0.12, 0, 0.02);
      setWeaponFlash(enemy.fireFlash);
      applyHitFlash(enemy.hitFlash);

      const dying = enemy.state === "dying" || enemy.state === "dead";
      if (!dying) {
        visual.position.y = running
          ? Math.abs(Math.sin(enemy.stateT * 7 + enemy.id)) * 0.035
          : 0;
        visual.rotation.z =
          enemy.state === "staggered" ? Math.sin(enemy.stateT * 40) * 0.035 : 0;
      } else {
        visual.position.y = 0;
        visual.rotation.z = 0;
      }
      if (dying) weapon.flash.visible = false;
    },
    setPlayer(player, locked, dt) {
      root.position.set(player.x, player.y, player.z);
      root.rotation.y = Math.PI;
      root.scale.setScalar(1);

      const moving = player.speed > 0.3 && !player.dead && !player.dodge;
      animator.setPlayer({
        moving,
        aim: locked && !player.dead && !player.dodge,
        shoot: player.shotAnim > 0 && !player.dodge,
        reload: player.reloading,
        hit: player.hitAnim > 0,
        roll: Boolean(player.dodge),
        dead: player.dead,
      });
      animator.update(dt);

      const strafe = player.strafeDir;
      const bob = moving ? Math.abs(Math.sin(player.runPhase)) * 0.028 : 0;
      visual.position.y = bob;
      visual.rotation.z = -strafe * 0.055 + (player.dodge ? player.dodge.dir * 0.22 : 0);
      visual.rotation.x = player.reloading ? -0.04 : 0;

      const raised = player.aimWeight;
      const recoil = player.recoil;
      weapon.group.position.set(
        -0.21,
        lerp(1.08, 1.29, raised) + bob * 0.6,
        lerp(0.08, 0.18, raised) - recoil * 0.07,
      );
      weapon.group.rotation.set(
        lerp(0.3, 0.01, raised) - recoil * 0.13 + (player.reloading ? 0.22 : 0),
        -0.04 + (player.reloading ? 0.4 : 0),
        -0.06 + (player.dodge ? player.dodge.dir * 0.25 : 0),
      );
      setWeaponFlash(player.muzzleFlash);
      applyHitFlash(player.hitFlash);
      if (player.dead) weapon.flash.visible = false;
    },
    setMenuPose(t, dt) {
      root.position.set(0, 0, 0);
      root.rotation.y = 0.22 + Math.sin(t * 0.22) * 0.035;
      root.scale.setScalar(1);
      animator.setPlayer({
        moving: false,
        aim: false,
        shoot: false,
        reload: false,
        hit: false,
        roll: false,
        dead: false,
      });
      animator.update(dt);
      visual.position.y = Math.sin(t * 1.1) * 0.006;
      visual.rotation.z = 0;
      visual.rotation.x = 0;
      weapon.group.position.set(-0.2, 1.13, 0.13);
      weapon.group.rotation.set(0.2, -0.06, 0.1);
      weapon.flash.visible = false;
      applyHitFlash(0);
    },
    dispose() {
      animator.dispose();
      for (const mat of ownedMats) mat.dispose();
      for (const geo of ownedGeo) geo.dispose();
      weapon.flash.material.dispose();
      root.removeFromParent();
    },
  };
}
