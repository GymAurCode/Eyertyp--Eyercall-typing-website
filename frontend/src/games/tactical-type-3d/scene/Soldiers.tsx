import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import { ENEMY_ARCHETYPES, PLAYER_CAMO } from "../game/levels";
import type { EnemyKind, Quality } from "../game/types";
import { createSoldier, type SoldierHandle } from "./soldierRig";
import { flashTexture } from "./textures";

export const OPERATOR_URL = "/games/tactical-type-3d/operator.glb";
export const ANIMATIONS_URL = "/games/tactical-type-3d/animations.glb";

/* Kick the downloads off as soon as the route chunk is parsed, so the menu
   diorama is the only thing that ever waits on them. */
useGLTF.preload(OPERATOR_URL);
useGLTF.preload(ANIMATIONS_URL);

function useSoldierHandle(
  group: RefObject<THREE.Group>,
  build: (model: THREE.Object3D, clips: THREE.AnimationClip[]) => SoldierHandle,
  deps: unknown[],
): MutableRefObject<SoldierHandle | null> {
  const { scene } = useGLTF(OPERATOR_URL);
  const anim = useGLTF(ANIMATIONS_URL);
  const handleRef = useRef<SoldierHandle | null>(null);
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    if (!group.current) return;
    const handle = buildRef.current(scene, anim.animations);
    handleRef.current = handle;
    group.current.add(handle.root);
    return () => {
      handle.dispose();
      if (handleRef.current === handle) handleRef.current = null;
    };
    // The primitive dependency list is intentional; `scene` and `anim` never
    // change between mounts, and `build` reads fresh props through buildRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, anim, ...deps]);

  return handleRef;
}

const PLAYER_FLASH = flashTexture();

export function PlayerSoldier({ engine, quality }: { engine: GameEngine; quality: Quality }) {
  const group = useRef<THREE.Group>(null);
  const handle = useSoldierHandle(
    group,
    (model, clips) =>
      createSoldier(
        model,
        clips,
        {
          isPlayer: true,
          gear: "operator",
          camo: PLAYER_CAMO,
          accent: "#6BDDD0",
          visor: "#6BDDD0",
          weapon: "carbine",
          quality,
        },
        PLAYER_FLASH,
      ),
    [quality],
  );

  useFrame((_, delta) => {
    const h = handle.current;
    if (!h) return;
    h.setPlayer(engine.player, engine.typing.lockedId !== null, Math.min(delta, 0.05));
  });

  return <group ref={group} />;
}

function EnemySoldier({
  engine,
  id,
  kind,
  quality,
}: {
  engine: GameEngine;
  id: number;
  kind: EnemyKind;
  quality: Quality;
}) {
  const group = useRef<THREE.Group>(null);
  const arch = ENEMY_ARCHETYPES[kind];
  const handle = useSoldierHandle(
    group,
    (model, clips) =>
      createSoldier(
        model,
        clips,
        {
          isPlayer: false,
          gear: arch.gear,
          camo: arch.camo,
          accent: arch.accent,
          visor: arch.visor,
          weapon: arch.weapon,
          quality,
        },
        PLAYER_FLASH,
      ),
    [arch.gear, arch.camo, arch.accent, arch.visor, arch.weapon, quality],
  );

  useFrame((_, delta) => {
    const h = handle.current;
    if (!h) return;
    const enemy = engine.enemyById(id);
    if (!enemy) {
      h.root.visible = false;
      return;
    }
    h.root.visible = true;
    h.setEnemy(enemy, Math.min(delta, 0.05));
  });

  return <group ref={group} />;
}

/**
 * One mounted soldier per live enemy, keyed by engine id.
 *
 * React only re-renders when the *set* of ids changes — a few times per wave.
 * The per-frame transform and animation stay inside each soldier's useFrame,
 * so adding a fifth enemy does not make the HUD or the typing input rerender.
 */
export function EnemySoldiers({ engine, quality }: { engine: GameEngine; quality: Quality }) {
  const [ids, setIds] = useState<number[]>([]);
  const signature = useRef("");

  useFrame(() => {
    let sig = "";
    for (const enemy of engine.enemies) sig += `${enemy.id},`;
    if (sig === signature.current) return;
    signature.current = sig;
    setIds(engine.enemies.map((enemy) => enemy.id));
  });

  return (
    <>
      {ids.map((id) => {
        const enemy = engine.enemyById(id);
        if (!enemy) return null;
        return (
          <EnemySoldier key={id} id={id} kind={enemy.kind} engine={engine} quality={quality} />
        );
      })}
    </>
  );
}

/** The menu diorama's operator: same rig, no simulation. */
export function MenuSoldier({
  quality,
  position = [0, 0, 0],
}: {
  quality: Quality;
  position?: [number, number, number];
}) {
  const group = useRef<THREE.Group>(null);
  const handle = useSoldierHandle(
    group,
    (model, clips) =>
      createSoldier(
        model,
        clips,
        {
          isPlayer: true,
          gear: "operator",
          camo: PLAYER_CAMO,
          accent: "#6BDDD0",
          visor: "#6BDDD0",
          weapon: "carbine",
          quality,
        },
        PLAYER_FLASH,
      ),
    [quality],
  );

  useFrame((state, delta) => {
    handle.current?.setMenuPose(state.clock.elapsedTime, Math.min(delta, 0.05));
  });

  return (
    <group ref={group} position={position}>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.45, 40]} />
        <meshStandardMaterial color="#141414" roughness={0.92} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.4, 48]} />
        <meshBasicMaterial color="#6BDDD0" transparent opacity={0.32} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
