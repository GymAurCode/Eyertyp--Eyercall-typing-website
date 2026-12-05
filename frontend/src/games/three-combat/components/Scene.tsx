import { useEffect, useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { Arena } from "./Arena";
import { Player } from "./Player";
import { EnemyCharacter } from "./EnemyCharacter";
import { Bullet } from "./Bullet";
import type { CombatEngine } from "../engine";

/**
 * Scene assembly, lighting and camera.
 *
 * Four decisions worth stating:
 *
 *   1. THE LOOP READS THE ENGINE, NOT PROPS. `CombatScene` re-renders only when
 *      the *set* of enemies or bullets changes — a handful of times an
 *      encounter. Everything that moves every frame is read from
 *      `engine.state` inside `useFrame`, so a fight costs no React work.
 *
 *   2. THE LIGHTING IS FIVE LIGHTS, NOT TWELVE. A hemisphere for sky and ground
 *      bounce, a warm key that casts the only shadow map, a cool fill from
 *      behind so the far side of a soldier separates from the ground, a warm
 *      kicker thrown from the player's shoulder back down the field, a small
 *      ambient floor, and the two wall-mounted floodlights in the arena. Each
 *      one is aimed at something specific; there is no light here whose job
 *      could not be described in a sentence.
 *
 *   3. THE CAMERA NEVER MOVES ON ITS OWN. It sits behind and above the player,
 *      eases toward them as they strafe, and looks down the field. A fixed,
 *      readable camera is what lets someone type while watching a fight.
 *
 *   4. RESOLUTION ADAPTS, GEOMETRY DOES NOT. The scene's cost is dominated by
 *      how many pixels it shades, so on a machine that cannot keep up the
 *      device pixel ratio is scaled down rather than the battlefield being
 *      emptied. Art direction stays identical on every machine.
 */

const CAMERA = {
  /*
   * Framing.
   *
   * Close, low and slightly long-lensed. The rig this replaced sat 8.2 units
   * back at 5.4 high on a 55° lens; a soldier standing on the old firing line
   * at z = -8 resolved to about 60px of screen, and one still walking in from
   * the old spawn at z = -17 was a 45px speck with no readable silhouette.
   *
   * `fov` and the field layout are one decision, not two. Tightening the lens
   * alone would have blown the player up in the foreground, and moving the
   * roster closer alone would have done nothing about the magnification; the
   * pair of them puts the player at roughly a third of the stage height and a
   * hostile holding station at roughly 100px — big enough to read a helmet, a
   * weapon and a muzzle flash while you are typing.
   */
  height: 3.05,
  /** Distance behind the player's line. */
  back: 6.2,
  /** How far down the field the camera looks. */
  lookZ: -1.8,
  lookHeight: 1.5,
  /** Fraction of the player's lateral position the camera follows. */
  follow: 0.45,
  fov: 46,
} as const;

/** Eases the camera toward its target so a strafe does not snap the view. */
function CameraRig({ engine }: { engine: CombatEngine }) {
  const { camera } = useThree();
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera: cam }, delta) => {
    const s = engine.state;
    /*
     * A very small shake, and only while `cameraShake` is decaying. The old
     * build shook the camera by up to 0.3 units at random every frame, which is
     * exactly the kind of effect that makes a fight unreadable while typing.
     */
    const shake = s.cameraShake;
    const jx = shake > 0 ? (Math.random() - 0.5) * shake * 0.06 : 0;
    const jy = shake > 0 ? (Math.random() - 0.5) * shake * 0.04 : 0;

    const x = s.playerX * CAMERA.follow;
    const k = 1 - Math.pow(0.0001, delta);

    cam.position.x += (x - cam.position.x) * k + jx;
    cam.position.y += (CAMERA.height - cam.position.y) * k + jy;
    cam.position.z += (CAMERA.back + s.playerZ - cam.position.z) * k;

    look.set(s.playerX * 0.3, CAMERA.lookHeight, CAMERA.lookZ);
    cam.lookAt(look);
  });

  useEffect(() => {
    camera.position.set(0, CAMERA.height, CAMERA.back + engine.state.playerZ);
    camera.lookAt(0, CAMERA.lookHeight, CAMERA.lookZ);
  }, [camera, engine]);

  return null;
}

