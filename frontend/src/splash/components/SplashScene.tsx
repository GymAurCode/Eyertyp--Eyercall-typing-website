import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mechanicalAudio } from '../scene/audioSynth';
import { buildTypistCharacter } from '../scene/characterBuilder';
import { buildDeskAndChair, DESK_MAT_TOP_Y } from '../scene/deskAndChairBuilder';
import { buildMechanicalKeyboard } from '../scene/keyboardBuilder';
import {
  KEY_BY_ID,
  resolveKeyFromEvent,
  SPLASH_WORD,
  type KeyDefinition,
} from '../scene/keyboardLayout';
import { createStudioPalette } from '../scene/materials';

export type CameraPresetId = 'hero' | 'keyboard' | 'character' | 'overShoulder';

export interface SplashSceneProps {
  cameraPreset: CameraPresetId;
  cameraPresetTick: number;
  replayTick: number;
  autoLoop: boolean;
  soundEnabled: boolean;
  typingSpeed: number;
  /** Stop rendering while the splash only shows the handoff buttons. */
  paused?: boolean;
  onTypedUpdate: (typed: string, isComplete: boolean, isSplashMode: boolean) => void;
}

interface CameraTarget {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPresetId, CameraTarget> = {
  hero: {
    pos: new THREE.Vector3(0.76, 1.32, 1.18),
    lookAt: new THREE.Vector3(0.0, 0.82, 0.16),
  },
  keyboard: {
    pos: new THREE.Vector3(0.26, 1.03, 0.56),
    lookAt: new THREE.Vector3(0.0, 0.77, 0.21),
  },
  character: {
    pos: new THREE.Vector3(-0.86, 1.24, -0.02),
    lookAt: new THREE.Vector3(0.0, 0.86, 0.52),
  },
  overShoulder: {
    pos: new THREE.Vector3(0.42, 1.34, 0.96),
    lookAt: new THREE.Vector3(0.0, 0.83, -0.02),
  },
};

const _strikeWorldPos = new THREE.Vector3();
const _homeLeft = new THREE.Vector3();
const _homeRight = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function SplashScene({
  cameraPreset,
  cameraPresetTick,
  replayTick,
  autoLoop,
  soundEnabled,
  typingSpeed,
  paused = false,
  onTypedUpdate,
}: SplashSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    cameraPreset,
    autoLoop,
    soundEnabled,
    typingSpeed,
    paused,
    onTypedUpdate,
  });
  propsRef.current = {
    cameraPreset,
    autoLoop,
    soundEnabled,
    typingSpeed,
    paused,
    onTypedUpdate,
  };

  const triggerPresetRef = useRef<((preset: CameraPresetId) => void) | null>(null);
  const triggerReplayRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    mechanicalAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    triggerPresetRef.current?.(cameraPreset);
  }, [cameraPreset, cameraPresetTick]);

  useEffect(() => {
    if (replayTick > 0) {
      triggerReplayRef.current?.();
    }
  }, [replayTick]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowPowerDevice =
      isSoftwareGl ||
      prefersReducedMotion ||
      (navigator.hardwareConcurrency ?? 8) <= 4 ||
      ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    const maxPixelRatio = isSoftwareGl ? 1 : lowPowerDevice ? 1.15 : 1.5;
    let currentPixelRatio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);

    const renderer = new THREE.WebGLRenderer({
      antialias: !lowPowerDevice,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(currentPixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight, false);
    renderer.shadowMap.enabled = !lowPowerDevice;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1015);
    scene.fog = new THREE.FogExp2(0x0e1015, 0.135);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      40,
    );
    camera.position.copy(CAMERA_PRESETS[propsRef.current.cameraPreset].pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 0.38;
    controls.maxDistance = 3.2;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.copy(CAMERA_PRESETS[propsRef.current.cameraPreset].lookAt);
    controls.update();

    // Three-point studio lighting + desk lamp accent
    const hemiLight = new THREE.HemisphereLight(0x90b0e0, 0x1e1815, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1df, 2.25);
    keyLight.position.set(1.6, 2.8, 1.9);
    keyLight.castShadow = !lowPowerDevice;
    keyLight.shadow.mapSize.set(lowPowerDevice ? 512 : 1024, lowPowerDevice ? 512 : 1024);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 7.5;
    keyLight.shadow.camera.left = -1.4;
    keyLight.shadow.camera.right = 1.4;
    keyLight.shadow.camera.top = 1.4;
    keyLight.shadow.camera.bottom = -1.4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8bb8ff, 1.05);
    rimLight.position.set(-1.8, 1.9, -1.6);
    scene.add(rimLight);

    const deskLampLight = new THREE.PointLight(0x5eead4, 1.05, 2.0, 2);
    deskLampLight.position.set(-0.37, 1.07, -0.04);
    scene.add(deskLampLight);

    let areaLight: THREE.RectAreaLight | null = null;
    if (!lowPowerDevice) {
      RectAreaLightUniformsLib.init();
      areaLight = new THREE.RectAreaLight(0xfff4e8, 2.4, 1.4, 0.65);
      areaLight.position.set(0, 1.85, 0.35);
      areaLight.lookAt(0, 0.75, 0.22);
      scene.add(areaLight);
    }

    // Build Studio Environment, Mechanical Keyboard & Articulated Character
    const palette = createStudioPalette(maxAnisotropy, isSoftwareGl);
    const studioRig = buildDeskAndChair(scene, palette, maxAnisotropy);
    const keyboard = buildMechanicalKeyboard(palette, Math.min(maxAnisotropy, lowPowerDevice ? 2 : 4));
    keyboard.group.position.set(0, DESK_MAT_TOP_Y, 0.23);
    scene.add(keyboard.group);

    const character = buildTypistCharacter(palette);
    scene.add(character.group);

    // Pre-warm shaders once on hardware GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Smooth camera preset transition state
    let camTransitionActive = false;
    const camGoalPos = new THREE.Vector3().copy(camera.position);
    const camGoalLook = new THREE.Vector3().copy(controls.target);

    const onControlStart = () => {
      camTransitionActive = false;
      mechanicalAudio.unlock();
    };
    controls.addEventListener('start', onControlStart);

    triggerPresetRef.current = (preset: CameraPresetId) => {
      const target = CAMERA_PRESETS[preset];
      camGoalPos.copy(target.pos);
      camGoalLook.copy(target.lookAt);
      camTransitionActive = true;
    };

    // Typing & Choreography State
    let isSplashMode = true;
    let splashIndex = 0;
    let typedText = '';
    let sequenceTimer = 0.48; // brief beat before first strike
    let holdCompleteTimer = 0;
    let pendingStrike: { keyDef: KeyDefinition; timeRemaining: number; isSplash: boolean } | null =
      null;
    let caretTimer = 0;
    let caretVisible = true;

    const executeStrikeVisuals = (keyDef: KeyDefinition, isSplash: boolean) => {
      keyboard.triggerKey(keyDef.id, 0.095);
      if (propsRef.current.soundEnabled) {
        const pitchOffset = (keyDef.xOffset / 7.5) * 1.6;
        mechanicalAudio.playKeyPress(pitchOffset, keyDef.id === 'SPACE');
      }

      if (keyDef.id === 'BACKSPACE') {
        typedText = typedText.slice(0, -1);
      } else if (keyDef.id === 'SPACE') {
        typedText += ' ';
      } else if (keyDef.label.length === 1) {
        typedText += keyDef.label;
      }

      const complete = isSplash && typedText === SPLASH_WORD;
      studioRig.display.updateDisplay(typedText, isSplash ? SPLASH_WORD : '', complete);
      propsRef.current.onTypedUpdate(typedText, complete, isSplash);

      if (complete) {
        character.setCelebrateGlance(true);
        character.returnToHome();
        holdCompleteTimer = 2.4;
      }
    };

    const scheduleCharacterStrike = (keyDef: KeyDefinition, isSplash: boolean) => {
      scene.updateMatrixWorld(true);
      if (keyboard.getKeyWorldPosition(keyDef.id, _strikeWorldPos)) {
        const leadTime = 0.085 / Math.max(0.6, propsRef.current.typingSpeed);
        character.setCelebrateGlance(false);
        character.strikeKey(keyDef.hand, keyDef.finger, _strikeWorldPos, leadTime);
        pendingStrike = {
          keyDef,
          timeRemaining: leadTime * 0.92,
          isSplash,
        };
      }
    };

    const resetSplashSequence = () => {
      isSplashMode = true;
      splashIndex = 0;
      typedText = '';
      pendingStrike = null;
      holdCompleteTimer = 0;
      sequenceTimer = 0.35;
      character.setCelebrateGlance(false);
      character.returnToHome();
      studioRig.display.updateDisplay('', SPLASH_WORD, false);
      propsRef.current.onTypedUpdate('', false, true);
    };

    triggerReplayRef.current = resetSplashSequence;

    // Interactive Physical Keyboard Support
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const keyDef = resolveKeyFromEvent(e);
      if (!keyDef) return;
      mechanicalAudio.unlock();

      if (isSplashMode) {
        isSplashMode = false;
        typedText = '';
        pendingStrike = null;
        holdCompleteTimer = 0;
        character.setCelebrateGlance(false);
      }

      scene.updateMatrixWorld(true);
      if (keyboard.getKeyWorldPosition(keyDef.id, _strikeWorldPos)) {
        character.strikeKey(keyDef.hand, keyDef.finger, _strikeWorldPos, 0.065);
      }
      keyboard.setKeyHeld(keyDef.id, true);
      if (propsRef.current.soundEnabled) {
        const pitchOffset = (keyDef.xOffset / 7.5) * 1.6;
        mechanicalAudio.playKeyPress(pitchOffset, keyDef.id === 'SPACE');
      }

      if (keyDef.id === 'BACKSPACE') {
        typedText = typedText.slice(0, -1);
      } else if (keyDef.id === 'SPACE') {
        typedText += ' ';
      } else if (keyDef.label.length === 1) {
        typedText += keyDef.label;
      }

      if (typedText.length > 18) {
        typedText = typedText.slice(-18);
      }

      studioRig.display.updateDisplay(typedText, '', false);
      propsRef.current.onTypedUpdate(typedText, false, false);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const keyDef = resolveKeyFromEvent(e);
      if (!keyDef) return;
      keyboard.setKeyHeld(keyDef.id, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // 3D Raycasting for direct clicks on 3D keycaps
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      mechanicalAudio.unlock();
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return; // Was an orbit drag, not a key click

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(keyboard.keyMeshes, false);
      if (hits.length > 0) {
        const keyId = hits[0].object.userData.keyId as string | undefined;
        const keyDef = keyId ? KEY_BY_ID[keyId] : undefined;
        if (keyDef) {
          if (isSplashMode) {
            isSplashMode = false;
            typedText = '';
            pendingStrike = null;
            holdCompleteTimer = 0;
          }
          scheduleCharacterStrike(keyDef, false);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize handling is coalesced to one layout read per animation frame.
    let resizeFrameId = 0;
    const onResize = () => {
      if (resizeFrameId) return;
      resizeFrameId = requestAnimationFrame(() => {
        resizeFrameId = 0;
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        const nextAspect = w / h;
        if (camera.aspect === nextAspect) return;
        camera.aspect = nextAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
    };
    window.addEventListener('resize', onResize);

    // WebGL Context Loss Safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // The opening sequence renders at display refresh on capable GPUs and
    // sheds frames on software/low-power renderers instead of stalling the UI.
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let lastRenderTime = 0;
    // Software rasterisation gets an honest 30fps target. Capable low-power
    // GPUs stay at display cadence and shed resolution instead, because a 45fps
    // cap on a 60Hz panel produces uneven frame pacing.
    const minimumFrameMs = isSoftwareGl ? 1000 / 30 : 0;
    let perfFrames = 0;
    let perfWindowStart = performance.now();
    let shadowDowngraded = false;
    const homePosGetter = (side: 'left' | 'right', out: THREE.Vector3) => {
      const keyId = side === 'left' ? 'D' : 'K';
      if (!keyboard.getKeyWorldPosition(keyId, out)) {
        out.copy(side === 'left' ? _homeLeft.set(-0.08, 0.76, 0.23) : _homeRight.set(0.08, 0.76, 0.23));
      }
    };

    function tick(now: number) {
      if (disposed) return;

      // Rendering stops completely behind the black handoff curtain. The
      // clock is drained so the first frame after "Stay" does not jump.
      if (propsRef.current.paused || document.hidden) {
        clock.getDelta();
        perfFrames = 0;
        perfWindowStart = performance.now();
        frameId = requestAnimationFrame(tick);
        return;
      }

      if (minimumFrameMs > 0 && now - lastRenderTime < minimumFrameMs - 1) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      lastRenderTime = now;

      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = clock.elapsedTime;

      // 1. Caret blink on 3D OLED screen
      caretTimer += dt;
      if (caretTimer >= 0.52) {
        caretTimer = 0;
        caretVisible = !caretVisible;
        studioRig.display.setCaretVisible(caretVisible);
      }

      // 2. Splash auto-typing choreography ("E Y E R T Y P E")
      if (pendingStrike) {
        pendingStrike.timeRemaining -= dt;
        if (pendingStrike.timeRemaining <= 0) {
          const done = pendingStrike;
          pendingStrike = null;
          executeStrikeVisuals(done.keyDef, done.isSplash);
        }
      }

      if (isSplashMode) {
        if (splashIndex < SPLASH_WORD.length) {
          sequenceTimer -= dt;
          if (sequenceTimer <= 0 && !pendingStrike) {
            const letter = SPLASH_WORD[splashIndex];
            const keyDef = KEY_BY_ID[letter];
            splashIndex++;
            if (keyDef) {
              scheduleCharacterStrike(keyDef, true);
            }
            const baseInterval = splashIndex === 2 || splashIndex === 5 ? 0.24 : 0.185;
            sequenceTimer = baseInterval / Math.max(0.6, propsRef.current.typingSpeed);
          }
        } else if (holdCompleteTimer > 0) {
          holdCompleteTimer -= dt;
          if (holdCompleteTimer <= 0 && propsRef.current.autoLoop) {
            resetSplashSequence();
          }
        }
      }

      // 3. Smooth Camera Preset Interpolation
      if (camTransitionActive) {
        const lambda = 6.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoalPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoalPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoalPos.z, lambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoalLook.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoalLook.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoalLook.z, lambda, dt);

        if (
          camera.position.distanceToSquared(camGoalPos) < 0.00008 &&
          controls.target.distanceToSquared(camGoalLook) < 0.00008
        ) {
          camTransitionActive = false;
        }
      }

      controls.update();

      // 4. Update 3D Mechanical Keyboard Springs & Character IK
      keyboard.update(dt);
      character.update(dt, elapsed, studioRig.chairUpperGroup, homePosGetter);

      renderer.render(scene, camera);

      // Adaptive quality: if the first couple of seconds cannot hold a smooth
      // cadence, trade resolution first and shadows second. This catches
      // integrated GPUs and virtual machines that do not identify as software.
      perfFrames += 1;
      const perfElapsed = now - perfWindowStart;
      if (perfElapsed >= 1200) {
        const measuredFps = (perfFrames * 1000) / perfElapsed;
        perfFrames = 0;
        perfWindowStart = now;
        if (measuredFps < 45 && currentPixelRatio > 1.01) {
          currentPixelRatio = Math.max(1, currentPixelRatio - 0.2);
          renderer.setPixelRatio(currentPixelRatio);
          if (container) {
            renderer.setSize(container.clientWidth, container.clientHeight, false);
          }
        } else if (measuredFps < 36 && renderer.shadowMap.enabled && !shadowDowngraded) {
          shadowDowngraded = true;
          renderer.shadowMap.enabled = false;
          keyLight.castShadow = false;
        }
      }

      frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      cancelAnimationFrame(resizeFrameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      controls.dispose();
      keyboard.dispose();
      character.dispose();
      studioRig.display.dispose();
      studioRig.dispose();
      Object.values(palette).forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0e1015] text-[#f3f2ee] z-20">
          <div className="text-center space-y-2 px-6">
            <p className="text-lg font-semibold">3D viewport paused</p>
            <p className="text-sm text-[#9ca3af]">
              WebGL graphics context was interrupted. Reload the page to resume.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
