import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Theme } from "../game/types";

/*
 * A camera-locked sky dome. Gradient, sun or moon disc, glow and (at night) a
 * star field are all in one fragment shader, so the sky costs a single draw and
 * no texture. The dome follows the camera so it can stay small.
 */

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  uniform float night;
  uniform float time;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y * 1.25 + 0.1, 0.0, 1.0);
    vec3 color = mix(horizonColor, topColor, pow(h, 0.62));

    /* Broad horizon haze. */
    float haze = pow(1.0 - clamp(dir.y * 2.4 + 0.2, 0.0, 1.0), 3.0);
    color = mix(color, horizonColor, haze * 0.4);

    /* Sun / moon. */
    float sd = clamp(dot(dir, normalize(sunDir)), 0.0, 1.0);
    color += sunColor * pow(sd, 340.0) * (1.4 + night * 0.6);
    color += sunColor * pow(sd, 9.0) * (0.1 + night * 0.06);

    /* Stars only above the horizon at night. */
    if (night > 0.01 && dir.y > -0.02) {
      vec2 grid = dir.xz / max(dir.y + 0.28, 0.05);
      vec2 cell = floor(grid * 90.0);
      float star = step(0.9975, hash21(cell));
      float twinkle = 0.55 + 0.45 * sin(time * 1.7 + hash21(cell + 7.1) * 40.0);
      color += vec3(0.7, 0.82, 1.0) * star * twinkle * night * clamp(dir.y * 3.0, 0.0, 1.0);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

function nightAmount(theme: Theme): number {
  switch (theme.weather) {
    case "night":
      return 1;
    case "dusk":
      return 0.35;
    case "storm":
      return 0.55;
    default:
      return 0;
  }
}

export function SkyDome({ theme }: { theme: Theme }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const uniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(theme.skyTop) },
      horizonColor: { value: new THREE.Color(theme.skyHorizon) },
      sunColor: { value: new THREE.Color(theme.sunColor) },
      sunDir: {
        value: new THREE.Vector3(...theme.sunPosition).normalize(),
      },
      night: { value: nightAmount(theme) },
      time: { value: 0 },
    }),
    [theme],
  );

  useEffect(() => {
    uniforms.topColor.value.set(theme.skyTop);
    uniforms.horizonColor.value.set(theme.skyHorizon);
    uniforms.sunColor.value.set(theme.sunColor);
    uniforms.sunDir.value.set(...theme.sunPosition).normalize();
    uniforms.night.value = nightAmount(theme);
  }, [theme, uniforms]);

  useFrame((state) => {
    uniforms.time.value = state.clock.elapsedTime;
    if (mesh.current) mesh.current.position.copy(camera.position);
  });

  return (
    <mesh ref={mesh} renderOrder={-100} frustumCulled={false}>
      <sphereGeometry args={[420, 32, 20]} />
      <shaderMaterial
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
