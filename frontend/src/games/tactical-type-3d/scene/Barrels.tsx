import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { GameEngine } from "../game/GameEngine";

/*
 * Explosive barrels. One instanced draw for every barrel on the map; the
 * combat system flips `alive`, and the instance collapses to zero scale with a
 * flash already spawned by the effects buffer.
 */

function barrelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    shade: number,
  ) => {
    const g = geo.toNonIndexed();
    g.translate(x, y, z);
    const count = g.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g);
    geo.dispose();
  };

  add(new THREE.CylinderGeometry(0.33, 0.35, 0.9, 14, 1), 0, 0.46, 0, 1);
  add(new THREE.TorusGeometry(0.335, 0.026, 5, 16), 0, 0.13, 0, 0.5);
  add(new THREE.TorusGeometry(0.335, 0.026, 5, 16), 0, 0.79, 0, 0.5);
  add(new THREE.TorusGeometry(0.342, 0.014, 4, 16), 0, 0.44, 0, 0.66);
  add(new THREE.CylinderGeometry(0.295, 0.295, 0.035, 14), 0, 0.925, 0, 0.42);
  add(new THREE.BoxGeometry(0.2, 0.2, 0.04), 0, 0.5, 0.335, 0.82);
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

const RED = new THREE.Color("#4B4B4B");
const FUEL = new THREE.Color("#929292");
const BURNT = new THREE.Color("#1C1B18");

export function Barrels({ engine }: { engine: GameEngine }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => barrelGeometry(), []);
  const sig = useRef("");
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => () => geo.dispose(), [geo]);

  useEffect(() => {
    const inst = mesh.current;
    if (!inst) return;
    engine.barrels.forEach((barrel, i) => {
      inst.setColorAt(i, barrel.kind === "fuel" ? FUEL : RED);
    });
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }, [engine]);

  useFrame(() => {
    const inst = mesh.current;
    if (!inst) return;
    let next = "";
    for (const barrel of engine.barrels) next += barrel.alive ? "1" : "0";
    if (next === sig.current) return;
    sig.current = next;

    engine.barrels.forEach((barrel, i) => {
      dummy.position.set(barrel.x, barrel.y, barrel.z);
      dummy.rotation.set(0, (barrel.id * 1.7) % Math.PI, 0);
      dummy.scale.setScalar(barrel.alive ? 1 : 0.001);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, barrel.alive ? (barrel.kind === "fuel" ? FUEL : RED) : BURNT);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[geo, undefined, Math.max(1, engine.barrels.length)]}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <meshStandardMaterial
        vertexColors
        roughness={0.62}
        metalness={0.35}
        emissive="#0F0F0F"
        emissiveIntensity={0.35}
      />
    </instancedMesh>
  );
}
