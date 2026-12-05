import * as THREE from 'three';
import { CHAIR_POS_Z, CHAIR_SEAT_TOP_Y } from './deskAndChairBuilder';
import type { FingerName, HandSide } from './keyboardLayout';
import type { StudioPalette } from './materials';

const UPPER_ARM_LEN = 0.275;
const FOREARM_LEN = 0.255;

// Pre-allocated math scratch objects for zero-GC 60fps animation loop
const _toTarget = new THREE.Vector3();
const _boneDir = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _bendDir = new THREE.Vector3();
const _hingeAxis = new THREE.Vector3();
const _upY = new THREE.Vector3();
const _fwdZ = new THREE.Vector3();
const _elbowWorld = new THREE.Vector3();
const _wristTarget = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _keyWorld = new THREE.Vector3();

interface HandState {
  homePos: THREE.Vector3;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  progress: number;
  duration: number;
  striking: boolean;
  strikeDip: number;
  activeFinger: FingerName;
  fingerDip: Record<FingerName, number>;
}

interface ArmRig {
  shoulderAnchor: THREE.Object3D;
  upperArmGroup: THREE.Group;
  forearmGroup: THREE.Group;
  handGroup: THREE.Group;
  fingers: Record<FingerName, THREE.Group>;
}

export interface CharacterRig {
  group: THREE.Group;
  strikeKey: (
    hand: HandSide,
    finger: FingerName,
    keyWorldPos: THREE.Vector3,
    travelDuration?: number,
  ) => void;
  returnToHome: () => void;
  setCelebrateGlance: (active: boolean) => void;
  update: (
    dt: number,
    elapsed: number,
    chairUpperGroup: THREE.Group,
    getHomeKeyPos: (side: HandSide, out: THREE.Vector3) => void,
  ) => void;
  dispose: () => void;
}

function solveTwoBoneArmIK(
  shoulderWorld: THREE.Vector3,
  wristWorld: THREE.Vector3,
  side: HandSide,
  arm: ArmRig,
): void {
  _toTarget.subVectors(wristWorld, shoulderWorld);
  const rawDist = _toTarget.length();
  const minDist = 0.09;
  const maxDist = UPPER_ARM_LEN + FOREARM_LEN - 0.008;
  const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist > 1e-5) {
    _boneDir.copy(_toTarget).divideScalar(rawDist);
  } else {
    _boneDir.set(0, -1, 0);
  }

  // Law of cosines for shoulder angle
  const cosAlpha = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + dist * dist - FOREARM_LEN * FOREARM_LEN) /
      (2 * UPPER_ARM_LEN * dist),
    -0.999,
    0.999,
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Pole direction: elbows point outward and downward/backward
  const sideSign = side === 'left' ? -1 : 1;
  _poleDir.set(sideSign * 0.58, -0.68, 0.45).normalize();

  // Project pole onto plane perpendicular to boneDir
  const proj = _poleDir.dot(_boneDir);
  _bendDir.copy(_poleDir).addScaledVector(_boneDir, -proj);
  if (_bendDir.lengthSq() < 1e-5) {
    _bendDir.set(sideSign, -0.5, 0.2);
  }
  _bendDir.normalize();

  // Elbow world position
  _elbowWorld
    .copy(shoulderWorld)
    .addScaledVector(_boneDir, cosAlpha * UPPER_ARM_LEN)
    .addScaledVector(_bendDir, sinAlpha * UPPER_ARM_LEN);

  // Hinge axis perpendicular to arm plane
  _hingeAxis.crossVectors(_boneDir, _bendDir).normalize();
  if (side === 'left') {
    _hingeAxis.negate();
  }

  // Orient Upper Arm (bone points along local -Y)
  _upY.subVectors(shoulderWorld, _elbowWorld).normalize();
  _fwdZ.crossVectors(_hingeAxis, _upY).normalize();
  _mat4.makeBasis(_hingeAxis, _upY, _fwdZ);
  arm.upperArmGroup.position.copy(shoulderWorld);
  arm.upperArmGroup.quaternion.setFromRotationMatrix(_mat4);

  // Orient Forearm (bone points along local -Y from elbow to wrist)
  _upY.subVectors(_elbowWorld, wristWorld).normalize();
  _fwdZ.crossVectors(_hingeAxis, _upY).normalize();
  _mat4.makeBasis(_hingeAxis, _upY, _fwdZ);
  arm.forearmGroup.position.copy(_elbowWorld);
  arm.forearmGroup.quaternion.setFromRotationMatrix(_mat4);

  // Position Hand at wrist
  arm.handGroup.position.copy(wristWorld);
}

