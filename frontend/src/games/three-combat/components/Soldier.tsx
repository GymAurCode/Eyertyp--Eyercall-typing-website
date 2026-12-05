/**
 * The soldier rig.
 *
 * One `Soldier`, two palettes. Both the player and the enemies are this
 * component with a different palette, which is what keeps them reading as the
 * same species of character while staying clearly distinguishable at a glance:
 * the player is cool slate with a teal optic, the enemies are warm rust, ochre
 * and steel with matching optics.
 *
 * WHY PRIMITIVES AND NOT A GLTF
 *
 * A rigged soldier model is 4–12MB of geometry and textures per character, and
 * this game can put eight of them on screen at once on an integrated GPU. This
 * is a hand-built low-poly figure instead: about 40 triangles of real silhouette
 * per soldier, shared geometry buffers across every instance, and a hand-written
 * rig with four joints (shoulder, elbow, hip, knee) that covers walking, aiming,
 * firing, flinching and falling over. That is the whole animation budget.
 *
 * WHY SHARED GEOMETRY
 *
 * Every soldier asks the cache for the same handful of boxes and capsules, so
 * seven soldiers upload ~40 buffers total rather than 280. Materials are the
 * opposite: cloned per instance, because a hit flash has to light up one
 * enemy and not every enemy of its type.
 */

import { memo, useEffect, useMemo, type ReactNode } from "react";
import * as THREE from "three";

export type PaletteKey = "player" | "basic" | "fast" | "heavy";

interface Palette {
  /** Fatigues. */
  suit: string;
  /** Plate carrier and pouches. */
  vest: string;
  /** Team trim: shoulder flash, helmet band, optic. */
  accent: string;
  /** Gloves, knee pads, straps. */
  gear: string;
  boots: string;
  /** Face — kept dark and featureless so characters read as silhouettes. */
  skin: string;
  /** The visor/optic. The one emissive surface on a character. */
  visor: string;
}

const PALETTES: Record<PaletteKey, Palette> = {
  player: {
    /* Slate rather than black. A soldier has to read as a silhouette against
       dusk concrete, which means a body lighter than the ground it stands on
       rather than one that dissolves into it. */
    suit: "#5C5C5C",
    vest: "#414141",
    accent: "#43C0B1",
    gear: "#303030",
    boots: "#252525",
    skin: "#3F3F3F",
    visor: "#6BDDD0",
  },
  basic: {
    suit: "#4F4F4F",
    vest: "#393939",
    accent: "#898989",
    gear: "#272727",
    boots: "#1D1D1D",
    skin: "#363636",
    visor: "#C2C2C2",
  },
  fast: {
    suit: "#636363",
    vest: "#474747",
    accent: "#C6C6C6",
    gear: "#2D2D2D",
    boots: "#242424",
    skin: "#404040",
    visor: "#E2E2E2",
  },
  heavy: {
    suit: "#4F4F4F",
    vest: "#383838",
    accent: "#A0A0A0",
    gear: "#2D2D2D",
    boots: "#232323",
    skin: "#3B3B3B",
    visor: "#D3D3D3",
  },
};

// ── Geometry cache ───────────────────────────────────────────────

const geoCache = new Map<string, THREE.BufferGeometry>();

function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `b${w},${h},${d}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

function capsule(r: number, len: number): THREE.BufferGeometry {
  const key = `c${r},${len}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CapsuleGeometry(r, len, 3, 8);
    geoCache.set(key, g);
  }
  return g;
}

function sphere(r: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const key = `s${r},${sx},${sy},${sz}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, 10, 8);
    geoCache.set(key, g);
  }
  return g;
}

function cyl(rt: number, rb: number, h: number, seg = 8): THREE.BufferGeometry {
  const key = `y${rt},${rb},${h},${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(key, g);
  }
  return g;
}

// ── Materials ────────────────────────────────────────────────────

export interface SoldierMaterialsSet {
  suit: THREE.MeshStandardMaterial;
  vest: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  gear: THREE.MeshStandardMaterial;
  boots: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  visor: THREE.MeshStandardMaterial;
  /** Weapon body — the only near-metal on a character. */
  metal: THREE.MeshStandardMaterial;
  /** Weapon furniture, slightly lighter so the silhouette has internal detail. */
  metalDark: THREE.MeshStandardMaterial;
  muzzle: THREE.MeshBasicMaterial;
}

