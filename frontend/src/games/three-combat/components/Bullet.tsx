import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { CombatEngine } from "../engine";

/**
 * One round in flight.
 *
 * A stretched, additive tracer rather than a glowing sphere. A sphere reads as
 * "something is here"; a tracer reads as "something went from the muzzle to
 * there", which is the information the player actually needs — and it stays
 * readable against a bright ground where a bloom-heavy sprite would not.
 *
 * Position comes from the live engine state, so bullets never lag a frame
 * behind the hits that caused them.
 *
 * EVERYTHING BELOW IS SHARED, AND NOTHING IN `useFrame` ALLOCATES. A tracer is
 * the highest-churn object in the game — one mounts and unmounts every time a
 * round is fired or spent, and several are alive at once — so building a
 * geometry and a material per round leaked two GPU objects per shot and cost a
 * collection every frame. Two materials and one geometry for the whole game.
 */

const PLAYER_COLOR = new THREE.Color("#DBDBDB");
const ENEMY_COLOR = new THREE.Color("#A1A1A1");

const TRACER = new THREE.CapsuleGeometry(0.026, 1, 2, 6);

const playerTracer = new THREE.MeshBasicMaterial({
  color: PLAYER_COLOR,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const enemyTracer = new THREE.MeshBasicMaterial({
  color: ENEMY_COLOR,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

/* Scratch objects. A tracer is drawn dozens of times a second; `new Vector3`
   inside the frame callback is the kind of garbage that shows up as periodic
   hitches exactly when the player is typing fastest. */
const DIR = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface BulletProps {
  id: string;
  engine: CombatEngine;
}

export function Bullet({ id, engine }: BulletProps) {
  const group = useRef<THREE.Group>(null);
  const core = useRef<THREE.Mesh>(null);

  useFrame(({ camera }) => {
    const b = engine.state.bullets.find((x) => x.id === id);
    const g = group.current;
    if (!b || !g) {
      if (g) g.visible = false;
      return;
    }
    g.visible = true;

    const x = b.fromX + (b.toX - b.fromX) * b.t;
    const y = b.fromY + (b.toY - b.fromY) * b.t;
    const z = b.fromZ + (b.toZ - b.fromZ) * b.t;
    g.position.set(x, y, z);

    /*
     * Orient the capsule down the flight path and look at the camera so the
     * tracer always presents its width. Without the billboard a tracer viewed
     * end-on disappears for a frame.
     */
    DIR.set(b.toX - b.fromX, b.toY - b.fromY, b.toZ - b.fromZ).normalize();
    g.quaternion.setFromUnitVectors(UP, DIR);
    g.lookAt(camera.position);
    g.rotateX(Math.PI / 2);

    const mesh = core.current;
    if (mesh) {
      /* Enemy rounds read as incoming because they are shorter and warmer. */
      mesh.material = b.isPlayer ? playerTracer : enemyTracer;
      mesh.scale.set(b.isPlayer ? 1 : 0.8, b.isPlayer ? 1 : 0.7, 1);
    }
  });

  return (
    <group ref={group}>
      <mesh ref={core} geometry={TRACER} material={playerTracer} />
    </group>
  );
}