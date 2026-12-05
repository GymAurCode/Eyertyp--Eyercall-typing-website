import * as THREE from 'three';
import {
  KEYBOARD_COLUMNS,
  KEYBOARD_KEYS,
  KEYBOARD_ROWS,
  type KeyCategory,
  type KeyDefinition,
} from './keyboardLayout';
import { createKeycapTexture, type StudioPalette } from './materials';

export const KEY_UNIT = 0.0235;
export const KEY_GAP = 0.0022;
export const KEY_PITCH = KEY_UNIT;
export const KEY_TRAVEL = 0.0052;

interface KeyRuntimeState {
  def: KeyDefinition;
  capGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  stemMat: THREE.MeshStandardMaterial;
  topMat: THREE.MeshStandardMaterial;
  baseY: number;
  offsetY: number;
  velocityY: number;
  targetDown: number;
  glow: number;
  holdTimer: number;
  strikeAnchor: THREE.Object3D;
}

export interface KeyboardRig {
  group: THREE.Group;
  keyMeshes: THREE.Mesh[];
  triggerKey: (keyId: string, holdSec?: number) => void;
  setKeyHeld: (keyId: string, held: boolean) => void;
  getKeyWorldPosition: (keyId: string, out: THREE.Vector3) => boolean;
  update: (dt: number) => void;
  dispose: () => void;
}

function getCategoryColor(category: KeyCategory): number {
  if (category === 'accent') return 0x14b8a6;
  if (category === 'mod') return 0x1e222a;
  return 0xdcd7cc;
}

function createBeveledRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const radius = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + radius, -hh);
  s.lineTo(hw - radius, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + radius);
  s.lineTo(hw, hh - radius);
  s.quadraticCurveTo(hw, hh, hw - radius, hh);
  s.lineTo(-hw + radius, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - radius);
  s.lineTo(-hw, -hh + radius);
  s.quadraticCurveTo(-hw, -hh, -hw + radius, -hh);
  return s;
}

