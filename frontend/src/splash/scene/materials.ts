import * as THREE from 'three';
import type { KeyCategory } from './keyboardLayout';

export interface StudioPalette {
  floor: THREE.MeshStandardMaterial;
  walnutDesk: THREE.MeshStandardMaterial;
  deskMat: THREE.MeshStandardMaterial;
  powderMetal: THREE.MeshStandardMaterial;
  brushedAluminum: THREE.MeshPhysicalMaterial;
  accentMetal: THREE.MeshPhysicalMaterial;
  chairMesh: THREE.MeshStandardMaterial;
  chairCushion: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  hoodie: THREE.MeshStandardMaterial;
  hoodieTrim: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  shoes: THREE.MeshStandardMaterial;
  shoeSole: THREE.MeshStandardMaterial;
  glassesFrame: THREE.MeshStandardMaterial;
  glassesLens: THREE.MeshPhysicalMaterial;
  eyeDark: THREE.MeshStandardMaterial;
  lampShade: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  mugCeramic: THREE.MeshStandardMaterial;
  coffeeSurface: THREE.MeshStandardMaterial;
  coiledCable: THREE.MeshStandardMaterial;
  switchPlate: THREE.MeshStandardMaterial;
  monitorFrame: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
}

function createWalnutTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3a271c';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 180; i++) {
    const y = (i / 180) * 512;
    const h = 1.5 + Math.random() * 4.5;
    const shade = Math.random() > 0.5 ? 'rgba(28, 17, 11, 0.28)' : 'rgba(84, 57, 39, 0.18)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) {
      const wave = Math.sin(x * 0.015 + i * 0.35) * 4;
      ctx.lineTo(x, y + wave);
    }
    ctx.lineTo(512, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function createDeskMatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#191c23';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < 256; y += 4) {
    for (let x = (y % 8 === 0 ? 0 : 2); x < 256; x += 4) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 10);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKeycapTexture(
  label: string,
  subLabel: string | undefined,
  category: KeyCategory,
  widthU: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const w = Math.round(128 * Math.min(widthU, 3));
  const h = 128;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg =
    category === 'accent'
      ? '#2dd4bf'
      : category === 'mod'
        ? '#252932'
        : '#ebe7de';
  const fg =
    category === 'accent'
      ? '#04110f'
      : category === 'mod'
        ? '#c7ccd6'
        : '#1e2129';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle top dish shading
  const dish = ctx.createRadialGradient(w * 0.5, h * 0.54, w * 0.08, w * 0.5, h * 0.5, w * 0.56);
  dish.addColorStop(0, 'rgba(255,255,255,0.06)');
  dish.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = dish;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';

  if (label === 'EYERTYPE') {
    // Spacebar centered brand line
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(30, 33, 41, 0.45)';
    ctx.fillText('E Y E R T Y P E', w * 0.5, h * 0.52);
  } else if (subLabel) {
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(subLabel, 20, 36);
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText(label, 20, 84);
  } else if (label.length === 1) {
    ctx.font = '700 42px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, w * 0.5, h * 0.5);
  } else {
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, w * 0.5, h * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStudioPalette(maxAnisotropy: number, isSoftwareGl: boolean): StudioPalette {
  const walnutTex = createWalnutTexture();
  walnutTex.anisotropy = maxAnisotropy;

  const matTex = createDeskMatTexture();
  matTex.anisotropy = maxAnisotropy;

  const shadowTex = createContactShadowTexture();

  return {
    floor: new THREE.MeshStandardMaterial({
      color: 0x111319,
      roughness: 0.88,
      metalness: 0.05,
    }),
    walnutDesk: new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.52,
      metalness: 0.04,
    }),
    deskMat: new THREE.MeshStandardMaterial({
      map: matTex,
      roughness: 0.92,
      metalness: 0.02,
    }),
    powderMetal: new THREE.MeshStandardMaterial({
      color: 0x1a1d24,
      roughness: 0.55,
      metalness: 0.72,
    }),
    brushedAluminum: new THREE.MeshPhysicalMaterial({
      color: 0x2a2f3a,
      roughness: 0.24,
      metalness: 0.92,
      anisotropy: isSoftwareGl ? 0 : 0.75,
      clearcoat: 0.25,
      clearcoatRoughness: 0.25,
    }),
    accentMetal: new THREE.MeshPhysicalMaterial({
      color: 0x2dd4bf,
      roughness: 0.22,
      metalness: 0.95,
      anisotropy: isSoftwareGl ? 0 : 0.8,
    }),
    chairMesh: new THREE.MeshStandardMaterial({
      color: 0x20242c,
      roughness: 0.78,
      metalness: 0.08,
    }),
    chairCushion: new THREE.MeshStandardMaterial({
      color: 0x282d38,
      roughness: 0.85,
      metalness: 0.04,
    }),
    skin: new THREE.MeshStandardMaterial({
      color: 0xe6b89c,
      roughness: 0.56,
      metalness: 0.02,
    }),
    hair: new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.68,
      metalness: 0.06,
    }),
    hoodie: new THREE.MeshStandardMaterial({
      color: 0x2c3442,
      roughness: 0.84,
      metalness: 0.03,
    }),
    hoodieTrim: new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      roughness: 0.65,
      metalness: 0.05,
    }),
    pants: new THREE.MeshStandardMaterial({
      color: 0x1b1e25,
      roughness: 0.82,
      metalness: 0.04,
    }),
    shoes: new THREE.MeshStandardMaterial({
      color: 0xdedad2,
      roughness: 0.62,
      metalness: 0.05,
    }),
    shoeSole: new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.74,
      metalness: 0.04,
    }),
    glassesFrame: new THREE.MeshStandardMaterial({
      color: 0x14161b,
      roughness: 0.28,
      metalness: 0.65,
    }),
    glassesLens: new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.05,
      metalness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 0.24,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    }),
    eyeDark: new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.2,
      metalness: 0.1,
    }),
    lampShade: new THREE.MeshStandardMaterial({
      color: 0x242933,
      roughness: 0.38,
      metalness: 0.75,
    }),
    lampGlow: new THREE.MeshStandardMaterial({
      color: 0xaafaf0,
      emissive: 0x2dd4bf,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    }),
    mugCeramic: new THREE.MeshStandardMaterial({
      color: 0xe9e4da,
      roughness: 0.28,
      metalness: 0.04,
    }),
    coffeeSurface: new THREE.MeshStandardMaterial({
      color: 0x24140b,
      roughness: 0.12,
      metalness: 0.08,
    }),
    coiledCable: new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.55,
      metalness: 0.08,
    }),
    switchPlate: new THREE.MeshStandardMaterial({
      color: 0x12141a,
      roughness: 0.35,
      metalness: 0.85,
    }),
    monitorFrame: new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 0.32,
      metalness: 0.82,
    }),
    contactShadow: new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  };
}
