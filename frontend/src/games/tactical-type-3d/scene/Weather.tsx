import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Quality, Theme } from "../game/types";
import { softTexture } from "./textures";

/*
 * Ambient weather: drifting motes, sandstorm haze, driving rain, fireflies and
 * lightning. Everything lives in camera-relative wrapping volumes, so density
 * stays constant however far the runner travels.
 */

const MOTE_VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  varying float vAlpha;
  void main() {
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (420.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const MOTE_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D map;
  uniform vec3 tint;
  varying float vAlpha;
  void main() {
    float a = texture2D(map, gl_PointCoord).a;
    gl_FragColor = vec4(tint, a * vAlpha);
  }
`;

interface MotesProps {
  count: number;
  color: string;
  size: number;
  opacity: number;
  speed: number;
  wind: [number, number];
  spread: [number, number, number];
  additive?: boolean;
}

function Motes({ count, color, size, opacity, speed, wind, spread, additive }: MotesProps) {
  const { camera } = useThree();
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = (Math.random() - 0.5) * spread[0];
      arr[i * 3 + 1] = Math.random() * spread[1];
      arr[i * 3 + 2] = (Math.random() - 0.5) * spread[2];
    }
    return arr;
  }, [count, spread]);
  const seeds = useMemo(() => {
    const arr = new Float32Array(count);
    for (let i = 0; i < count; i += 1) arr[i] = Math.random() * Math.PI * 2;
    return arr;
  }, [count]);
  const texture = useMemo(() => softTexture(), []);
  const uniforms = useMemo(
    () => ({
      map: { value: texture },
      tint: { value: new THREE.Color(color) },
    }),
    [texture, color],
  );

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      sizes[i] = size * (0.5 + Math.random());
      alphas[i] = opacity * (0.35 + Math.random() * 0.65);
    }
    g.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("alpha", new THREE.BufferAttribute(alphas, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    return g;
  }, [count, positions, size, opacity]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = performance.now() * 0.001;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      const phase = seeds[i];
      positions[i3] += (wind[0] + Math.sin(t * 0.7 + phase) * 0.35) * dt;
      positions[i3 + 1] += (Math.cos(t * 0.9 + phase) * 0.25 - speed) * dt;
      positions[i3 + 2] += (wind[1] + Math.cos(t * 0.5 + phase) * 0.3) * dt;

      const rx = positions[i3] - cx;
      const ry = positions[i3 + 1] - cy;
      const rz = positions[i3 + 2] - cz;
      if (rx > spread[0] / 2) positions[i3] -= spread[0];
      else if (rx < -spread[0] / 2) positions[i3] += spread[0];
      if (ry > spread[1]) positions[i3 + 1] -= spread[1];
      else if (ry < -spread[1] * 0.35) positions[i3 + 1] += spread[1];
      if (rz > spread[2] / 2) positions[i3 + 2] -= spread[2];
      else if (rz < -spread[2] / 2) positions[i3 + 2] += spread[2];
    }
    geometry.getAttribute("position").needsUpdate = true;
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={MOTE_VERT}
        fragmentShader={MOTE_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending}
        toneMapped={false}
      />
    </points>
  );
}

function Rain({ quality }: { quality: Quality }) {
  const { camera } = useThree();
  const count = quality === "low" ? 420 : quality === "medium" ? 900 : 1500;
  const data = useMemo(() => {
    const drops = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      drops[i * 4] = (Math.random() - 0.5) * 70;
      drops[i * 4 + 1] = Math.random() * 26;
      drops[i * 4 + 2] = (Math.random() - 0.5) * 90;
      drops[i * 4 + 3] = 0.7 + Math.random() * 1.1;
    }
    return drops;
  }, [count]);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    return g;
  }, [count]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const cx = camera.position.x;
    const cz = camera.position.z;
    const cy = camera.position.y;
    for (let i = 0; i < count; i += 1) {
      const i4 = i * 4;
      data[i4] += 9.5 * dt;
      data[i4 + 1] -= (32 + data[i4 + 3] * 9) * dt;
      data[i4 + 2] += 2.2 * dt;
      if (data[i4] > 35) data[i4] -= 70;
      if (data[i4 + 1] < -2) {
        data[i4 + 1] += 28;
        data[i4] = (Math.random() - 0.5) * 70;
        data[i4 + 2] = (Math.random() - 0.5) * 90;
      }
      if (data[i4 + 2] > 45) data[i4 + 2] -= 90;

      const x = cx + data[i4];
      const y = data[i4 + 1] + Math.max(0, cy - 3);
      const z = cz + data[i4 + 2];
      const len = 0.9 + data[i4 + 3];
      const i6 = i * 6;
      arr[i6] = x;
      arr[i6 + 1] = y;
      arr[i6 + 2] = z;
      arr[i6 + 3] = x - 0.18 * len;
      arr[i6 + 4] = y + len * 1.6;
      arr[i6 + 5] = z - 0.06 * len;
    }
    attr.needsUpdate = true;
  });

  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial
        color="#6BDDD0"
        transparent
        opacity={0.34}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </lineSegments>
  );
}

function Lightning() {
  const light = useRef<THREE.AmbientLight>(null);
  const next = useRef(3.5);
  const flash = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    next.current -= dt;
    if (next.current <= 0) {
      flash.current = 1;
      next.current = 5 + Math.random() * 7;
    }
    flash.current = Math.max(0, flash.current - dt * 5.5);
    if (light.current) {
      light.current.intensity =
        flash.current > 0.55 ? flash.current * 2.4 : flash.current * 0.9;
    }
  });

  return <ambientLight ref={light} color="#E3E3E3" intensity={0} />;
}

export function Weather({ theme, quality }: { theme: Theme; quality: Quality }) {
  const density = quality === "low" ? 0.5 : quality === "medium" ? 0.75 : 1;
  const mode = theme.weather;

  if (mode === "storm") {
    return (
      <>
        <Rain quality={quality} />
        <Motes
          key="storm-dust"
          count={Math.round(theme.dustCount * 0.55 * density)}
          color={theme.dustColor}
          size={0.42}
          opacity={0.32}
          speed={0.2}
          wind={[10, 2]}
          spread={[60, 20, 80]}
        />
        <Lightning />
      </>
    );
  }

  if (mode === "dust") {
    return (
      <>
        <Motes
          key="sand"
          count={Math.round(theme.dustCount * density)}
          color={theme.dustColor}
          size={0.5}
          opacity={0.4}
          speed={-0.15}
          wind={[6.5, 1.5]}
          spread={[65, 18, 85]}
        />
        <Motes
          key="sand-near"
          count={Math.round(22 * density)}
          color="#D5D5D5"
          size={0.7}
          opacity={0.18}
          speed={-0.4}
          wind={[11, 3]}
          spread={[26, 8, 40]}
          additive
        />
      </>
    );
  }

  if (mode === "night") {
    return (
      <>
        <Motes
          key="motes"
          count={Math.round(theme.dustCount * density)}
          color={theme.dustColor}
          size={0.32}
          opacity={0.28}
          speed={-0.05}
          wind={[0.5, 0.4]}
          spread={[46, 14, 62]}
        />
        <Motes
          key="fireflies"
          count={Math.round(26 * density)}
          color="#6BDDD0"
          size={0.22}
          opacity={0.7}
          speed={-0.12}
          wind={[0.6, 0.8]}
          spread={[24, 6, 34]}
          additive
        />
      </>
    );
  }

  if (mode === "dusk") {
    return (
      <Motes
        key="embers"
        count={Math.round(theme.dustCount * density)}
        color={theme.dustColor}
        size={0.3}
        opacity={0.3}
        speed={-0.08}
        wind={[1.4, 0.6]}
        spread={[50, 16, 70]}
        additive
      />
    );
  }

  return (
    <Motes
      key="pollen"
      count={Math.round(theme.dustCount * 0.7 * density)}
      color={theme.dustColor}
      size={0.24}
      opacity={0.24}
      speed={-0.06}
      wind={[1.1, 0.3]}
      spread={[44, 12, 56]}
    />
  );
}