function Lights() {
  return (
    <>
      {/*
       * Sky/ground bounce.
       *
       * This is the light that decides whether the game is playable. A soldier's
       * shadow side, the dark grey of a blast wall and the ground all sit in a
       * narrow band of value, so the hemisphere has to put real light *into*
       * that band or the characters dissolve into the scenery. It was measured,
       * not guessed: at the old settings a mid-distance enemy resolved to roughly
       * 45px of nearly black against a near-black skyline.
       */}
      <hemisphereLight args={["#DEDEDE", "#626262", 0.85]} />

      {/* Key. The only shadow caster — one 1024 map. */}
      <directionalLight
        position={[9, 16, 6]}
        intensity={1.75}
        color="#F4F4F4"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={70}
        /*
         * Wide enough to cover every shadow the key can throw.
         *
         * A tight frustum is sharper per unit, but three.js clamps the shadow
         * lookup outside it — and ground that falls outside the map reads as a
         * hard dark band across the bottom of the frame, which looks like a bug
         * and not like shadow.
         */
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-bias={-0.0009}
        shadow-normalBias={0.03}
      />

      {/* Cool fill from behind-left, so the far side of a soldier separates
          from the ground instead of merging with it. */}
      <directionalLight position={[-11, 7, -14]} intensity={0.55} color="#C4C4C4" />

      {/*
        Warm kicker, thrown from over the player's shoulder back down the field.

        It used to sit at z = -24, *behind* the far compound wall, so it
        back-lit the one large surface the fight is framed against and left a
        flat dark band straight across the middle of the picture. From the
        player's side it does three jobs at once: it lights the inner face of
        the far wall, it catches the hostiles' fronts as they face you, and it
        is the only warm light in a scene that would otherwise be one blue-grey
        note from horizon to horizon.
      */}
      <directionalLight position={[6, 5, 11]} intensity={0.62} color="#C9C9C9" />

      {/* A soft ambient floor. Small, but it is what stops an unlit face — the
          inside of a helmet, the side of a boot — from crushing to pure black. */}
      <ambientLight intensity={0.12} color="#DADADA" />
    </>
  );
}

/**
 * Matches the mounted character's set to the engine's.
 *
 * Enemy and bullet components mount and unmount from the ids in the last
 * discrete event; their per-frame behaviour comes from `useFrame`. That split
 * is what keeps the React tree static while the fight runs.
 */
function CombatScene({ engine, enemyIds, bulletIds, targetId }: {
  engine: CombatEngine;
  enemyIds: string[];
  bulletIds: string[];
  targetId: string | null;
}) {
  /* Type and palette are read once per mount; a corpse's palette never changes. */
  const types = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of engine.state.enemies) map.set(e.id, e.type);
    return map;
  }, [engine, enemyIds]);

  return (
    <>
      <AdaptiveQuality />
      <CameraRig engine={engine} />
      <Lights />
      <Arena />
      <Player engine={engine} />
      {enemyIds.map((id) => (
        <EnemyCharacter
          key={id}
          id={id}
          type={(types.get(id) ?? "basic") as never}
          isTargeted={id === targetId}
          engine={engine}
        />
      ))}
      {bulletIds.map((id) => (
        <Bullet key={id} id={id} engine={engine} />
      ))}
    </>
  );
}

/**
 * Scales resolution to whatever the machine can actually sustain.
 *
 * This scene is fill-rate bound, not geometry bound: there are ~60 small static
 * meshes and a dozen animated ones, but every one of them is shaded per pixel
 * with four analytic lights. So when a frame budget is missed the cheap and
 * honest response is to render fewer pixels, not to strip the battlefield out
 * and change how the game looks.
 *
 * `onFallback` is the floor for hardware that is struggling from the first
 * frame: it stops trying to climb back and pins a resolution that a software
 * rasteriser or a very old integrated part can still hold.
 */
function AdaptiveQuality() {
  const setDpr = useThree((s) => s.setDpr);
  return (
    <PerformanceMonitor
      bounds={() => [45, 60]}
      flipflops={4}
      onChange={({ factor }) => setDpr(Number((0.8 + factor * 0.7).toFixed(2)))}
      onFallback={() => setDpr(0.8)}
    />
  );
}

/** Reads WebGL support once, so the page can fall back before rendering. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ??
        canvas.getContext("webgl") ??
        canvas.getContext("experimental-webgl"),
    );
  } catch {
    return false;
  }
}

interface SceneProps {
  engine: CombatEngine;
  enemyIds: string[];
  bulletIds: string[];
  targetId: string | null;
}

export function Scene({ engine, enemyIds, bulletIds, targetId }: SceneProps) {
  return (
    <Canvas
      shadows
      /* Bounded by `AdaptiveQuality`; this range is just the first guess. */
      dpr={[0.8, 1.5]}
      camera={{ position: [0, CAMERA.height, CAMERA.back], fov: CAMERA.fov, near: 0.5, far: 140 }}
      gl={{
        antialias: true,
        alpha: false,
        /* ACES keeps the floodlights from clipping to flat white while still
           letting the mid-tones stay mid — the difference between "brighter"
           and "washed out". */
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.02,
        powerPreference: "high-performance",
      }}
      /*
       * Dusk sky.
       *
       * One colour for the clear and the fog, so the skyline dissolves into the
       * horizon instead of ending at a visible line — and light enough that the
       * far buildings read as buildings rather than as holes cut in the frame.
       */
      onCreated={({ gl, scene }) => {
        gl.setClearColor(new THREE.Color("#A4A4A4"));
        scene.fog = new THREE.Fog("#A4A4A4", 30, 96);
      }}
    >
      <CombatScene
        engine={engine}
        enemyIds={enemyIds}
        bulletIds={bulletIds}
        targetId={targetId}
      />
    </Canvas>
  );
}