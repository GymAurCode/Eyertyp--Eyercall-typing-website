import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import { CAMERA } from "../game/levels";
import type { Quality } from "../game/types";
import { GameScene } from "./GameScene";
import { MenuScene } from "./MenuScene";

/*
 * Renderer setup. Different quality tiers change pixel ratio, shadow type and
 * antialiasing; the simulation never notices, because none of it is in here.
 */

function configure(gl: THREE.WebGLRenderer): void {
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.06;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  gl.setClearAlpha(1);
}

function dprFor(quality: Quality): number | [number, number] {
  if (quality === "low") return 1;
  if (quality === "medium") return [1, 1.5];
  return [1, 2];
}

export function GameCanvas({ engine, quality }: { engine: GameEngine; quality: Quality }) {
  return (
    <Canvas
      shadows={quality !== "low"}
      dpr={dprFor(quality)}
      gl={{
        antialias: quality !== "low",
        powerPreference: "high-performance",
        stencil: false,
      }}
      camera={{
        fov: CAMERA.fov,
        near: 0.1,
        far: 900,
        position: [0, CAMERA.height, engine.player.z + CAMERA.back],
      }}
      onCreated={({ gl }) => configure(gl)}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <Suspense fallback={null}>
        <GameScene engine={engine} quality={quality} />
      </Suspense>
    </Canvas>
  );
}

export function MenuCanvas({ quality }: { quality: Quality }) {
  return (
    <Canvas
      shadows={quality !== "low"}
      dpr={dprFor(quality)}
      gl={{
        antialias: quality !== "low",
        powerPreference: "high-performance",
        stencil: false,
      }}
      camera={{ fov: 34, near: 0.1, far: 80, position: [1.6, 2.1, 4.2] }}
      onCreated={({ gl }) => configure(gl)}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <Suspense fallback={null}>
        <MenuScene quality={quality} />
      </Suspense>
    </Canvas>
  );
}
