import * as THREE from 'three';
import type { StudioPalette } from './materials';

export const DESK_TOP_Y = 0.74;
export const DESK_MAT_TOP_Y = 0.744;
export const CHAIR_SEAT_TOP_Y = 0.465;
export const CHAIR_POS_Z = 0.63;

export interface DisplayScreenHandle {
  updateDisplay: (typedText: string, targetWord: string, isComplete: boolean) => void;
  setCaretVisible: (visible: boolean) => void;
  dispose: () => void;
}

export interface StudioEnvironmentRig {
  deskGroup: THREE.Group;
  chairGroup: THREE.Group;
  chairUpperGroup: THREE.Group;
  display: DisplayScreenHandle;
  dispose: () => void;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

export function buildDeskAndChair(
  scene: THREE.Scene,
  palette: StudioPalette,
  maxAnisotropy: number,
): StudioEnvironmentRig {
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];

  // 1. Grounded studio floor at y = 0
  const floorGeom = new THREE.PlaneGeometry(18, 18);
  floorGeom.rotateX(-Math.PI / 2);
  geometriesToDispose.push(floorGeom);
  const floorMesh = new THREE.Mesh(floorGeom, palette.floor);
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Soft contact shadow discs (offset >= 0.004 to prevent Z-fighting)
  const shadowPlaneG = new THREE.PlaneGeometry(1, 1);
  shadowPlaneG.rotateX(-Math.PI / 2);
  geometriesToDispose.push(shadowPlaneG);

  const deskShadow = new THREE.Mesh(shadowPlaneG, palette.contactShadow);
  deskShadow.scale.set(1.85, 1, 1.1);
  deskShadow.position.set(0, 0.002, 0.05);
  scene.add(deskShadow);

  const chairShadow = new THREE.Mesh(shadowPlaneG, palette.contactShadow);
  chairShadow.scale.set(0.92, 1, 0.92);
  chairShadow.position.set(0, 0.003, CHAIR_POS_Z);
  scene.add(chairShadow);

  // 2. Architectural Studio Desk (Composite multi-part group)
  const deskGroup = new THREE.Group();
  deskGroup.name = 'StudioDesk';
  scene.add(deskGroup);

  const deskW = 1.48;
  const deskD = 0.74;
  const topThickness = 0.032;

  const topShape = createRoundedRectShape(deskW, deskD, 0.024);
  const topGeom = new THREE.ExtrudeGeometry(topShape, {
    depth: topThickness - 0.004,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 3,
  });
  topGeom.rotateX(Math.PI / 2);
  geometriesToDispose.push(topGeom);

  const deskTop = new THREE.Mesh(topGeom, palette.walnutDesk);
  deskTop.position.set(0, DESK_TOP_Y - 0.002, 0.04);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  // Steel under-frame apron & dual T-legs grounded flush at y = 0
  const apronG = new THREE.BoxGeometry(1.18, 0.032, 0.04);
  const legColG = new THREE.BoxGeometry(0.055, DESK_TOP_Y - topThickness - 0.02, 0.075);
  const footBarG = new THREE.BoxGeometry(0.065, 0.022, 0.62);
  geometriesToDispose.push(apronG, legColG, footBarG);

  const apron = new THREE.Mesh(apronG, palette.powderMetal);
  apron.position.set(0, DESK_TOP_Y - topThickness - 0.016, -0.05);
  deskGroup.add(apron);

  for (const side of [-1, 1]) {
    const legX = side * 0.58;
    const legCol = new THREE.Mesh(legColG, palette.powderMetal);
    legCol.position.set(legX, (DESK_TOP_Y - topThickness) * 0.5 + 0.01, 0.02);
    legCol.castShadow = true;
    legCol.receiveShadow = true;
    deskGroup.add(legCol);

    const footBar = new THREE.Mesh(footBarG, palette.powderMetal);
    footBar.position.set(legX, 0.011, 0.04);
    footBar.castShadow = true;
    footBar.receiveShadow = true;
    deskGroup.add(footBar);
  }

  // Desk Mat sitting cleanly on top of desk (DESK_MAT_TOP_Y = 0.744)
  const matShape = createRoundedRectShape(0.84, 0.38, 0.014);
  const matGeom = new THREE.ExtrudeGeometry(matShape, {
    depth: 0.0035,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 2,
  });
  matGeom.rotateX(Math.PI / 2);
  geometriesToDispose.push(matGeom);

  const deskMat = new THREE.Mesh(matGeom, palette.deskMat);
  deskMat.position.set(0, DESK_MAT_TOP_Y - 0.0005, 0.16);
  deskMat.receiveShadow = true;
  deskGroup.add(deskMat);

