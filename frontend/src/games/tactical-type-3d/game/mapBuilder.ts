import type {
  BarrelDef,
  LevelDef,
  MapCollider,
  MapLayout,
  MapProp,
  PropKind,
} from "./types";
import { RNG } from "./rng";

/*
 * Deterministic battlefield construction.
 *
 * Every prop is authored as data, and every prop that can stop a bullet also
 * contributes a box to `colliders`, which the engine tests against for player
 * movement and projectiles. The road corridor (|x| < 7) stays clear so the
 * auto-runner always has a clean line, while the sides carry the density and
 * the landmarks.
 */

const ROAD_HALF = 6;
const CLEAR_HALF = 7.1;

interface Builder {
  rng: RNG;
  props: MapProp[];
  colliders: MapCollider[];
  barrels: BarrelDef[];
  nextId: number;
  barrelId: number;
}

function addProp(
  b: Builder,
  kind: PropKind,
  x: number,
  z: number,
  rotY = 0,
  scale = 1,
  variant = 0,
  color?: string,
  dims?: { w?: number; h?: number; d?: number },
): MapProp {
  const prop: MapProp = {
    id: b.nextId++,
    kind,
    x,
    y: 0,
    z,
    rotY,
    scale,
    variant,
    color,
    w: dims?.w,
    h: dims?.h,
    d: dims?.d,
  };
  b.props.push(prop);
  return prop;
}

function box(
  b: Builder,
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
  rotY = 0,
): void {
  b.colliders.push({ x, y, z, hx, hy, hz, rotY });
}

function addBarrel(b: Builder, x: number, z: number, fuel = false): void {
  if (Math.abs(x) < CLEAR_HALF) x = Math.sign(x || 1) * CLEAR_HALF;
  b.barrels.push({
    id: b.barrelId++,
    x,
    y: 0,
    z,
    kind: fuel ? "fuel" : "red",
  });
  box(b, x, 0.55, z, 0.42, 0.55, 0.42);
}

function addCrateCluster(b: Builder, x: number, z: number): void {
  if (!b.rng.chance(0.45)) return;

  const count = b.rng.int(1, 2);
  for (let i = 0; i < count; i += 1) {
    const px = x + b.rng.range(-1.1, 1.1);
    const pz = z + b.rng.range(-1.2, 1.2);
    const s = b.rng.range(0.75, 1.15);
    addProp(b, "crate", px, pz, b.rng.range(-0.4, 0.4), s, b.rng.int(0, 2));
    box(b, px, 0.5 * s, pz, 0.52 * s, 0.5 * s, 0.52 * s);
  }
}

function addSandbagWall(
  b: Builder,
  x: number,
  z: number,
  rotY: number,
  length = 3,
): void {
  addProp(b, "sandwall", x, z, rotY, 1, b.rng.int(0, 2));
  box(b, x, 0.45, z, length * 0.55, 0.5, 0.65, rotY);
}

function addBarrier(b: Builder, x: number, z: number, rotY: number): void {
  addProp(b, "barrier", x, z, rotY, 1, b.rng.int(0, 2));
  box(b, x, 0.45, z, 1.3, 0.5, 0.28, rotY);
}

function addTree(b: Builder, x: number, z: number, pine = false): void {
  const s = b.rng.range(0.8, 1.25);
  addProp(b, pine ? "pine" : "tree", x, z, b.rng.range(0, Math.PI * 2), s, b.rng.int(0, 3));
  box(b, x, 2.2 * s, z, 0.32 * s, 2.2 * s, 0.32 * s);
}

function addRock(b: Builder, x: number, z: number): void {
  const s = b.rng.range(0.6, 1.6);
  addProp(b, "rock", x, z, b.rng.range(0, Math.PI * 2), s, b.rng.int(0, 3));
  box(b, x, 0.5 * s, z, 1.1 * s, 0.65 * s, 1.0 * s);
}

function addStreetlight(b: Builder, x: number, z: number, rotY: number): void {
  addProp(b, "streetlight", x, z, rotY, 1, 0);
  box(b, x, 3, z, 0.16, 3, 0.16);
}

