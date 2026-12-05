import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LevelDef, Quality } from "../game/types";
import { groundTexture, roadTexture } from "./textures";

/*
 * The ground the level stands on: a textured field, the carriageway, gravel
 * shoulders, lane paint, kilometre posts and faint tyre scuffs. Everything is
 * static and merged where possible, so the entire floor costs five draw calls.
 */

const WIDTH = 300;
const Z_NEAR = 90;
const Z_FAR = -610;
const DEPTH = Z_NEAR - Z_FAR;
const CENTER_Z = (Z_NEAR + Z_FAR) / 2;
const ROAD = 12.6;

function cloneTiled(base: THREE.Texture, x: number, y: number): THREE.Texture {
  const tex = base.clone();
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(x, y);
  tex.anisotropy = 8;
  return tex;
}

function paintGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (w: number, d: number, x: number, z: number) => {
    const g = new THREE.BoxGeometry(w, 0.02, d);
    g.translate(x, 0, z);
    parts.push(g);
  };
  /* Solid edge lines. */
  add(0.13, DEPTH, -ROAD / 2 + 0.5, CENTER_Z);
  add(0.13, DEPTH, ROAD / 2 - 0.5, CENTER_Z);
  /* Centre dashes. */
  for (let z = Z_NEAR; z > Z_FAR; z -= 9) {
    add(0.16, 3.4, 0, z);
  }
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function postGeometry(theme: { uiAccent: string }): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const white = new THREE.Color("#D2D2D2");
  const accent = new THREE.Color(theme.uiAccent);
  const add = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    const count = g.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  for (let z = 20; z > Z_FAR; z -= 34) {
    for (const side of [-1, 1]) {
      const x = side * (ROAD / 2 + 0.42);
      add(0.09, 0.82, 0.09, x, 0.41, z, white);
      add(0.1, 0.12, 0.05, x, 0.62, z + 0.05, accent);
    }
  }
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function Terrain({ level, quality }: { level: LevelDef; quality: Quality }) {
  const theme = level.theme;

  const groundTex = useMemo(
    () => cloneTiled(groundTexture(theme.ground, theme.groundColor, theme.groundAccent, quality), 22, 46),
    [theme.ground, theme.groundColor, theme.groundAccent, quality],
  );
  const roadTex = useMemo(
    () => cloneTiled(roadTexture(theme.roadColor, quality), 2, 60),
    [theme.roadColor, quality],
  );
  const shoulderTex = useMemo(
    () =>
      cloneTiled(
        roadTexture(theme.shoulderColor, quality),
        1.5,
        70,
      ),
    [theme.shoulderColor, quality],
  );
  const paint = useMemo(() => paintGeometry(), []);
  const posts = useMemo(() => postGeometry(theme), [theme]);

  useEffect(
    () => () => {
      groundTex.dispose();
      roadTex.dispose();
      shoulderTex.dispose();
    },
    [groundTex, roadTex, shoulderTex],
  );
  useEffect(() => () => paint.dispose(), [paint]);
  useEffect(() => () => posts.dispose(), [posts]);

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.04, CENTER_Z]}
        receiveShadow
      >
        <planeGeometry args={[WIDTH, DEPTH]} />
        <meshStandardMaterial map={groundTex} roughness={0.97} metalness={0} color="#E6E6E6" />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, CENTER_Z]} receiveShadow>
        <planeGeometry args={[ROAD, DEPTH]} />
        <meshStandardMaterial map={roadTex} roughness={0.88} metalness={0.04} color="#DCDCDC" />
      </mesh>

      {[-1, 1].map((side) => (
        <mesh
          key={side}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[side * (ROAD / 2 + 1.55), -0.015, CENTER_Z]}
          receiveShadow
        >
          <planeGeometry args={[3.1, DEPTH]} />
          <meshStandardMaterial map={shoulderTex} roughness={1} metalness={0} color="#CFCFCF" />
        </mesh>
      ))}

      <mesh geometry={paint} position={[0, 0.018, 0]} receiveShadow>
        <meshStandardMaterial color="#C7C7C7" roughness={0.82} metalness={0.02} />
      </mesh>

      <mesh geometry={posts} position={[0, 0.02, 0]} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.7} metalness={0.05} />
      </mesh>
    </group>
  );
}