  // Minimalist Architectural Desk Lamp (left rear)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-0.52, DESK_TOP_Y, -0.14);
  deskGroup.add(lampGroup);

  const lampBaseG = new THREE.CylinderGeometry(0.068, 0.074, 0.014, 28);
  const lampStemLowerG = new THREE.CylinderGeometry(0.009, 0.011, 0.28, 16);
  const lampArmUpperG = new THREE.CylinderGeometry(0.008, 0.009, 0.24, 16);
  const lampShadeG = new THREE.ConeGeometry(0.068, 0.085, 28, 1, false);
  const lampBulbG = new THREE.SphereGeometry(0.022, 16, 16);
  geometriesToDispose.push(lampBaseG, lampStemLowerG, lampArmUpperG, lampShadeG, lampBulbG);

  const lampBase = new THREE.Mesh(lampBaseG, palette.lampShade);
  lampBase.position.y = 0.007;
  lampBase.castShadow = true;
  lampGroup.add(lampBase);

  const lampStem = new THREE.Mesh(lampStemLowerG, palette.powderMetal);
  lampStem.position.set(-0.02, 0.145, -0.02);
  lampStem.rotation.z = -0.14;
  lampStem.rotation.x = 0.12;
  lampStem.castShadow = true;
  lampGroup.add(lampStem);

  const lampArm = new THREE.Mesh(lampArmUpperG, palette.powderMetal);
  lampArm.position.set(0.055, 0.34, 0.045);
  lampArm.rotation.z = -0.68;
  lampArm.rotation.x = 0.42;
  lampArm.castShadow = true;
  lampGroup.add(lampArm);

  const lampHead = new THREE.Group();
  lampHead.position.set(0.14, 0.4, 0.095);
  lampHead.rotation.z = -0.35;
  lampHead.rotation.x = 0.25;
  lampGroup.add(lampHead);

  const lampShade = new THREE.Mesh(lampShadeG, palette.lampShade);
  lampShade.castShadow = true;
  lampHead.add(lampShade);

  const lampBulb = new THREE.Mesh(lampBulbG, palette.lampGlow);
  lampBulb.position.y = -0.032;
  lampHead.add(lampBulb);

  // Ceramic Coffee Mug on right side of desk
  const mugGroup = new THREE.Group();
  mugGroup.position.set(0.51, DESK_TOP_Y, 0.14);
  deskGroup.add(mugGroup);

