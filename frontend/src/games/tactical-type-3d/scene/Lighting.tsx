import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import type { Quality, Theme } from "../game/types";

/*
 * Sun and sky light. The shadow camera is small and follows the runner, so a
 * 460 m map still gets crisp contact shadows without a giant shadow atlas.
 */
export function Lighting({
  engine,
  theme,
  quality,
}: {
  engine: GameEngine;
  theme: Theme;
  quality: Quality;
}) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const dir = useMemo(() => new THREE.Vector3(...theme.sunPosition).normalize(), [theme]);
  const shadowSize = quality === "low" ? 1024 : 2048;
  const shadows = quality !== "low";

  useFrame(() => {
    const p = engine.player;
    const light = sun.current;
    if (light) {
      light.position.set(p.x + dir.x * 72, dir.y * 72, p.z + dir.z * 72);
      target.position.set(p.x, 0, p.z - 14);
    }
    if (rim.current) {
      rim.current.position.set(p.x - dir.x * 40, 26, p.z - dir.z * 40 + 18);
    }
  });

  return (
    <>
      <hemisphereLight
        args={[theme.hemiSky, theme.hemiGround, theme.hemiIntensity]}
      />
      <ambientLight intensity={theme.weather === "night" ? 0.14 : 0.06} color={theme.hemiSky} />
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        color={theme.sunColor}
        intensity={theme.sunIntensity * 0.86}
        castShadow={shadows}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={30}
        shadow-camera-bottom={-22}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-bias={-0.00045}
        shadow-normalBias={0.035}
      />
      <directionalLight
        ref={rim}
        color={theme.hemiSky}
        intensity={theme.weather === "night" ? 0.5 : 0.28}
      />
    </>
  );
}