function addVehicle(
  b: Builder,
  kind: "truck" | "jeep" | "apc" | "wreck",
  x: number,
  z: number,
  rotY: number,
  variant = 0,
): void {
  addProp(b, kind, x, z, rotY, 1, variant);
  const size =
    kind === "apc"
      ? { hx: 1.4, hy: 1.15, hz: 3.1 }
      : kind === "truck"
        ? { hx: 1.25, hy: 1.25, hz: 3.2 }
        : kind === "jeep"
          ? { hx: 1.05, hy: 0.8, hz: 2.0 }
          : { hx: 1.2, hy: 0.9, hz: 2.7 };
  box(b, x, size.hy + 0.25, z, size.hx, size.hy, size.hz, rotY);
}

function addBuilding(
  b: Builder,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rotY = 0,
): MapProp {
  const variants = ["#4D4A45", "#565149", "#433F3B", "#595959", "#3F4346"];
  const color = b.rng.pick(variants);
  const p = addProp(b, "building", x, z, rotY, 1, b.rng.int(0, 5), color, {
    w,
    h,
    d,
  });
  box(b, x, h / 2, z, w / 2, h / 2, d / 2, rotY);
  return p;
}

/* ── Styles ─────────────────────────────────────────────────────────────── */

function trainingMap(b: Builder, length: number): void {
  // Landmark watchtowers.
  for (const [x, z] of [
    [-17, -58],
    [18, -136],
    [-21, -218],
  ] as const) {
    addProp(b, "watchtower", x, z, x < 0 ? 0.4 : -0.4, 1, 0);
    for (const dx of [-1.5, 1.5]) {
      for (const dz of [-1.5, 1.5]) {
        box(b, x + dx, 3, z + dz, 0.22, 3, 0.22);
      }
    }
  }

  // Barracks and a briefing tent.
  addBuilding(b, -22, -34, 12, 4.2, 8, 0.12);
  addBuilding(b, 24, -172, 14, 4.8, 9, -0.16);
  addProp(b, "tent", 15, -22, 0.2, 1, 0);
  addProp(b, "tent", -14, -102, -0.15, 0.9, 1);

  // Firing lanes with target boards.
  for (let z = -38; z > -220; z -= 28) {
    for (const x of [-9.2, 9.2]) {
      addProp(b, "targetboard", x, z, x < 0 ? 0.45 : -0.45, 1, 0);
      box(b, x, 0.95, z, 0.7, 1.0, 0.16, x < 0 ? 0.45 : -0.45);
    }
  }

  for (let z = 0; z > -length; z -= 19) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const x = side * b.rng.range(8.2, 24);
    const roll = b.rng.next();
    if (roll < 0.24) addCrateCluster(b, x, z);
    else if (roll < 0.46) addBarrier(b, side * b.rng.range(7.4, 9.5), z + 4, b.rng.range(-0.6, 0.6));
    else if (roll < 0.64) addSandbagWall(b, side * b.rng.range(8, 12), z, side > 0 ? 0.1 : -0.1, b.rng.int(2, 4));
    else if (roll < 0.78) addTree(b, side * b.rng.range(13, 30), z);
    else if (roll < 0.9) addRock(b, side * b.rng.range(9, 26), z);
    else addVehicle(b, b.rng.chance(0.5) ? "jeep" : "truck", side * b.rng.range(11, 16), z, side > 0 ? -0.6 : 0.6);

    if (b.rng.chance(0.5)) addTree(b, -b.rng.range(14, 32), z - 6, b.rng.chance(0.3));
    if (b.rng.chance(0.32)) addBarrel(b, side * b.rng.range(8.2, 13), z - 3, false);
  }

  for (let z = -30; z > -length; z -= 62) {
    addStreetlight(b, -7.8, z, 0.3);
    addStreetlight(b, 7.8, z - 28, -0.3);
  }
}

