import { useCallback, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Soldier,
  applyPose,
  emptyRefs,
  setHitFlash,
  type SoldierMaterialsSet,
} from "./Soldier";
import type { CombatEngine } from "../engine";

/**
 * The player's soldier.
 *
 * Reads its pose from the live engine state inside `useFrame`, so aiming, recoil
 * and the flinch all run at frame rate without React being involved. The
 * component re-renders only if the engine instance itself changes.
 */
export function Player({ engine }: { engine: CombatEngine }) {
  const refs = useMemo(() => emptyRefs(), []);
  const mats = useRef<SoldierMaterialsSet | null>(null);
  const lastX = useRef(0);
  const stride = useRef(0);

  const onMaterials = useCallback((m: SoldierMaterialsSet) => {
    mats.current = m;
  }, []);

  useFrame(({ clock }, delta) => {
    const s = engine.state;
    const root = refs.root;
    if (!root) return;

    /*
     * Facing.
     *
     * The engine has already resolved `playerFacing` toward the active target
     * with a turn-rate limit, so this component only applies it.
     */
    root.position.set(s.playerX, 0, s.playerZ);
    root.rotation.y = s.playerFacing;

    /*
     * Stride, derived from how far the feet actually travelled.
     *
     * A cycle driven by a free-running timer would keep marching on the spot
     * while the player stands still; this one stops when the player does.
     */
    const moved = Math.abs(s.playerX - lastX.current);
    lastX.current = s.playerX;
    const speed = Math.min(1, moved / Math.max(delta, 1e-4) / 2.2);
    stride.current += moved * 5.4;

    applyPose(refs, {
      move: speed,
      stride: stride.current,
      /* Always shouldered: the player is aiming at whatever is closest, and
         the weapon should read that way even between keystrokes. */
      aim: 1,
      recoil: s.playerRecoil / 0.18,
      hurt: s.playerHurt / 0.3,
      death: null,
      flash: s.playerRecoil / 0.18,
      time: clock.elapsedTime,
    });

    if (mats.current) setHitFlash(mats.current, s.playerHurt / 0.3);
  });

  return <Soldier palette="player" refs={refs} onMaterials={onMaterials} />;
}