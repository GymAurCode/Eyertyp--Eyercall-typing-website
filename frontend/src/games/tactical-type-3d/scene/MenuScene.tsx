import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Quality } from "../game/types";
import { MenuSoldier } from "./Soldiers";
import { softTexture } from "./textures";

/*
 * The menu diorama. A single operator under a scanning hologram, lit like a
 * briefing table. It reuses the exact same rig as gameplay, so the character the
 * player sees on the title screen is the one they will control.
 */

const ACCENT = "#6BDDD0";

function MenuLights() {
  return (
    <>
      <hemisphereLight args={["#43C0B1", "#0E0E0E", 0.5]} />
      <directionalLight
        position={[3.4, 5.6, 4.2]}
        intensity={2.3}
        color="#E4E4E4"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={6}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0006}
      />
      <directionalLight position={[-4.2, 3.2, -3.4]} intensity={2.6} color={ACCENT} />
      <pointLight position={[0, 1.2, 3.6]} intensity={5} distance={12} color="#43C0B1" />
    </>
  );
}

function Hologram({ accent }: { accent: string }) {
  const rings = useRef<THREE.Group>(null);
  const scan = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (rings.current) {
      rings.current.rotation.z = t * 0.12;
      rings.current.children.forEach((child, i) => {
        child.rotation.x = Math.PI / 2 + Math.sin(t * 0.4 + i) * 0.06;
        child.rotation.y = t * (i % 2 === 0 ? 0.18 : -0.14);
      });
    }
    if (scan.current) {
      const y = ((t * 0.55) % 2.8) - 0.3;
      scan.current.position.y = y;
      const mat = scan.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.22 * (1 - Math.abs(y - 1.1) / 1.8);
    }
  });

  return (
    <group ref={rings} position={[0, 1.15, -2.2]}>
      <mesh>
        <torusGeometry args={[2.5, 0.008, 6, 96]} />
        <meshBasicMaterial color={accent} transparent opacity={0.4} toneMapped={false} />
      </mesh>
      <mesh>
        <torusGeometry args={[1.95, 0.014, 6, 96]} />
        <meshBasicMaterial color={accent} transparent opacity={0.26} toneMapped={false} />
      </mesh>
      <mesh>
        <torusGeometry args={[3.15, 0.006, 6, 96]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.12} toneMapped={false} />
      </mesh>
      <mesh ref={scan} rotation={[0, 0, 0]}>
        <circleGeometry args={[2.5, 64]} />
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={0.2}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function Dust() {
  const group = useRef<THREE.Group>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i += 1) {
      arr[i * 3] = (Math.random() - 0.5) * 11;
      arr[i * 3 + 1] = Math.random() * 4.5;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 11;
    }
    return arr;
  }, []);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  const texture = useMemo(() => softTexture(), []);

  useFrame((state) => {
    if (!group.current) return;
    group.current.rotation.y = state.clock.elapsedTime * 0.03;
    group.current.position.y = Math.sin(state.clock.elapsedTime * 0.25) * 0.06;
  });

  return (
    <group ref={group}>
      <points geometry={geometry} frustumCulled={false}>
        <pointsMaterial
          map={texture}
          color={ACCENT}
          size={0.045}
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>
    </group>
  );
}

function OrbitCamera() {
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const angle = 0.28 + Math.sin(t * 0.14) * 0.42 + state.pointer.x * 0.16;
    const radius = 4.5 - state.pointer.y * 0.16;
    state.camera.position.set(
      Math.sin(angle) * radius,
      2.0 + Math.sin(t * 0.22) * 0.08,
      Math.cos(angle) * radius,
    );
    state.camera.lookAt(0, 1.08, 0);
  });
  return null;
}

export function MenuScene({ quality }: { quality: Quality }) {
  return (
    <>
      <color attach="background" args={["#050506"]} />
      <fogExp2 attach="fog" args={["#050506", 0.04]} />
      <MenuLights />
      <OrbitCamera />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[12, 64]} />
        <meshStandardMaterial color="#0A0A0C" roughness={0.95} metalness={0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.012, 0]}>
        <ringGeometry args={[1.95, 1.98, 96]} />
        <meshBasicMaterial color={ACCENT} transparent opacity={0.22} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.012, 0]}>
        <ringGeometry args={[2.75, 2.77, 96]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.08} toneMapped={false} />
      </mesh>

      <MenuSoldier quality={quality} />
      <Hologram accent={ACCENT} />
      <Dust />
    </>
  );
}