function cityMap(b: Builder, length: number): void {
  for (let z = 12; z > -length; z -= 24) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const w = b.rng.range(12, 18);
    const d = b.rng.range(13, 24);
    const h = b.rng.range(9, 28);
    const x = side * (CLEAR_HALF + w / 2 + b.rng.range(0.3, 2.2));
    addBuilding(b, x, z, w, h, d, side > 0 ? 0 : Math.PI);

    // Opposite frontage, intentionally gapped into alleys.
    if (b.rng.chance(0.78)) {
      const w2 = b.rng.range(10, 16);
      const d2 = b.rng.range(12, 20);
      const h2 = b.rng.range(6, 22);
      const x2 = -side * (CLEAR_HALF + w2 / 2 + b.rng.range(0.2, 4));
      addBuilding(b, x2, z - b.rng.range(4, 10), w2, h2, d2, -side > 0 ? 0 : Math.PI);
    }
  }

  // A collapsed overpass gives the avenue a strong silhouette.
  addProp(b, "gate", 0, -148, 0, 1.2, 0, "#3B3D3F", { w: 11, h: 6.5, d: 2.2 });
  box(b, -8.4, 3.2, -148, 0.9, 3.2, 1.2);
  box(b, 8.4, 3.2, -148, 0.9, 3.2, 1.2);

  for (let z = 4; z > -length; z -= 15) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const roll = b.rng.next();
    const x = side * b.rng.range(7.4, 12);
    if (roll < 0.22) addVehicle(b, "wreck", x, z, b.rng.range(-0.5, 0.5), b.rng.int(0, 2));
    else if (roll < 0.4) addProp(b, "rubble", x, z, b.rng.range(0, 6), b.rng.range(0.7, 1.4), b.rng.int(0, 3));
    else if (roll < 0.56) addBarrier(b, side * 7.3, z, b.rng.range(-0.4, 0.4));
    else if (roll < 0.7) addCrateCluster(b, side * b.rng.range(8, 12), z);
    else if (roll < 0.82) addSandbagWall(b, side * b.rng.range(8, 10), z, side > 0 ? 0.15 : -0.15, 2);
    else if (roll < 0.9) addBarrel(b, side * 7.6, z - 2);
    else addProp(b, "pipe", side * b.rng.range(9, 16), z, b.rng.range(-1, 1), b.rng.range(0.7, 1.3), 0);

    if (b.rng.chance(0.4)) addStreetlight(b, side * 7.2, z - 6, side > 0 ? 0.2 : -0.2);
  }
}

function baseMap(b: Builder, length: number): void {
  // Hangars and a command tower.
  addBuilding(b, -25, -80, 22, 9, 18, 0.02);
  addBuilding(b, 27, -190, 24, 10, 20, -0.04);
  addProp(b, "hangar", -30, -330, 0, 1, 0, "#3A4143", { w: 26, h: 9, d: 20 });
  box(b, -30, 4.5, -330, 13, 4.5, 10);
  addProp(b, "watchtower", -15, -40, 0.2, 1.1, 1);
  addProp(b, "watchtower", 15, -120, -0.2, 1.1, 1);
  addProp(b, "watchtower", -16, -250, 0.2, 1.1, 1);
  for (const [x, z] of [
    [-15, -40],
    [15, -120],
    [-16, -250],
  ] as const) {
    for (const dx of [-1.5, 1.5]) {
      for (const dz of [-1.5, 1.5]) {
        box(b, x + dx, 3.2, z + dz, 0.24, 3.2, 0.24);
      }
    }
  }

  // Fuelling farm.
  for (let i = 0; i < 3; i += 1) {
    const x = -30 - i * 7;
    const z = -150 - i * 6;
    addProp(b, "fuelTank", x, z, 0, 1, i);
    box(b, x, 2.6, z, 2.8, 2.6, 2.8);
  }

  for (let z = 0; z > -length; z -= 20) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const roll = b.rng.next();
    const x = side * b.rng.range(8, 12);
    if (roll < 0.25) {
      addProp(b, "container", x, z, side > 0 ? 0.05 : -0.05, 1, b.rng.int(0, 2));
      box(b, x, 1.3, z, 3.1, 1.3, 1.25);
    } else if (roll < 0.4) addCrateCluster(b, x, z);
    else if (roll < 0.55) addSandbagWall(b, side * b.rng.range(8, 10), z, side > 0 ? 0.1 : -0.1, b.rng.int(2, 4));
    else if (roll < 0.68) addVehicle(b, b.rng.pick(["truck", "jeep", "apc"] as const), side * b.rng.range(10, 15), z, side > 0 ? -0.5 : 0.5);
    else if (roll < 0.78) addBarrier(b, side * 7.4, z, 0);
    else if (roll < 0.9) addProp(b, "fence", side * b.rng.range(8.5, 9.5), z, 0, 1, 0);
    else addBarrel(b, side * 7.8, z - 3, b.rng.chance(0.3));

    if (b.rng.chance(0.55)) addStreetlight(b, side * 7.4, z - 7, side > 0 ? 0.4 : -0.4);
    if (b.rng.chance(0.2)) addProp(b, "antenna", side * b.rng.range(15, 24), z, 0, 1, 0);
  }

  // Perimeter barbed wire.
  for (let z = -10; z > -length; z -= 12) {
    if (b.rng.chance(0.6)) addProp(b, "barbedwire", -8.2, z, 0, 1, 0);
    if (b.rng.chance(0.6)) addProp(b, "barbedwire", 8.2, z, 0, 1, 1);
  }
}