function makeMaterials(key: PaletteKey): SoldierMaterialsSet {
  const p = PALETTES[key];
  return {
    /* Roughness carries the material story: 0.9 fabric, 0.62 kit, 0.4 metal. */
    suit: new THREE.MeshStandardMaterial({ color: p.suit, roughness: 0.92, metalness: 0.04 }),
    vest: new THREE.MeshStandardMaterial({ color: p.vest, roughness: 0.64, metalness: 0.12 }),
    accent: new THREE.MeshStandardMaterial({
      color: p.accent,
      roughness: 0.55,
      metalness: 0.1,
      /* Team trim catches the light. It used to carry its own emissive, which
         turned the shoulder flashes and helmet bands into glowing strips rather
         than painted fabric — and pulled the eye to the badges instead of the
         weapon. */
      emissive: new THREE.Color(p.accent),
      emissiveIntensity: 0.1,
    }),
    gear: new THREE.MeshStandardMaterial({ color: p.gear, roughness: 0.8, metalness: 0.08 }),
    boots: new THREE.MeshStandardMaterial({ color: p.boots, roughness: 0.7, metalness: 0.1 }),
    skin: new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.85, metalness: 0 }),
    visor: new THREE.MeshStandardMaterial({
      color: p.visor,
      roughness: 0.25,
      metalness: 0.3,
      emissive: new THREE.Color(p.visor),
      emissiveIntensity: 0.45,
    }),
    /*
     * Weapon metal.
     *
     * This is the fix for "the guns do not read as guns". They were
     * `#2F2F2F` at metalness 0.72 — and a metallic surface lit only by direct
     * lights, with no environment map to reflect, has almost nothing to show:
     * the carbine collapsed to a black stick that vanished against the ground.
     *
     * Real-time gunmetal here is therefore mostly diffuse: a lighter base, a
     * moderate metalness and a low roughness for a tight highlight along the
     * barrel. The silhouette survives; the material still says "steel".
     */
    metal: new THREE.MeshStandardMaterial({
      color: "#5C646F",
      roughness: 0.38,
      metalness: 0.34,
    }),
    metalDark: new THREE.MeshStandardMaterial({
      color: "#414852",
      roughness: 0.5,
      metalness: 0.26,
    }),
    muzzle: new THREE.MeshBasicMaterial({ color: "#E8E8E8", transparent: true, opacity: 0.95 }),
  };
}

/** Emissive-driven hit flash, applied to the materials an instance owns. */
export function setHitFlash(mats: SoldierMaterialsSet, amount: number): void {
  if (amount <= 0.001) {
    mats.suit.emissive.setRGB(0, 0, 0);
    mats.vest.emissive.setRGB(0, 0, 0);
    mats.suit.emissiveIntensity = 0;
    mats.vest.emissiveIntensity = 0;
    return;
  }
  mats.suit.emissive.setRGB(amount, amount * 0.85, amount * 0.85);
  mats.vest.emissive.setRGB(amount, amount * 0.8, amount * 0.8);
  mats.suit.emissiveIntensity = 0.9;
  mats.vest.emissiveIntensity = 0.9;
}

/** Releases the per-instance materials when a soldier unmounts. */
export function disposeMaterials(m: SoldierMaterialsSet): void {
  for (const key of Object.keys(m) as (keyof SoldierMaterialsSet)[]) {
    m[key].dispose();
  }
}

// ── Dimensions ───────────────────────────────────────────────────

/** Every joint position, in torso-local space. Read as a proportion chart. */
export const RIG = {
  hipY: 0.94,
  shoulderY: 0.5,
  shoulderX: 0.205,
  hipX: 0.1,
  upperArm: 0.31,
  foreArm: 0.3,
  thigh: 0.42,
  shin: 0.4,

  /** Weapon mount, blended between low-ready and shouldered. */
  mountReady: new THREE.Vector3(0.09, 0.29, -0.1),
  mountAim: new THREE.Vector3(0.1, 0.4, -0.26),
  /**
   * Where each hand lands, in torso-local space.
   *
   * These are the weapon's own grip and handguard points carried through the
   * 0.82 scale and the mount's offset, so the hands sit on the rifle instead of
   * near it — the single thing that most separates "holding a gun" from "a gun
   * floating beside a person".
   */
  gripReady: new THREE.Vector3(0.09, 0.26, -0.08),
  gripAim: new THREE.Vector3(0.1, 0.32, -0.235),
  foreReady: new THREE.Vector3(0.06, 0.33, -0.28),
  foreAim: new THREE.Vector3(0.1, 0.4, -0.424),

  /*
   * Elbow poles.
   *
   * The direction each upper arm *wants* to point, before the hand pulls it
   * somewhere else. Aiming the whole arm at the hand — the obvious approach —
   * splays both elbows out sideways and the figure reads as a scarecrow. A real
   * rifle hold hangs the upper arm down and folds the forearm forward, and this
   * pair of vectors is the only thing standing between the rig and a T-pose.
   */
  poleRight: new THREE.Vector3(0.22, -1, 0.35).normalize(),
  poleLeft: new THREE.Vector3(-0.5, -1, 0.05).normalize(),
} as const;

