import { useCallback, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Soldier,
  applyPose,
  emptyRefs,
  setHitFlash,
  type SoldierMaterialsSet,
} from "./Soldier";
import { TargetReticle } from "./TargetReticle";
import type { CombatEngine } from "../engine";
import type { EnemyType } from "../types";

const PALETTE_FOR: Record<EnemyType, "basic" | "fast" | "heavy"> = {
  basic: "basic",
  fast: "fast",
  heavy: "heavy",
};

interface EnemyProps {
  /** Stable for the enemy's whole life, so React keeps this instance. */
  id: string;
  type: EnemyType;
  /** True for the enemy the player is currently shooting at. */
  isTargeted: boolean;
  engine: CombatEngine;
}

/**
 * One enemy.
 *
 * The only React-visible props are the enemy's identity and whether it is the
 * active target. Position, facing, gait, muzzle flash, flinch and the fall are
 * all read from the live engine state inside `useFrame`, so a dozen enemies
 * cost one render when they spawn and nothing at all while they fight.
 */
export function EnemyCharacter({ id, type, isTargeted, engine }: EnemyProps) {
  const refs = useMemo(() => emptyRefs(), []);
  const mats = useRef<SoldierMaterialsSet | null>(null);
  const stride = useRef(0);
  const lastZ = useRef(0);

  const onMaterials = useCallback((m: SoldierMaterialsSet) => {
    mats.current = m;
  }, []);

  useFrame(({ clock }) => {
    const root = refs.root;
    if (!root) return;

    const e = engine.state.enemies.find((x) => x.id === id);
    /*
     * The engine recycles a corpse once its death animation has played; React
     * may not have unmounted this yet on the first frame after that, so the
     * figure is hidden rather than left standing at zero opacity.
     */
    if (!e) {
      root.visible = false;
      return;
    }
    root.visible = true;

    root.position.set(e.x, 0, e.z);
    /*
     * Facing. The engine resolves `e.facing` toward the player every frame with
     * a smoothing step, so an enemy is always squared up to whoever is shooting
     * at it rather than facing wherever it happened to spawn.
     */
    root.rotation.y = e.facing;

    /* Gait advances with distance covered, so it stops when the enemy stops. */
    const moved = Math.abs(e.z - lastZ.current);
    lastZ.current = e.z;
    stride.current += moved * 4.6;

    applyPose(refs, {
      move: e.stance === "approach" ? 1 : 0.12,
      stride: stride.current,
      /* Shouldered while engaging, a lowered guard while still closing. */
      aim: e.stance === "engage" ? 1 : 0.35,
      recoil: e.fireFlash / 0.12,
      hurt: e.hitFlash / 0.22,
      death: e.dying ? Math.min(1, e.dyingTime / 0.95) : null,
      flash: e.fireFlash / 0.12,
      time: clock.elapsedTime,
    });

    if (mats.current) setHitFlash(mats.current, e.dying ? 0 : e.hitFlash / 0.22);
  });

  return (
    <group>
      <Soldier palette={PALETTE_FOR[type]} refs={refs} onMaterials={onMaterials} />
      {isTargeted && <TargetReticle engine={engine} enemyId={id} />}
    </group>
  );
}