function desertMap(b: Builder, length: number): void {
  // Dunes outside the corridor.
  for (let i = 0; i < 26; i += 1) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const x = side * b.rng.range(28, 95);
    const z = -b.rng.range(0, length);
    addProp(b, "dune", x, z, b.rng.range(0, 6.28), b.rng.range(0.8, 2.0), b.rng.int(0, 3));
  }

  // A wrecked compound and crashed helicopter anchor the mid-mission.
  for (const [x, z, rot] of [
    [-11, -118, 0.1],
    [11, -118, -0.1],
    [-11, -158, 0.1],
    [11, -158, -0.1],
  ] as const) {
    addProp(b, "ruin", x, z, rot, 1, 0, "#707070", { w: 8, h: 3.2, d: 1.0 });
    box(b, x, 1.6, z, 4, 1.6, 0.5, rot);
  }
  addProp(b, "crashedHeli", 17, -86, 0.7, 1, 0);
  box(b, 17, 1.2, -86, 2.6, 1.2, 4.0, 0.7);
  addProp(b, "flak", -18, -196, -0.3, 1, 0);
  box(b, -18, 0.9, -196, 2.2, 0.9, 2.2);

  for (let z = 0; z > -length; z -= 17) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const roll = b.rng.next();
    const x = side * b.rng.range(7.6, 15);
    if (roll < 0.18) addRock(b, x, z);
    else if (roll < 0.34) addSandbagWall(b, side * b.rng.range(8, 11), z, side > 0 ? 0.2 : -0.2, b.rng.int(2, 4));
    else if (roll < 0.48) addProp(b, "log", x, z, b.rng.range(0, 3), b.rng.range(0.8, 1.4), 0);
    else if (roll < 0.62) {
      const height = b.rng.range(2.4, 4.2);
      addProp(b, "ruin", x, z, side > 0 ? -0.2 : 0.2, 1, b.rng.int(0, 2), "#777777", {
        w: b.rng.range(3, 7),
        h: height,
        d: 0.8,
      });
      box(b, x, height / 2, z, 2.5, height / 2, 0.4, side > 0 ? -0.2 : 0.2);
    } else if (roll < 0.74) addVehicle(b, "wreck", x, z, b.rng.range(-0.8, 0.8), b.rng.int(0, 2));
    else if (roll < 0.84) addBarrel(b, side * 7.8, z, b.rng.chance(0.25));
    else if (roll < 0.92) addCrateCluster(b, x, z);
    else addProp(b, "flag", side * 9.5, z, 0, 1, 0);

    if (b.rng.chance(0.3)) addTree(b, side * b.rng.range(12, 26), z, false);
  }
}