// ── The carbine ──────────────────────────────────────────────────

/**
 * A recognisable carbine, in weapon-local space with the muzzle down -Z.
 *
 * Ten parts. The silhouette that matters is receiver → handguard → barrel →
 * muzzle device forward, with the stock, pistol grip and magazine hanging below
 * — a single cylinder does not read as a gun at any distance, which is exactly
 * what the old build had.
 */
function Carbine({ m }: { m: SoldierMaterialsSet }): ReactNode {
  /*
   * Scaled to 0.82 of the modelled size, which puts the muzzle about 0.83m in
   * front of the shoulder — a realistic carbine reach for a 1.82m figure, and
   * short enough that it does not dominate the frame the way a full-size barrel
   * does at gameplay camera distance.
   */
  return (
    <group scale={0.82}>
      {/* Receiver */}
      <mesh geometry={box(0.062, 0.105, 0.3)} material={m.metal} castShadow />
      {/* Handguard */}
      <mesh geometry={box(0.052, 0.058, 0.28)} position={[0, 0.004, -0.29]} material={m.metalDark} castShadow />
      {/* Barrel */}
      <mesh
        geometry={cyl(0.0135, 0.0135, 0.2, 8)}
        position={[0, 0.004, -0.53]}
        rotation={[Math.PI / 2, 0, 0]}
        material={m.metalDark}
        castShadow
      />
      {/* Muzzle device */}
      <mesh
        geometry={cyl(0.022, 0.019, 0.06, 8)}
        position={[0, 0.004, -0.655]}
        rotation={[Math.PI / 2, 0, 0]}
        material={m.metal}
        castShadow
      />
      {/* Stock: buffer tube plus butt plate */}
      <mesh geometry={box(0.03, 0.03, 0.2)} position={[0, 0.012, 0.24]} material={m.metalDark} castShadow />
      <mesh geometry={box(0.055, 0.095, 0.05)} position={[0, 0.006, 0.345]} material={m.metalDark} castShadow />
      {/* Cheek riser */}
      <mesh geometry={box(0.05, 0.028, 0.16)} position={[0, 0.062, 0.22]} material={m.metal} castShadow />
      {/* Pistol grip */}
      <mesh
        geometry={box(0.042, 0.17, 0.052)}
        position={[0, -0.098, 0.03]}
        rotation={[0.28, 0, 0]}
        material={m.metalDark}
        castShadow
      />
      {/* Magazine, canted forward */}
      <mesh
        geometry={box(0.04, 0.2, 0.07)}
        position={[0, -0.125, -0.09]}
        rotation={[0.16, 0, 0]}
        material={m.metalDark}
        castShadow
      />
      {/* Trigger guard */}
      <mesh geometry={box(0.012, 0.045, 0.055)} position={[0, -0.062, -0.012]} material={m.metal} />
      {/* Front sight post, rear aperture */}
      <mesh geometry={box(0.014, 0.04, 0.016)} position={[0, 0.042, -0.42]} material={m.metal} castShadow />
      <mesh geometry={box(0.048, 0.024, 0.018)} position={[0, 0.044, -0.02]} material={m.metal} castShadow />
      {/* Optic — the one piece of team colour on the weapon */}
      <mesh geometry={box(0.03, 0.026, 0.08)} position={[0, 0.056, -0.06]} material={m.accent} castShadow />
      <mesh geometry={box(0.022, 0.018, 0.006)} position={[0, 0.056, -0.101]} material={m.visor} />
    </group>
  );
}

/** Where a muzzle flash is drawn, and how big it is allowed to get. */
export const MUZZLE_OFFSET = new THREE.Vector3(0, 0.004, -0.7);

// ── Pose ─────────────────────────────────────────────────────────