function createKeycapSkirtGeometry(width: number, depth: number, height: number): THREE.BufferGeometry {
  // Tapered 8-vertex frustum with rounded top feel via normal smoothing on skirt
  const bw = width * 0.5;
  const bd = depth * 0.5;
  const tw = bw * 0.82;
  const td = bd * 0.78;
  const y0 = 0;
  const y1 = height;

  const positions = new Float32Array([
    // Front (+Z)
    -bw, y0, bd,   bw, y0, bd,   tw, y1, td,
    -bw, y0, bd,   tw, y1, td,  -tw, y1, td,
    // Back (-Z)
     bw, y0, -bd, -bw, y0, -bd, -tw, y1, -td,
     bw, y0, -bd, -tw, y1, -td,  tw, y1, -td,
    // Left (-X)
    -bw, y0, -bd, -bw, y0, bd,  -tw, y1, td,
    -bw, y0, -bd, -tw, y1, td,  -tw, y1, -td,
    // Right (+X)
     bw, y0, bd,   bw, y0, -bd,  tw, y1, -td,
     bw, y0, bd,   tw, y1, -td,  tw, y1, td,
  ]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

export function buildMechanicalKeyboard(
  palette: StudioPalette,
  maxAnisotropy: number,
): KeyboardRig {
  const root = new THREE.Group();
  root.name = 'MechanicalKeyboard';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];

  // Keyboard chassis dimensions
  const plateW = KEYBOARD_COLUMNS * KEY_UNIT;
  const plateD = KEYBOARD_ROWS * KEY_UNIT;
  const caseW = plateW + 0.026;
  const caseD = plateD + 0.028;
  const caseH = 0.022;

  // Tilted typing assembly group (6.5 degrees ergonomic typing angle)
  const tiltGroup = new THREE.Group();
  tiltGroup.position.set(0, 0.014, 0);
  tiltGroup.rotation.x = THREE.MathUtils.degToRad(6.5);
  root.add(tiltGroup);

  // 1. Bottom machined aluminum chassis
  const caseShape = createBeveledRectShape(caseW, caseD, 0.008);
  const caseGeom = new THREE.ExtrudeGeometry(caseShape, {
    depth: caseH,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 3,
  });
  caseGeom.rotateX(Math.PI / 2);
  geometriesToDispose.push(caseGeom);

  const caseMesh = new THREE.Mesh(caseGeom, palette.brushedAluminum);
  caseMesh.position.set(0, 0.008, 0);
  caseMesh.castShadow = true;
  caseMesh.receiveShadow = true;
  tiltGroup.add(caseMesh);

  // 2. Top anodized bezel frame (4 perimeter rails forming recessed key well)
  const bezelH = 0.009;
  const railSideW = 0.012;
  const railFrontD = 0.013;

  const leftRailG = new THREE.BoxGeometry(railSideW, bezelH, caseD);
  const rightRailG = leftRailG;
  const frontRailG = new THREE.BoxGeometry(caseW - railSideW * 2, bezelH, railFrontD);
  const backRailG = frontRailG;
  geometriesToDispose.push(leftRailG, frontRailG);

  const leftRail = new THREE.Mesh(leftRailG, palette.brushedAluminum);
  leftRail.position.set(-caseW * 0.5 + railSideW * 0.5, 0.011, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;

  const rightRail = new THREE.Mesh(rightRailG, palette.brushedAluminum);
  rightRail.position.set(caseW * 0.5 - railSideW * 0.5, 0.011, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;

  const frontRail = new THREE.Mesh(frontRailG, palette.brushedAluminum);
  frontRail.position.set(0, 0.011, caseD * 0.5 - railFrontD * 0.5);
  frontRail.castShadow = true;
  frontRail.receiveShadow = true;

  const backRail = new THREE.Mesh(backRailG, palette.brushedAluminum);
  backRail.position.set(0, 0.011, -caseD * 0.5 + railFrontD * 0.5);
  backRail.castShadow = true;
  backRail.receiveShadow = true;

  tiltGroup.add(leftRail, rightRail, frontRail, backRail);

  // 3. Accent-metal rear weight / badge & USB-C port housing
  const accentBadgeG = new THREE.BoxGeometry(0.068, 0.006, 0.004);
  geometriesToDispose.push(accentBadgeG);
  const accentBadge = new THREE.Mesh(accentBadgeG, palette.accentMetal);
  accentBadge.position.set(0, 0.008, -caseD * 0.5 - 0.0015);
  tiltGroup.add(accentBadge);

  // 4. Switch plate + subtle warm ambient underglow strip inside bezel
  const plateGeom = new THREE.BoxGeometry(plateW + 0.004, 0.0025, plateD + 0.004);
  geometriesToDispose.push(plateGeom);
  const plateMesh = new THREE.Mesh(plateGeom, palette.switchPlate);
  plateMesh.position.set(0, 0.0085, 0);
  plateMesh.receiveShadow = true;
  tiltGroup.add(plateMesh);

  // Subtle accent-metal strip along top inner edge
  const accentStripG = new THREE.BoxGeometry(plateW, 0.0018, 0.0022);
  geometriesToDispose.push(accentStripG);
  const accentStrip = new THREE.Mesh(accentStripG, palette.accentMetal);
  accentStrip.position.set(0, 0.0156, -plateD * 0.5 - 0.001);
  tiltGroup.add(accentStrip);

  // 5. Coiled Aviator USB-C Cable exiting back left of keyboard
  const cablePoints: THREE.Vector3[] = [];
  const startX = -caseW * 0.34;
  const startZ = -caseD * 0.5 - 0.004;
  cablePoints.push(new THREE.Vector3(startX, 0.01, startZ));
  cablePoints.push(new THREE.Vector3(startX, 0.007, startZ - 0.032));
  // Helical coils running rightward along the desk behind the keyboard
  const coilTurns = 14;
  const coilSamples = 84;
  const coilLen = 0.14;
  const coilRadius = 0.0085;
  for (let i = 0; i <= coilSamples; i++) {
    const t = i / coilSamples;
    const angle = t * coilTurns * Math.PI * 2;
    cablePoints.push(
      new THREE.Vector3(
        startX + t * coilLen,
        0.009 + Math.sin(angle) * coilRadius * 0.55,
        startZ - 0.044 + Math.cos(angle) * coilRadius,
      ),
    );
  }
  cablePoints.push(new THREE.Vector3(startX + coilLen + 0.035, 0.006, startZ - 0.055));
  cablePoints.push(new THREE.Vector3(startX + coilLen + 0.075, 0.004, startZ - 0.14));

  const cableCurve = new THREE.CatmullRomCurve3(cablePoints);
  const cableGeom = new THREE.TubeGeometry(cableCurve, 140, 0.0024, 8, false);
  geometriesToDispose.push(cableGeom);
  const cableMesh = new THREE.Mesh(cableGeom, palette.coiledCable);
  cableMesh.castShadow = true;
  root.add(cableMesh);

  // Aviator metallic connector cylinder
  const aviatorG = new THREE.CylinderGeometry(0.0052, 0.0052, 0.034, 16);
  aviatorG.rotateZ(Math.PI / 2);
  geometriesToDispose.push(aviatorG);
  const aviatorMesh = new THREE.Mesh(aviatorG, palette.brushedAluminum);
  aviatorMesh.position.set(startX + coilLen + 0.025, 0.007, startZ - 0.05);
  aviatorMesh.castShadow = true;
  root.add(aviatorMesh);

  // 6. Shared skirt materials by category
  const skirtMatByCategory: Record<KeyCategory, THREE.MeshStandardMaterial> = {
    alpha: new THREE.MeshStandardMaterial({
      color: getCategoryColor('alpha'),
      roughness: 0.44,
      metalness: 0.04,
    }),
    mod: new THREE.MeshStandardMaterial({
      color: getCategoryColor('mod'),
      roughness: 0.48,
      metalness: 0.06,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: getCategoryColor('accent'),
      roughness: 0.4,
      metalness: 0.05,
    }),
  };
  materialsToDispose.push(
    skirtMatByCategory.alpha,
    skirtMatByCategory.mod,
    skirtMatByCategory.accent,
  );

  // Cache keycap skirt & top geometries by width
  const skirtGeomCache = new Map<number, THREE.BufferGeometry>();
  const topGeomCache = new Map<number, THREE.PlaneGeometry>();
  const stemGeom = new THREE.BoxGeometry(0.009, 0.007, 0.009);
  geometriesToDispose.push(stemGeom);

  const keyStates = new Map<string, KeyRuntimeState>();
  const keyMeshes: THREE.Mesh[] = [];

  const rowHeightProfiles = [0.0115, 0.0102, 0.0094, 0.0098, 0.0104];

  for (const def of KEYBOARD_KEYS) {
    const w = def.width * KEY_UNIT - KEY_GAP;
    const d = KEY_UNIT - KEY_GAP;
    const capH = rowHeightProfiles[def.row] ?? 0.01;

    const geomKey = Math.round(def.width * 100) * 100 + def.row;
    let skirtGeom = skirtGeomCache.get(geomKey);
    if (!skirtGeom) {
      skirtGeom = createKeycapSkirtGeometry(w, d, capH);
      skirtGeomCache.set(geomKey, skirtGeom);
      geometriesToDispose.push(skirtGeom);
    }

    let topGeom = topGeomCache.get(geomKey);
    if (!topGeom) {
      topGeom = new THREE.PlaneGeometry(w * 0.82, d * 0.78);
      topGeom.rotateX(-Math.PI / 2);
      topGeomCache.set(geomKey, topGeom);
      geometriesToDispose.push(topGeom);
    }

    const x = def.xOffset * KEY_UNIT;
    const z = (def.row - (KEYBOARD_ROWS - 1) * 0.5) * KEY_UNIT;
    const baseY = 0.01;

    // Switch housing / glowing stem underneath keycap
    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x2f3542,
      emissive: new THREE.Color(0x2dd4bf),
      emissiveIntensity: 0.08,
      roughness: 0.4,
      metalness: 0.1,
    });
    materialsToDispose.push(stemMat);

    const stemMesh = new THREE.Mesh(stemGeom, stemMat);
    stemMesh.position.set(x, baseY + 0.0025, z);
    tiltGroup.add(stemMesh);

    const capGroup = new THREE.Group();
    capGroup.position.set(x, baseY, z);
    tiltGroup.add(capGroup);

    const skirtMesh = new THREE.Mesh(skirtGeom, skirtMatByCategory[def.category]);
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    skirtMesh.userData.keyId = def.id;
    capGroup.add(skirtMesh);
    keyMeshes.push(skirtMesh);

    const tex = createKeycapTexture(def.label, def.subLabel, def.category, def.width, maxAnisotropy);
    texturesToDispose.push(tex);

    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.03,
      emissive: new THREE.Color(0x5eead4),
      emissiveMap: tex,
      emissiveIntensity: 0.02,
    });
    materialsToDispose.push(topMat);

    const topMesh = new THREE.Mesh(topGeom, topMat);
    topMesh.position.set(0, capH + 0.00015, 0);
    topMesh.receiveShadow = true;
    topMesh.userData.keyId = def.id;
    capGroup.add(topMesh);
    keyMeshes.push(topMesh);

    const strikeAnchor = new THREE.Object3D();
    strikeAnchor.position.set(0, capH + 0.001, 0);
    capGroup.add(strikeAnchor);

    keyStates.set(def.id, {
      def,
      capGroup,
      hitMesh: skirtMesh,
      stemMat,
      topMat,
      baseY,
      offsetY: 0,
      velocityY: 0,
      targetDown: 0,
      glow: 0,
      holdTimer: 0,
      strikeAnchor,
    });
  }

  return {
    group: root,
    keyMeshes,
    triggerKey(keyId: string, holdSec = 0.095) {
      const state = keyStates.get(keyId);
      if (!state) return;
      state.holdTimer = Math.max(state.holdTimer, holdSec);
      state.targetDown = 1;
      state.velocityY = Math.min(state.velocityY, -0.14);
      state.glow = 1.0;
    },
    setKeyHeld(keyId: string, held: boolean) {
      const state = keyStates.get(keyId);
      if (!state) return;
      if (held) {
        state.holdTimer = 999;
        state.targetDown = 1;
        state.glow = 1.0;
      } else {
        state.holdTimer = 0;
        state.targetDown = 0;
      }
    },
    getKeyWorldPosition(keyId: string, out: THREE.Vector3): boolean {
      const state = keyStates.get(keyId);
      if (!state) return false;
      state.strikeAnchor.getWorldPosition(out);
      return true;
    },
    update(dt: number) {
      const clampedDt = Math.min(dt, 0.05);
      const stiffness = 620;
      const damping = 36;

      keyStates.forEach((state) => {
        if (state.holdTimer > 0 && state.holdTimer < 900) {
          state.holdTimer -= clampedDt;
          if (state.holdTimer <= 0) {
            state.holdTimer = 0;
            state.targetDown = 0;
          }
        }

        const targetOffset = -state.targetDown * KEY_TRAVEL;
        const force = -stiffness * (state.offsetY - targetOffset) - damping * state.velocityY;
        state.velocityY += force * clampedDt;
        state.offsetY += state.velocityY * clampedDt;

        if (Math.abs(state.offsetY - targetOffset) < 0.00004 && Math.abs(state.velocityY) < 0.0005) {
          state.offsetY = targetOffset;
          state.velocityY = 0;
        }

        state.capGroup.position.y = state.baseY + state.offsetY;

        // Smooth glow decay
        const targetGlow = state.targetDown > 0 ? 1.0 : 0.0;
        state.glow = THREE.MathUtils.damp(state.glow, targetGlow, 14, clampedDt);

        state.stemMat.emissiveIntensity = 0.08 + state.glow * 2.4;
        state.topMat.emissiveIntensity = 0.02 + state.glow * 0.42;
      });
    },
    dispose() {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
    },
  };
}