export function buildTypistCharacter(palette: StudioPalette): CharacterRig {
  const root = new THREE.Group();
  root.name = 'TypistCharacter';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  // Seated pelvis positioned cleanly on chair cushion
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, CHAIR_SEAT_TOP_Y + 0.048, CHAIR_POS_Z + 0.03);
  root.add(pelvisGroup);

  // Pelvis / Hips block
  const pelvisG = new THREE.CapsuleGeometry(0.095, 0.12, 8, 16);
  pelvisG.rotateZ(Math.PI / 2);
  geometriesToDispose.push(pelvisG);
  const pelvisMesh = new THREE.Mesh(pelvisG, palette.pants);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  pelvisGroup.add(pelvisMesh);

  // Seated Legs (Thighs, Shins, Sneakers grounded at y = 0)
  const thighG = new THREE.CapsuleGeometry(0.062, 0.25, 8, 16);
  const shinG = new THREE.CapsuleGeometry(0.048, 0.31, 8, 16);
  const shoeUpperG = new THREE.CapsuleGeometry(0.048, 0.1, 8, 14);
  shoeUpperG.rotateX(Math.PI / 2);
  const shoeSoleG = new THREE.BoxGeometry(0.098, 0.024, 0.215);
  geometriesToDispose.push(thighG, shinG, shoeUpperG, shoeSoleG);

  for (const side of [-1, 1]) {
    const hipX = side * 0.105;
    const thigh = new THREE.Mesh(thighG, palette.pants);
    thigh.position.set(hipX, -0.005, -0.17);
    thigh.rotation.x = Math.PI / 2 + 0.06;
    thigh.rotation.z = side * -0.05;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    pelvisGroup.add(thigh);

    // Knee is roughly at (side*0.12, y=0.48, z=0.31)
    const shin = new THREE.Mesh(shinG, palette.pants);
    shin.position.set(side * 0.12, -0.23, -0.34);
    shin.rotation.x = -0.04;
    shin.castShadow = true;
    shin.receiveShadow = true;
    pelvisGroup.add(shin);

    // Sneaker grounded cleanly on floor (y = 0 in world)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(side * 0.125, 0, CHAIR_POS_Z - 0.34);
    root.add(shoeGroup);

    const sole = new THREE.Mesh(shoeSoleG, palette.shoeSole);
    sole.position.set(0, 0.012, -0.02);
    sole.castShadow = true;
    sole.receiveShadow = true;
    shoeGroup.add(sole);

    const upper = new THREE.Mesh(shoeUpperG, palette.shoes);
    upper.position.set(0, 0.044, -0.022);
    upper.castShadow = true;
    upper.receiveShadow = true;
    shoeGroup.add(upper);
  }

  // Spine / Torso leaning subtly forward toward desk
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.03, 0);
  torsoPivot.rotation.x = -0.15;
  pelvisGroup.add(torsoPivot);

  const torsoG = new THREE.CapsuleGeometry(0.125, 0.24, 12, 20);
  const chestPocketG = new THREE.BoxGeometry(0.055, 0.062, 0.014);
  const hoodCollarG = new THREE.TorusGeometry(0.095, 0.034, 12, 24);
  hoodCollarG.rotateX(Math.PI / 2 + 0.22);
  const drawstringG = new THREE.CylinderGeometry(0.004, 0.004, 0.095, 8);
  const agletG = new THREE.CylinderGeometry(0.0055, 0.0055, 0.016, 8);
  geometriesToDispose.push(torsoG, chestPocketG, hoodCollarG, drawstringG, agletG);

  const torsoMesh = new THREE.Mesh(torsoG, palette.hoodie);
  torsoMesh.position.set(0, 0.21, 0);
  torsoMesh.scale.set(1.12, 1, 0.78);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoPivot.add(torsoMesh);

  // Subtle hoodie front pocket & collar trim
  const hoodCollar = new THREE.Mesh(hoodCollarG, palette.hoodie);
  hoodCollar.position.set(0, 0.39, 0.01);
  hoodCollar.castShadow = true;
  torsoPivot.add(hoodCollar);

  const pocket = new THREE.Mesh(chestPocketG, palette.hoodieTrim);
  pocket.position.set(0.065, 0.26, -0.094);
  torsoPivot.add(pocket);

  for (const side of [-1, 1]) {
    const string = new THREE.Mesh(drawstringG, palette.hoodieTrim);
    string.position.set(side * 0.026, 0.32, -0.102);
    string.rotation.x = -0.08;
    torsoPivot.add(string);

    const aglet = new THREE.Mesh(agletG, palette.accentMetal);
    aglet.position.set(side * 0.026, 0.27, -0.106);
    torsoPivot.add(aglet);
  }

  // Neck & Articulated Head
  const neckG = new THREE.CylinderGeometry(0.044, 0.05, 0.09, 16);
  geometriesToDispose.push(neckG);
  const neckMesh = new THREE.Mesh(neckG, palette.skin);
  neckMesh.position.set(0, 0.425, -0.005);
  neckMesh.castShadow = true;
  torsoPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.48, -0.01);
  torsoPivot.add(headPivot);

  const headG = new THREE.SphereGeometry(0.108, 28, 24);
  const earG = new THREE.SphereGeometry(0.022, 12, 12);
  const noseG = new THREE.CapsuleGeometry(0.011, 0.018, 6, 10);
  const hairCapG = new THREE.SphereGeometry(0.114, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const hairFringeG = new THREE.CapsuleGeometry(0.036, 0.11, 8, 14);
  hairFringeG.rotateZ(Math.PI / 2);
  const eyeG = new THREE.SphereGeometry(0.012, 12, 12);
  const lensRingG = new THREE.TorusGeometry(0.026, 0.0038, 10, 24);
  const lensDiscG = new THREE.CircleGeometry(0.024, 20);
  const bridgeG = new THREE.BoxGeometry(0.024, 0.0045, 0.005);
  const templeG = new THREE.BoxGeometry(0.004, 0.0045, 0.088);
  geometriesToDispose.push(
    headG,
    earG,
    noseG,
    hairCapG,
    hairFringeG,
    eyeG,
    lensRingG,
    lensDiscG,
    bridgeG,
    templeG,
  );

  const headMesh = new THREE.Mesh(headG, palette.skin);
  headMesh.position.set(0, 0.085, 0);
  headMesh.scale.set(0.95, 1.06, 0.98);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earG, palette.skin);
    ear.position.set(side * 0.102, 0.08, 0.005);
    ear.scale.set(0.55, 1.0, 0.8);
    headPivot.add(ear);
  }

  const nose = new THREE.Mesh(noseG, palette.skin);
  nose.position.set(0, 0.078, -0.106);
  nose.rotation.x = 0.25;
  headPivot.add(nose);

  // Stylized swept hair
  const hairCap = new THREE.Mesh(hairCapG, palette.hair);
  hairCap.position.set(0, 0.095, 0.012);
  hairCap.rotation.x = 0.34;
  hairCap.castShadow = true;
  headPivot.add(hairCap);

  const hairFringe = new THREE.Mesh(hairFringeG, palette.hair);
  hairFringe.position.set(0.01, 0.175, -0.058);
  hairFringe.rotation.y = 0.16;
  hairFringe.rotation.z = -0.12;
  hairFringe.castShadow = true;
  headPivot.add(hairFringe);

  // Expressive Eyes (blink via scaleY) & Architectural Glasses
  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeG, palette.eyeDark);
    eye.position.set(side * 0.036, 0.092, -0.096);
    eye.scale.set(0.9, 1.15, 0.55);
    headPivot.add(eye);
    eyes.push(eye);

    const frame = new THREE.Mesh(lensRingG, palette.glassesFrame);
    frame.position.set(side * 0.038, 0.092, -0.114);
    headPivot.add(frame);

    const lens = new THREE.Mesh(lensDiscG, palette.glassesLens);
    lens.position.set(side * 0.038, 0.092, -0.114);
    lens.rotation.y = Math.PI;
    headPivot.add(lens);

    const temple = new THREE.Mesh(templeG, palette.glassesFrame);
    temple.position.set(side * 0.066, 0.096, -0.072);
    temple.rotation.y = side * -0.16;
    headPivot.add(temple);
  }

  const bridge = new THREE.Mesh(bridgeG, palette.glassesFrame);
  bridge.position.set(0, 0.095, -0.115);
  headPivot.add(bridge);

  // Shoulder anchors attached to torso
  const shoulderCapG = new THREE.SphereGeometry(0.056, 14, 14);
  const upperArmG = new THREE.CapsuleGeometry(0.044, UPPER_ARM_LEN - 0.07, 10, 16);
  const elbowSphereG = new THREE.SphereGeometry(0.041, 12, 12);
  const forearmG = new THREE.CapsuleGeometry(0.036, FOREARM_LEN - 0.08, 10, 16);
  const cuffG = new THREE.CylinderGeometry(0.038, 0.036, 0.028, 16);
  const palmG = new THREE.BoxGeometry(0.074, 0.022, 0.072);
  const fingerSegmentG = new THREE.CapsuleGeometry(0.0082, 0.044, 6, 10);
  fingerSegmentG.rotateX(Math.PI / 2);
  const thumbG = new THREE.CapsuleGeometry(0.009, 0.034, 6, 10);
  thumbG.rotateX(Math.PI / 2);

  geometriesToDispose.push(
    shoulderCapG,
    upperArmG,
    elbowSphereG,
    forearmG,
    cuffG,
    palmG,
    fingerSegmentG,
    thumbG,
  );

  function createArmRig(side: HandSide): ArmRig {
    const sideSign = side === 'left' ? -1 : 1;
    const shoulderAnchor = new THREE.Object3D();
    shoulderAnchor.position.set(sideSign * 0.175, 0.355, -0.005);
    torsoPivot.add(shoulderAnchor);

    const shoulderCap = new THREE.Mesh(shoulderCapG, palette.hoodie);
    shoulderCap.castShadow = true;
    shoulderAnchor.add(shoulderCap);

    // Upper Arm (world-space positioned by IK solver)
    const upperArmGroup = new THREE.Group();
    root.add(upperArmGroup);

    const upperArmMesh = new THREE.Mesh(upperArmG, palette.hoodie);
    upperArmMesh.position.set(0, -UPPER_ARM_LEN * 0.5, 0);
    upperArmMesh.castShadow = true;
    upperArmMesh.receiveShadow = true;
    upperArmGroup.add(upperArmMesh);

    const elbowJoint = new THREE.Mesh(elbowSphereG, palette.hoodie);
    elbowJoint.position.set(0, -UPPER_ARM_LEN, 0);
    elbowJoint.castShadow = true;
    upperArmGroup.add(elbowJoint);

    // Forearm
    const forearmGroup = new THREE.Group();
    root.add(forearmGroup);

    const forearmMesh = new THREE.Mesh(forearmG, palette.hoodie);
    forearmMesh.position.set(0, -FOREARM_LEN * 0.46, 0);
    forearmMesh.castShadow = true;
    forearmMesh.receiveShadow = true;
    forearmGroup.add(forearmMesh);

    const cuff = new THREE.Mesh(cuffG, palette.hoodieTrim);
    cuff.position.set(0, -FOREARM_LEN + 0.035, 0);
    cuff.castShadow = true;
    forearmGroup.add(cuff);

    // Hand + 5 Articulated Fingers (extending along -Z toward keys)
    const handGroup = new THREE.Group();
    root.add(handGroup);

    const palm = new THREE.Mesh(palmG, palette.skin);
    palm.position.set(0, 0, -0.034);
    palm.castShadow = true;
    palm.receiveShadow = true;
    handGroup.add(palm);

    const fingerOffsets: Record<FingerName, { x: number; z: number; rotY: number }> =
      side === 'left'
        ? {
            pinky: { x: -0.028, z: -0.066, rotY: 0.05 },
            ring: { x: -0.01, z: -0.07, rotY: 0.02 },
            middle: { x: 0.008, z: -0.072, rotY: 0 },
            index: { x: 0.026, z: -0.068, rotY: -0.03 },
            thumb: { x: 0.04, z: -0.032, rotY: -0.45 },
          }
        : {
            index: { x: -0.026, z: -0.068, rotY: 0.03 },
            middle: { x: -0.008, z: -0.072, rotY: 0 },
            ring: { x: 0.01, z: -0.07, rotY: -0.02 },
            pinky: { x: 0.028, z: -0.066, rotY: -0.05 },
            thumb: { x: -0.04, z: -0.032, rotY: 0.45 },
          };

    const fingers = {} as Record<FingerName, THREE.Group>;
    (Object.keys(fingerOffsets) as FingerName[]).forEach((fname) => {
      const cfg = fingerOffsets[fname];
      const fPivot = new THREE.Group();
      fPivot.position.set(cfg.x, 0.004, cfg.z);
      fPivot.rotation.y = cfg.rotY;
      handGroup.add(fPivot);

      const fMesh = new THREE.Mesh(
        fname === 'thumb' ? thumbG : fingerSegmentG,
        palette.skin,
      );
      fMesh.position.set(0, -0.006, fname === 'thumb' ? -0.018 : -0.024);
      fMesh.rotation.x = -0.26;
      fMesh.castShadow = true;
      fPivot.add(fMesh);

      fingers[fname] = fPivot;
    });

    return {
      shoulderAnchor,
      upperArmGroup,
      forearmGroup,
      handGroup,
      fingers,
    };
  }

  const leftArm = createArmRig('left');
  const rightArm = createArmRig('right');

  const handState: Record<HandSide, HandState> = {
    left: {
      homePos: new THREE.Vector3(-0.085, 0.785, 0.29),
      startPos: new THREE.Vector3(-0.085, 0.785, 0.29),
      targetPos: new THREE.Vector3(-0.085, 0.785, 0.29),
      currentPos: new THREE.Vector3(-0.085, 0.785, 0.29),
      progress: 1,
      duration: 0.14,
      striking: false,
      strikeDip: 0,
      activeFinger: 'middle',
      fingerDip: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 },
    },
    right: {
      homePos: new THREE.Vector3(0.085, 0.785, 0.29),
      startPos: new THREE.Vector3(0.085, 0.785, 0.29),
      targetPos: new THREE.Vector3(0.085, 0.785, 0.29),
      currentPos: new THREE.Vector3(0.085, 0.785, 0.29),
      progress: 1,
      duration: 0.14,
      striking: false,
      strikeDip: 0,
      activeFinger: 'index',
      fingerDip: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 },
    },
  };

  let targetTorsoLeanX = 0;
  let targetHeadYaw = 0;
  let targetHeadPitch = -0.32;
  let celebrateGlance = false;
  let blinkTimer = 2.6;
  let blinkAmount = 0;

  const fingerXOffset: Record<HandSide, Record<FingerName, number>> = {
    left: { pinky: -0.028, ring: -0.01, middle: 0.008, index: 0.026, thumb: 0.036 },
    right: { index: -0.026, middle: -0.008, ring: 0.01, pinky: 0.028, thumb: -0.036 },
  };

  return {
    group: root,
    strikeKey(
      hand: HandSide,
      finger: FingerName,
      keyWorldPos: THREE.Vector3,
      travelDuration = 0.14,
    ) {
      const hs = handState[hand];
      hs.startPos.copy(hs.currentPos);
      // Offset wrist relative to fingertip so the chosen finger lands right over the keycap
      const fx = fingerXOffset[hand][finger];
      const fz = finger === 'thumb' ? 0.068 : 0.106;
      hs.targetPos.set(keyWorldPos.x - fx, keyWorldPos.y + 0.026, keyWorldPos.z + fz);
      hs.progress = 0;
      hs.duration = Math.max(0.055, travelDuration);
      hs.striking = true;
      hs.activeFinger = finger;
      hs.strikeDip = 1.0;
      hs.fingerDip[finger] = 1.0;

      // Subtle body & head follow toward active key
      const sideSign = hand === 'left' ? -1 : 1;
      targetTorsoLeanX = THREE.MathUtils.clamp(keyWorldPos.x * 0.22 + sideSign * 0.02, -0.08, 0.08);
      targetHeadYaw = THREE.MathUtils.clamp(-keyWorldPos.x * 0.75, -0.22, 0.22);
      targetHeadPitch = -0.34;
    },
    returnToHome() {
      (['left', 'right'] as HandSide[]).forEach((side) => {
        const hs = handState[side];
        hs.startPos.copy(hs.currentPos);
        hs.targetPos.copy(hs.homePos);
        hs.progress = 0;
        hs.duration = 0.24;
        hs.striking = false;
      });
      targetTorsoLeanX = 0;
    },
    setCelebrateGlance(active: boolean) {
      celebrateGlance = active;
      if (active) {
        targetHeadYaw = 0;
        targetHeadPitch = -0.08; // Look up at the OLED display showing EYERTYPE!
      } else {
        targetHeadPitch = -0.34;
      }
    },
    update(
      dt: number,
      elapsed: number,
      chairUpperGroup: THREE.Group,
      getHomeKeyPos: (side: HandSide, out: THREE.Vector3) => void,
    ) {
      const clampedDt = Math.min(dt, 0.05);

      // Update dynamic home-row positions from keyboard world space
      (['left', 'right'] as HandSide[]).forEach((side) => {
        getHomeKeyPos(side, _keyWorld);
        handState[side].homePos.set(_keyWorld.x, _keyWorld.y + 0.032, _keyWorld.z + 0.108);
      });

      // Breathing & subtle torso sway + chair micro-swivel
      const breathe = Math.sin(elapsed * 1.9) * 0.012;
      torsoPivot.rotation.x = -0.15 + breathe;
      torsoPivot.rotation.z = THREE.MathUtils.damp(
        torsoPivot.rotation.z,
        -targetTorsoLeanX,
        7,
        clampedDt,
      );
      torsoPivot.rotation.y = THREE.MathUtils.damp(
        torsoPivot.rotation.y,
        -targetTorsoLeanX * 0.45,
        6,
        clampedDt,
      );

      chairUpperGroup.rotation.y = THREE.MathUtils.damp(
        chairUpperGroup.rotation.y,
        -targetTorsoLeanX * 0.35,
        5,
        clampedDt,
      );

      // Head tracking + natural micro-nod on keystrokes
      headPivot.rotation.y = THREE.MathUtils.damp(
        headPivot.rotation.y,
        targetHeadYaw,
        6.5,
        clampedDt,
      );
      headPivot.rotation.x = THREE.MathUtils.damp(
        headPivot.rotation.x,
        (celebrateGlance ? -0.06 : targetHeadPitch) + Math.sin(elapsed * 1.9) * 0.015,
        6.5,
        clampedDt,
      );

      // Natural blinking
      blinkTimer -= clampedDt;
      if (blinkTimer <= 0) {
        blinkAmount = 1;
        blinkTimer = 2.4 + Math.random() * 2.8;
      }
      blinkAmount = THREE.MathUtils.damp(blinkAmount, 0, 18, clampedDt);
      const eyeScaleY = THREE.MathUtils.lerp(1.15, 0.08, blinkAmount);
      eyes.forEach((eye) => {
        eye.scale.y = eyeScaleY;
      });

      // Ensure torso matrices are current before reading shoulder world anchors
      root.updateMatrixWorld(true);

      // Update both hands and solve 2-Bone Arm IK
      (['left', 'right'] as HandSide[]).forEach((side) => {
        const hs = handState[side];
        const arm = side === 'left' ? leftArm : rightArm;

        if (hs.progress < 1) {
          hs.progress = Math.min(1, hs.progress + clampedDt / hs.duration);
          const ease = 1 - Math.pow(1 - hs.progress, 3);
          hs.currentPos.lerpVectors(hs.startPos, hs.targetPos, ease);
          // Smooth parabolic finger-lift arc during travel
          const arcLift = Math.sin(hs.progress * Math.PI) * 0.022;
          hs.currentPos.y += arcLift;
        } else {
          hs.currentPos.lerp(hs.targetPos, 1 - Math.exp(-14 * clampedDt));
        }

        hs.strikeDip = THREE.MathUtils.damp(hs.strikeDip, 0, 18, clampedDt);

        _wristTarget.copy(hs.currentPos);
        _wristTarget.y -= hs.strikeDip * 0.014;

        arm.shoulderAnchor.getWorldPosition(_shoulderWorld);
        solveTwoBoneArmIK(_shoulderWorld, _wristTarget, side, arm);

        // Hand pitch aligned over keyboard slope + wrist strike dip
        const sideSign = side === 'left' ? -1 : 1;
        arm.handGroup.rotation.set(
          -0.12 - hs.strikeDip * 0.14,
          sideSign * 0.06,
          sideSign * -0.08,
        );

        // Individual finger press curl
        (Object.keys(arm.fingers) as FingerName[]).forEach((fname) => {
          hs.fingerDip[fname] = THREE.MathUtils.damp(hs.fingerDip[fname], 0, 20, clampedDt);
          arm.fingers[fname].rotation.x = -0.14 - hs.fingerDip[fname] * 0.42;
        });
      });
    },
    dispose() {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