export interface SoldierPose {
  /** 0 standing, 1 full stride. */
  move: number;
  /** Accumulated stride phase, radians. */
  stride: number;
  /** 0 low ready, 1 shouldered. */
  aim: number;
  /** 0..1, 1 the instant a round leaves the barrel. */
  recoil: number;
  /** 0..1 flinch. */
  hurt: number;
  /** 0..1 through the death animation, or null while alive. */
  death: number | null;
  /** 0..1 muzzle flash. */
  flash: number;
  /** Seconds, for breathing. */
  time: number;
}

export interface SoldierRefs {
  root: THREE.Group | null;
  hips: THREE.Group | null;
  torso: THREE.Group | null;
  mount: THREE.Group | null;
  shoulderR: THREE.Group | null;
  elbowR: THREE.Group | null;
  shoulderL: THREE.Group | null;
  elbowL: THREE.Group | null;
  hipR: THREE.Group | null;
  kneeR: THREE.Group | null;
  hipL: THREE.Group | null;
  kneeL: THREE.Group | null;
  flash: THREE.Mesh | null;
}

export function emptyRefs(): SoldierRefs {
  return {
    root: null,
    hips: null,
    torso: null,
    mount: null,
    shoulderR: null,
    elbowR: null,
    shoulderL: null,
    elbowL: null,
    hipR: null,
    kneeR: null,
    hipL: null,
    kneeL: null,
    flash: null,
  };
}

const LATERAL = new THREE.Vector3(1, 0, 0);
const DIR = new THREE.Vector3();
const ELBOW_POS = new THREE.Vector3();
const AXIS_X = new THREE.Vector3();
const AXIS_Y = new THREE.Vector3();
const AXIS_Z = new THREE.Vector3();
const MAT = new THREE.Matrix4();
const QUAT = new THREE.Quaternion();
const QUAT_INV = new THREE.Quaternion();

/**
 * A rotation whose local -Y points along `dir`, with local X kept lateral.
 *
 * Limbs are modelled down their own -Y, so every joint position in the body is
 * written that way and the maths never has to convert. The lateral reference
 * keeps elbows hinging sideways like elbows rather than sideways-into-the-chest
 * like hinges.
 */
function limbQuat(dir: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  AXIS_Y.copy(dir).negate();
  AXIS_X.crossVectors(AXIS_Y, LATERAL);
  if (AXIS_X.lengthSq() < 1e-8) AXIS_X.set(0, 0, 1);
  AXIS_X.normalize();
  AXIS_Z.crossVectors(AXIS_X, AXIS_Y).normalize();
  MAT.makeBasis(AXIS_X, AXIS_Y, AXIS_Z);
  return out.setFromRotationMatrix(MAT);
}

/**
 * Two-bone IK with a pole.
 *
 * The upper arm is aimed at `pole` — where the elbow wants to be — and the
 * forearm then reaches for the hand. That order matters: aiming the whole arm
 * at the hand instead is the version that splays the elbows into a scarecrow,
 * and it is what the first pass of this rig did.
 *
 * The elbow's rotation is stored relative to its parent, so the forearm's world
 * orientation is converted back through the inverse of the shoulder rotation
 * rather than being set in world space.
 */
function reachArm(
  shoulder: THREE.Group,
  elbow: THREE.Group,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  upper: number,
  lower: number,
): void {
  limbQuat(pole, shoulder.quaternion);

  ELBOW_POS.copy(shoulder.position).addScaledVector(pole, upper);

  DIR.copy(target).sub(ELBOW_POS);
  /* Clamp to the arm's length, so an unreachable hand straightens the arm
     rather than stretching it. */
  const reach = Math.max(0.02, DIR.length());
  DIR.multiplyScalar(Math.min(reach, upper + lower - 1e-4) / reach);

  limbQuat(DIR, QUAT);
  QUAT_INV.copy(shoulder.quaternion).invert();
  elbow.quaternion.copy(QUAT_INV).multiply(QUAT);
}

const GRIP = new THREE.Vector3();
const FORE = new THREE.Vector3();

/**
 * The whole animation set, applied in one place.
 *
 * Kept out of the components so the player and the enemies cannot drift apart,
 * and so a state change is one function call rather than a pile of prop maths
 * inside `useFrame`.
 */