function fortressMap(b: Builder, length: number): void {
  // Side walls with regular breach points.
  for (let z = 8; z > -length; z -= 12) {
    for (const side of [-1, 1] as const) {
      if (b.rng.chance(0.72)) {
        const h = b.rng.range(3.2, 5.6);
        addProp(b, "ruin", side * 12.2, z, 0, 1, b.rng.int(0, 2), "#3B3B3B", {
          w: 11,
          h,
          d: 1.4,
        });
        box(b, side * 12.2, h / 2, z, 5.5, h / 2, 0.7);
      }
    }
  }

  addProp(b, "gate", 0, -176, 0, 1.1, 1, "#343434", { w: 14, h: 9, d: 2 });
  box(b, -8.6, 4.5, -176, 1.2, 4.5, 1.2);
  box(b, 8.6, 4.5, -176, 1.2, 4.5, 1.2);

  for (const [x, z] of [
    [-17, -48],
    [18, -92],
    [-18, -142],
    [19, -214],
  ] as const) {
    addProp(b, "watchtower", x, z, x < 0 ? 0.3 : -0.3, 1.2, 2);
    for (const dx of [-1.7, 1.7]) {
      for (const dz of [-1.7, 1.7]) {
        box(b, x + dx, 3.4, z + dz, 0.26, 3.4, 0.26);
      }
    }
  }

  // Boss arena fuel line.
  for (let i = 0; i < 9; i += 1) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    addBarrel(b, side * b.rng.range(7.2, 10.5), -150 - i * 6, i % 2 === 0);
  }

  for (let z = 0; z > -length; z -= 16) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    const roll = b.rng.next();
    const x = side * b.rng.range(8, 12);
    if (roll < 0.2) addVehicle(b, b.rng.chance(0.5) ? "apc" : "wreck", x, z, side > 0 ? -0.4 : 0.4, b.rng.int(0, 2));
    else if (roll < 0.36) addCrateCluster(b, x, z);
    else if (roll < 0.5) addProp(b, "rubble", x, z, b.rng.range(0, 6), b.rng.range(0.8, 1.6), b.rng.int(0, 3));
    else if (roll < 0.64) addSandbagWall(b, side * b.rng.range(8, 10.5), z, side > 0 ? 0.2 : -0.2, b.rng.int(2, 4));
    else if (roll < 0.76) addBarrier(b, side * 7.4, z, 0);
    else if (roll < 0.86) addProp(b, "barbedwire", side * 8, z, 0, 1, b.rng.int(0, 1));
    else addProp(b, "pipe", x, z, b.rng.range(-1, 1), b.rng.range(0.7, 1.2), 0);

    if (b.rng.chance(0.4)) addStreetlight(b, side * 7.5, z - 5, side > 0 ? 0.4 : -0.4);
    if (b.rng.chance(0.25)) addBarrel(b, side * b.rng.range(8, 11), z - 2, b.rng.chance(0.5));
  }
}

export function buildMap(level: LevelDef): MapLayout {
  const length = 460;
  const b: Builder = {
    rng: new RNG(1337 + level.id * 7919),
    props: [],
    colliders: [],
    barrels: [],
    nextId: 1,
    barrelId: 1,
  };

  switch (level.theme.structures) {
    case "city":
      cityMap(b, length);
      break;
    case "base":
      baseMap(b, length);
      break;
    case "desert":
      desertMap(b, length);
      break;
    case "fortress":
      fortressMap(b, length);
      break;
    default:
      trainingMap(b, length);
  }

  // Roadside clutter common to every map: loose barriers that frame the lane.
  for (let z = -24; z > -length; z -= 47) {
    const side = b.rng.chance(0.5) ? -1 : 1;
    addBarrier(b, side * 7.2, z, side > 0 ? 0.15 : -0.15);
  }

  // Keep the corridor genuinely empty of props, even if a rule above drifted.
  const props = b.props.filter(
    (p) =>
      Math.abs(p.x) > ROAD_HALF - 0.2 ||
      p.kind === "rubble" ||
      p.kind === "gate",
  );
  const colliders = b.colliders.filter((c) => Math.abs(c.x) - c.hx > ROAD_HALF - 1.2);
  const barrels = b.barrels.filter((barrel) => Math.abs(barrel.x) > ROAD_HALF);

  return {
    levelId: level.id,
    props,
    colliders,
    barrels,
    roadWidth: ROAD_HALF * 2,
    length,
  };
}