  const mugPoints = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.036, 0),
    new THREE.Vector2(0.039, 0.088),
    new THREE.Vector2(0.034, 0.088),
    new THREE.Vector2(0.032, 0.009),
    new THREE.Vector2(0, 0.009),
  ];
  const mugBodyG = new THREE.LatheGeometry(mugPoints, 28);
  const mugHandleG = new THREE.TorusGeometry(0.022, 0.0055, 10, 20, Math.PI);
  const coffeeG = new THREE.CircleGeometry(0.032, 24);
  coffeeG.rotateX(-Math.PI / 2);
  geometriesToDispose.push(mugBodyG, mugHandleG, coffeeG);

  const mugBody = new THREE.Mesh(mugBodyG, palette.mugCeramic);
  mugBody.castShadow = true;
  mugBody.receiveShadow = true;
  mugGroup.add(mugBody);

  const mugHandle = new THREE.Mesh(mugHandleG, palette.mugCeramic);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.036, 0.046, 0);
  mugHandle.castShadow = true;
  mugGroup.add(mugHandle);

  const coffeeMesh = new THREE.Mesh(coffeeG, palette.coffeeSurface);
  coffeeMesh.position.y = 0.076;
  mugGroup.add(coffeeMesh);

  // 3. Sleek Studio OLED Monitor displaying "E Y E R T Y P E" live
  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(0, DESK_TOP_Y, -0.17);
  deskGroup.add(monitorGroup);

  const standFootG = new THREE.BoxGeometry(0.18, 0.008, 0.13);
  const standNeckG = new THREE.BoxGeometry(0.034, 0.22, 0.018);
  const panelFrameG = new THREE.BoxGeometry(0.58, 0.25, 0.014);
  const screenPlaneG = new THREE.PlaneGeometry(0.556, 0.226);
  geometriesToDispose.push(standFootG, standNeckG, panelFrameG, screenPlaneG);

  const standFoot = new THREE.Mesh(standFootG, palette.brushedAluminum);
  standFoot.position.set(0, 0.004, 0);
  standFoot.castShadow = true;
  standFoot.receiveShadow = true;
  monitorGroup.add(standFoot);

  const standNeck = new THREE.Mesh(standNeckG, palette.brushedAluminum);
  standNeck.position.set(0, 0.115, -0.042);
  standNeck.rotation.x = 0.08;
  standNeck.castShadow = true;
  monitorGroup.add(standNeck);

  const monitorHead = new THREE.Group();
  monitorHead.position.set(0, 0.25, -0.015);
  monitorHead.rotation.x = -0.07; // Tilted slightly upward toward character's eyes
  monitorGroup.add(monitorHead);

  const panelFrame = new THREE.Mesh(panelFrameG, palette.monitorFrame);
  panelFrame.castShadow = true;
  panelFrame.receiveShadow = true;
  monitorHead.add(panelFrame);

  // Live CanvasTexture for OLED Display
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 420;
  const screenCtx = screenCanvas.getContext('2d')!;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = maxAnisotropy;
  texturesToDispose.push(screenTex);

  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    emissiveMap: screenTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.92,
    roughness: 0.18,
    metalness: 0.05,
  });
  materialsToDispose.push(screenMat);

  const screenMesh = new THREE.Mesh(screenPlaneG, screenMat);
  screenMesh.position.set(0, 0, 0.0076);
  monitorHead.add(screenMesh);

  let lastText = '';
  let lastWord = '';
  let lastComplete = false;
  let caretOn = true;

  function redrawScreen(typedText: string, targetWord: string, isComplete: boolean) {
    lastText = typedText;
    lastWord = targetWord;
    lastComplete = isComplete;

    const w = screenCanvas.width;
    const h = screenCanvas.height;
    const ctx = screenCtx;

    // Deep obsidian OLED backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0f1219');
    grad.addColorStop(1, '#141822');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle hairline top bar
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = 'rgba(229, 224, 214, 0.45)';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('EYERTYPE STUDIO', 46, 56);

    ctx.textAlign = 'right';
    ctx.fillStyle = isComplete ? '#5eead4' : 'rgba(229, 224, 214, 0.42)';
    ctx.fillText(isComplete ? 'SEQUENCE READY' : 'TYPING...', w - 46, 56);

    // Subtle divider
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(44, 84, w - 88, 1.5);

    // Main spaced hero word display
    const displayStr = typedText.length > 0 ? typedText : '';
    const letters = displayStr.split('');
    const maxSlots = Math.max(targetWord.length, letters.length, 8);
    const totalSpan = Math.min(820, maxSlots * 82);
    const startX = w * 0.5 - totalSpan * 0.5 + 41;
    const stepX = totalSpan / maxSlots;
    const centerY = 232;

    if (typedText.length <= targetWord.length && targetWord === 'EYERTYPE') {
      // Draw crisp letter slots for E Y E R T Y P E
      for (let i = 0; i < targetWord.length; i++) {
        const cx = startX + i * stepX;
        const char = letters[i];
        const isCurrent = i === letters.length;

        // Underline slot bar
        ctx.fillStyle = char
          ? '#2dd4bf'
          : isCurrent && caretOn
            ? 'rgba(45, 212, 191, 0.7)'
            : 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(cx - 26, centerY + 54, 52, char ? 4 : 2);

        if (char) {
          ctx.fillStyle = '#f8f6f0';
          ctx.font = '700 84px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(char, cx, centerY);
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
          ctx.font = '600 66px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(targetWord[i], cx, centerY);
        }
      }
    } else {
      // Free typing mode display
      const shown = displayStr.slice(-12);
      ctx.fillStyle = '#f8f6f0';
      ctx.font = '700 72px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(shown + (caretOn ? '_' : ' '), w * 0.5, centerY);
    }

    // Bottom subtle progress rule
    const progress =
      targetWord.length > 0 ? Math.min(1, typedText.length / targetWord.length) : 1;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(46, h - 54, w - 92, 4);
    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(46, h - 54, (w - 92) * progress, 4);

    screenTex.needsUpdate = true;
  }

  redrawScreen('', 'EYERTYPE', false);

  // 4. Ergonomic Studio Chair grounded at y = 0, positioned at CHAIR_POS_Z
  const chairGroup = new THREE.Group();
  chairGroup.name = 'StudioChair';
  chairGroup.position.set(0, 0, CHAIR_POS_Z);
  scene.add(chairGroup);

  const legSpokeG = new THREE.BoxGeometry(0.032, 0.022, 0.28);
  const casterWheelG = new THREE.CylinderGeometry(0.024, 0.024, 0.024, 16);
  casterWheelG.rotateZ(Math.PI / 2);
  const pistonG = new THREE.CylinderGeometry(0.024, 0.026, 0.28, 20);
  const pistonCollarG = new THREE.CylinderGeometry(0.032, 0.036, 0.09, 20);
  geometriesToDispose.push(legSpokeG, casterWheelG, pistonG, pistonCollarG);

  // 5-star caster base + wheels flush at y = 0
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + Math.PI / 5;
    const armGroup = new THREE.Group();
    armGroup.rotation.y = angle;
    chairGroup.add(armGroup);

    const spoke = new THREE.Mesh(legSpokeG, palette.brushedAluminum);
    spoke.position.set(0, 0.062, 0.13);
    spoke.rotation.x = 0.08;
    spoke.castShadow = true;
    armGroup.add(spoke);

    const wheel = new THREE.Mesh(casterWheelG, palette.powderMetal);
    wheel.position.set(0, 0.024, 0.255);
    wheel.castShadow = true;
    armGroup.add(wheel);
  }

  const piston = new THREE.Mesh(pistonG, palette.brushedAluminum);
  piston.position.y = 0.23;
  piston.castShadow = true;
  chairGroup.add(piston);

  const collar = new THREE.Mesh(pistonCollarG, palette.powderMetal);
  collar.position.y = 0.14;
  chairGroup.add(collar);

  // Swivel / tilt upper assembly
  const chairUpperGroup = new THREE.Group();
  chairUpperGroup.position.set(0, 0.39, 0);
  chairGroup.add(chairUpperGroup);

  const mechBoxG = new THREE.BoxGeometry(0.18, 0.045, 0.22);
  const seatShape = createRoundedRectShape(0.46, 0.44, 0.06);
  const seatGeom = new THREE.ExtrudeGeometry(seatShape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 4,
  });
  seatGeom.rotateX(Math.PI / 2);
  geometriesToDispose.push(mechBoxG, seatGeom);

  const mechBox = new THREE.Mesh(mechBoxG, palette.powderMetal);
  mechBox.position.set(0, -0.01, 0.01);
  chairUpperGroup.add(mechBox);

  const seatCushion = new THREE.Mesh(seatGeom, palette.chairCushion);
  seatCushion.position.set(0, 0.062, -0.02);
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  chairUpperGroup.add(seatCushion);

  // Curved Spine & Contoured Backrest
  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.11),
    new THREE.Vector3(0, 0.03, 0.25),
    new THREE.Vector3(0, 0.22, 0.28),
    new THREE.Vector3(0, 0.44, 0.26),
  ]);
  const spineGeom = new THREE.TubeGeometry(spineCurve, 24, 0.022, 12, false);
  geometriesToDispose.push(spineGeom);
  const spineMesh = new THREE.Mesh(spineGeom, palette.brushedAluminum);
  spineMesh.castShadow = true;
  chairUpperGroup.add(spineMesh);

  const backrestShape = createRoundedRectShape(0.42, 0.46, 0.08);
  const backrestGeom = new THREE.ExtrudeGeometry(backrestShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  geometriesToDispose.push(backrestGeom);

  const backrest = new THREE.Mesh(backrestGeom, palette.chairMesh);
  backrest.position.set(0, 0.36, 0.225);
  backrest.rotation.x = 0.1; // Slight ergonomic recline
  backrest.castShadow = true;
  backrest.receiveShadow = true;
  chairUpperGroup.add(backrest);

  // Dual T-Armrests
  const armPostG = new THREE.BoxGeometry(0.024, 0.18, 0.032);
  const armPadG = new THREE.BoxGeometry(0.062, 0.022, 0.23);
  geometriesToDispose.push(armPostG, armPadG);

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(armPostG, palette.powderMetal);
    post.position.set(side * 0.255, 0.11, 0.01);
    post.rotation.z = side * -0.06;
    post.castShadow = true;
    chairUpperGroup.add(post);

    const pad = new THREE.Mesh(armPadG, palette.chairCushion);
    pad.position.set(side * 0.262, 0.205, -0.02);
    pad.castShadow = true;
    pad.receiveShadow = true;
    chairUpperGroup.add(pad);
  }

  return {
    deskGroup,
    chairGroup,
    chairUpperGroup,
    display: {
      updateDisplay(typedText: string, targetWord: string, isComplete: boolean) {
        redrawScreen(typedText, targetWord, isComplete);
      },
      setCaretVisible(visible: boolean) {
        if (caretOn !== visible) {
          caretOn = visible;
          redrawScreen(lastText, lastWord, lastComplete);
        }
      },
      dispose() {
        screenTex.dispose();
        screenMat.dispose();
      },
    },
    dispose() {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
    },
  };
}