export function applyPose(r: SoldierRefs, p: SoldierPose): void {
  const { root, hips, torso, mount, flash } = r;
  if (!root || !hips || !torso || !mount) return;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  // ── Death ─────────────────────────────────────────────────────
  if (p.death !== null) {
    /*
     * Falls backwards over the first 70% of the animation, then settles. The
     * knees buckle first, which is what makes it read as a body losing control
     * rather than a mesh being rotated.
     */
    const k = Math.min(1, p.death / 0.7);
    const ease = 1 - Math.pow(1 - k, 2.2);
    root.rotation.x = -ease * 1.5;
    root.rotation.z = ease * 0.26;
    root.position.y = -ease * 0.42;
    hips.rotation.x = ease * 0.25;

    if (r.hipR) r.hipR.rotation.x = lerp(0, -1.1, ease);
    if (r.hipL) r.hipL.rotation.x = lerp(0, -0.75, ease);
    if (r.kneeR) r.kneeR.rotation.x = lerp(0, 1.7, ease);
    if (r.kneeL) r.kneeL.rotation.x = lerp(0, 1.25, ease);
    if (r.shoulderR) r.shoulderR.rotation.x = lerp(0, 0.5, ease);
    if (r.shoulderL) r.shoulderL.rotation.x = lerp(0, 0.35, ease);
    if (flash) flash.visible = false;
    return;
  }

  // ── Idle breathing ────────────────────────────────────────────
  const breathe = Math.sin(p.time * 1.6) * 0.012;

  // ── Locomotion ────────────────────────────────────────────────
  const swing = Math.sin(p.stride) * 0.62 * p.move;
  const lift = Math.max(0, Math.sin(p.stride + 0.7)) * 0.95 * p.move;
  if (r.hipR) r.hipR.rotation.x = swing;
  if (r.hipL) r.hipL.rotation.x = -swing;
  if (r.kneeR) r.kneeR.rotation.x = -lift;
  if (r.kneeL) r.kneeL.rotation.x = -Math.max(0, Math.sin(p.stride + Math.PI + 0.7)) * 0.95 * p.move;

  /* A whole-body bob, one cycle per two strides. */
  const bob = Math.abs(Math.sin(p.stride)) * 0.035 * p.move;
  root.position.y = bob;
  hips.rotation.x = 0;
  hips.rotation.y = -Math.sin(p.stride) * 0.1 * p.move;

  // ── Weapon and arms ───────────────────────────────────────────
  mount.position.lerpVectors(RIG.mountReady, RIG.mountAim, p.aim);
  /* Low ready points the muzzle down; shouldered levels it. */
  mount.rotation.x = lerp(0.34, 0, p.aim);
  /* Recoil pushes the weapon back along its own axis and lifts the muzzle. */
  mount.position.z += p.recoil * 0.055;
  mount.rotation.x -= p.recoil * 0.1;

  if (r.shoulderR && r.elbowR) {
    GRIP.lerpVectors(RIG.gripReady, RIG.gripAim, p.aim);
    /* The hand rides the weapon, so recoil reaches the wrist too. */
    GRIP.z += p.recoil * 0.05;
    reachArm(r.shoulderR, r.elbowR, GRIP, RIG.poleRight, RIG.upperArm, RIG.foreArm);
  }
  if (r.shoulderL && r.elbowL) {
    FORE.lerpVectors(RIG.foreReady, RIG.foreAim, p.aim);
    reachArm(r.shoulderL, r.elbowL, FORE, RIG.poleLeft, RIG.upperArm, RIG.foreArm);
  }

  // ── Upper body ────────────────────────────────────────────────
  torso.rotation.x = breathe - p.hurt * 0.2 - p.recoil * 0.075;
  torso.rotation.z = p.hurt * 0.1;
  torso.position.y = 0;

  if (flash) {
    flash.visible = p.flash > 0.04;
    const s = 0.55 + p.flash * 0.75;
    flash.scale.setScalar(s);
  }
}

// ── Component ────────────────────────────────────────────────────

export interface SoldierProps {
  palette: PaletteKey;
  refs: SoldierRefs;
  /**
   * Hands the instance's own material set back to the owner.
   *
   * Materials are cloned per soldier rather than shared per palette, which is
   * what lets a hit flash light up the enemy that was hit and not every enemy
   * of the same type. The owner needs the handle to drive it.
   */
  onMaterials?: (m: SoldierMaterialsSet) => void;
}

/**
 * The body itself. No animation happens here — `applyPose` is called from the
 * owner's `useFrame`, which keeps one clock for the whole scene.
 */
