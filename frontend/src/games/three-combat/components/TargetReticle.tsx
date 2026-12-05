import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { CombatEngine } from "../engine";

/**
 * The active target's marker.
 *
 * Four corner brackets and a health bar, parented to the enemy rather than
 * drawn in the HUD. That placement is the point: it cannot drift over the
 * typing panel, cannot end up pointing at the wrong enemy when the camera
 * moves, and answers "who am I shooting" inside the 3D scene instead of with
 * an arrow floating in screen space.
 *
 * The health bar is the hit confirmation the brief asks for — rounds land, the
 * bar shortens, and the enemy it belongs to is the one you are aiming at.
 *
 * The materials are module-level and shared. They are constant, so building
 * them per enemy meant three GPU objects per hostile for no benefit, and the
 * target marker moves between enemies every time the closest one dies.
 */

const BRACKET = new THREE.PlaneGeometry(1, 1);

const BRACKET_MAT = new THREE.MeshBasicMaterial({
  color: "#D3D3D3",
  transparent: true,
  opacity: 0.92,
});

const TRACK_MAT = new THREE.MeshBasicMaterial({
  color: "#151515",
  transparent: true,
  opacity: 0.8,
});

const FILL_MAT = new THREE.MeshBasicMaterial({
  color: "#D3D3D3",
  transparent: true,
  opacity: 0.95,
});

/** Half-width, half-height, and which corner: [x, y, sx, sy]. */
const CORNERS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.44, 0.3, -1, 1],
  [0.44, 0.3, 1, 1],
  [-0.44, -0.3, -1, -1],
  [0.44, -0.3, 1, -1],
];

interface TargetReticleProps {
  engine: CombatEngine;
  enemyId: string;
}

export function TargetReticle({ engine, enemyId }: TargetReticleProps) {
  const face = useRef<THREE.Group>(null);
  const fill = useRef<THREE.Mesh>(null);
  const follow = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    // Billboard toward the camera so the brackets read from any angle.
    face.current?.lookAt(camera.position);

    /*
     * The marker is a sibling of the figure, not a child, so it reads the
     * enemy's live position rather than whatever React last rendered.
     */
    const e = engine.state.enemies.find((x) => x.id === enemyId);
    const group = follow.current;
    if (!e || !group) {
      if (group) group.visible = false;
      return;
    }
    group.visible = !e.dying;
    group.position.set(e.x, 2.05, e.z);

    /*
     * The bar shortens from the left, anchored at the same left edge, so a hit
     * reads as the bar being eaten rather than as a bar sliding about.
     */
    const ratio = Math.max(0, e.hp / e.maxHp);
    const width = 0.78 * ratio;
    if (fill.current) {
      fill.current.scale.x = Math.max(0.001, width);
      fill.current.position.x = -0.39 + width / 2;
    }
  });

  return (
    <group ref={follow}>
      <group ref={face}>
        {CORNERS.map(([x, y, sx, sy], i) => (
          <group key={i} position={[x, y, 0]} scale={[sx, sy, 1]}>
            {/* Horizontal arm of the corner. */}
            <mesh
              geometry={BRACKET}
              material={BRACKET_MAT}
              position={[0.09, 0, 0]}
              scale={[0.18, 0.028, 1]}
            />
            {/* Vertical arm. */}
            <mesh
              geometry={BRACKET}
              material={BRACKET_MAT}
              position={[0, -0.085, 0]}
              scale={[0.028, 0.17, 1]}
            />
          </group>
        ))}
      </group>

      {/* Health: a hairline track with a fill anchored to its left edge. */}
      <mesh geometry={BRACKET} material={TRACK_MAT} position={[0, -0.5, 0]} scale={[0.82, 0.07, 1]} />
      <mesh
        ref={fill}
        geometry={BRACKET}
        material={FILL_MAT}
        position={[-0.39, -0.5, 0.002]}
        scale={[0.78, 0.035, 1]}
      />
    </group>
  );
}