export const Soldier = memo(function Soldier({ palette, refs, onMaterials }: SoldierProps) {
  const m = useMemo(() => makeMaterials(palette), [palette]);

  useEffect(() => {
    onMaterials?.(m);
  }, [m, onMaterials]);

  /* Materials are per-instance and are never swapped while the figure stands. */
  useEffect(() => () => disposeMaterials(m), [m]);

  return (
    <group ref={(o) => (refs.root = o)}>
      <group ref={(o) => (refs.hips = o)} position={[0, RIG.hipY, 0]}>
        {/* Pelvis */}
        <mesh geometry={box(0.26, 0.17, 0.19)} material={m.suit} castShadow />
        {/* Belt + magazine pouches, the detail that stops a figure reading as a peg */}
        <mesh geometry={box(0.275, 0.055, 0.2)} position={[0, 0.07, 0]} material={m.vest} castShadow />
        <mesh geometry={box(0.07, 0.075, 0.045)} position={[-0.055, 0.055, -0.115]} material={m.gear} castShadow />
        <mesh geometry={box(0.07, 0.075, 0.045)} position={[0.055, 0.055, -0.115]} material={m.gear} castShadow />

        <group ref={(o) => (refs.torso = o)}>
          {/* Chest */}
          <mesh geometry={box(0.34, 0.34, 0.21)} position={[0, 0.32, 0]} material={m.suit} castShadow />
          {/* Plate carrier */}
          <mesh geometry={box(0.33, 0.29, 0.245)} position={[0, 0.33, 0]} material={m.vest} castShadow />
          {/* Front rig */}
          <mesh geometry={box(0.11, 0.075, 0.05)} position={[-0.085, 0.24, -0.135]} material={m.gear} castShadow />
          <mesh geometry={box(0.11, 0.075, 0.05)} position={[0.085, 0.24, -0.135]} material={m.gear} castShadow />
          {/*
            Assault pack.

            The player spends the entire fight looking at the back of their own
            soldier, and a plate carrier alone is a flat 33x29cm slab — it read
            as a black tablet hanging off the shoulders. A pack breaks that
            rectangle into a body and a lid, gives the silhouette something to
            catch the key light on, and is what a soldier is actually wearing.
          */}
          <mesh geometry={box(0.27, 0.25, 0.12)} position={[0, 0.32, 0.172]} material={m.gear} castShadow />
          <mesh geometry={box(0.285, 0.06, 0.13)} position={[0, 0.45, 0.176]} material={m.vest} castShadow />
          <mesh geometry={box(0.055, 0.14, 0.09)} position={[-0.148, 0.26, 0.12]} material={m.gear} castShadow />
          <mesh geometry={box(0.055, 0.14, 0.09)} position={[0.148, 0.26, 0.12]} material={m.gear} castShadow />
          {/* Radio on the pack */}
          <mesh geometry={box(0.075, 0.11, 0.05)} position={[0.105, 0.42, 0.115]} material={m.gear} castShadow />
          {/* Neck */}
          <mesh geometry={cyl(0.055, 0.06, 0.09, 8)} position={[0, 0.52, 0]} material={m.skin} castShadow />
          {/* Head + helmet */}
          <mesh geometry={sphere(0.108)} position={[0, 0.63, 0]} material={m.skin} castShadow />
          <mesh geometry={sphere(0.122, 1, 0.82, 1.04)} position={[0, 0.655, 0.006]} material={m.suit} castShadow />
          {/* Helmet band in team colour */}
          <mesh geometry={box(0.15, 0.022, 0.2)} position={[0, 0.618, 0.01]} material={m.accent} />
          {/* Optic / visor — the one glowing face, so aim direction is legible */}
          <mesh geometry={box(0.13, 0.042, 0.035)} position={[0, 0.632, -0.098]} material={m.visor} />
          {/* Counterweight pouch and side rails. The helmet is otherwise a
              featureless dome from behind — which, again, is the angle the player
              looks at for the whole encounter. */}
          <mesh geometry={box(0.1, 0.055, 0.05)} position={[0, 0.598, 0.106]} material={m.gear} castShadow />
          <mesh geometry={box(0.028, 0.038, 0.17)} position={[-0.117, 0.632, 0]} material={m.gear} />
          <mesh geometry={box(0.028, 0.038, 0.17)} position={[0.117, 0.632, 0]} material={m.gear} />

          {/* Shoulder flash, left side */}
          <mesh geometry={box(0.075, 0.05, 0.16)} position={[-0.185, 0.46, 0]} material={m.accent} />

          {/* Weapon mount — the carbine hangs off the torso, not a hand, so its
              orientation is authored once instead of chased through a chain of
              joint rotations. The hands are then posed onto it. */}
          <group ref={(o) => (refs.mount = o)}>
            <Carbine m={m} />
            <mesh
              ref={(o) => (refs.flash = o)}
              position={MUZZLE_OFFSET.toArray()}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.075, 0.24, 7, 1, true]} />
              <primitive object={m.muzzle} attach="material" />
            </mesh>
          </group>

          {/* Right arm — weapon hand */}
          <group ref={(o) => (refs.shoulderR = o)} position={[RIG.shoulderX, RIG.shoulderY, 0]}>
            <mesh geometry={sphere(0.075)} material={m.vest} castShadow />
            <mesh geometry={capsule(0.055, RIG.upperArm)} position={[0, -RIG.upperArm / 2, 0]} material={m.suit} castShadow />
            <group ref={(o) => (refs.elbowR = o)} position={[0, -RIG.upperArm, 0]}>
              <mesh geometry={box(0.085, 0.055, 0.09)} material={m.gear} castShadow />
              <mesh geometry={capsule(0.048, RIG.foreArm)} position={[0, -RIG.foreArm / 2, 0]} material={m.suit} castShadow />
              <mesh geometry={box(0.075, 0.09, 0.075)} position={[0, -RIG.foreArm - 0.04, 0]} material={m.gear} castShadow />
            </group>
          </group>

          {/* Left arm — support hand on the handguard */}
          <group ref={(o) => (refs.shoulderL = o)} position={[-RIG.shoulderX, RIG.shoulderY, 0]}>
            <mesh geometry={sphere(0.075)} material={m.vest} castShadow />
            <mesh geometry={capsule(0.055, RIG.upperArm)} position={[0, -RIG.upperArm / 2, 0]} material={m.suit} castShadow />
            <group ref={(o) => (refs.elbowL = o)} position={[0, -RIG.upperArm, 0]}>
              <mesh geometry={box(0.085, 0.055, 0.09)} material={m.gear} castShadow />
              <mesh geometry={capsule(0.048, RIG.foreArm)} position={[0, -RIG.foreArm / 2, 0]} material={m.suit} castShadow />
              <mesh geometry={box(0.072, 0.085, 0.075)} position={[0, -RIG.foreArm - 0.04, 0]} material={m.gear} castShadow />
            </group>
          </group>
        </group>

        {/* Legs. Hip and knee only — enough for a walk cycle without IK. */}
        <group ref={(o) => (refs.hipR = o)} position={[RIG.hipX, -0.05, 0]}>
          <mesh geometry={capsule(0.072, RIG.thigh)} position={[0, -RIG.thigh / 2, 0]} material={m.suit} castShadow />
          <group ref={(o) => (refs.kneeR = o)} position={[0, -RIG.thigh, 0]}>
            <mesh geometry={box(0.11, 0.07, 0.1)} position={[0, -0.015, -0.02]} material={m.gear} castShadow />
            <mesh geometry={capsule(0.058, RIG.shin)} position={[0, -RIG.shin / 2, 0]} material={m.suit} castShadow />
            <mesh geometry={box(0.1, 0.085, 0.19)} position={[0, -RIG.shin - 0.035, -0.028]} material={m.boots} castShadow />
          </group>
        </group>
        <group ref={(o) => (refs.hipL = o)} position={[-RIG.hipX, -0.05, 0]}>
          <mesh geometry={capsule(0.072, RIG.thigh)} position={[0, -RIG.thigh / 2, 0]} material={m.suit} castShadow />
          <group ref={(o) => (refs.kneeL = o)} position={[0, -RIG.thigh, 0]}>
            <mesh geometry={box(0.11, 0.07, 0.1)} position={[0, -0.015, -0.02]} material={m.gear} castShadow />
            <mesh geometry={capsule(0.058, RIG.shin)} position={[0, -RIG.shin / 2, 0]} material={m.suit} castShadow />
            <mesh geometry={box(0.1, 0.085, 0.19)} position={[0, -RIG.shin - 0.035, -0.028]} material={m.boots} castShadow />
          </group>
        </group>
      </group>
    </group>
  );
});