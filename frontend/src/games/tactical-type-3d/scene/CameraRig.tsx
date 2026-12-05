import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import { CAMERA } from "../game/levels";
import { useTacticalStore } from "../state/useTacticalStore";
import { runtimeView } from "./runtimeView";

/*
 * Over-the-shoulder chase camera. The body sits off centre, the look target is
 * far down the lane, and both are critically damped rather than rigidly
 * attached. Shake comes from the simulation (damage, recoil, explosions), so
 * disabling it in settings really disables all of it.
 */
export function CameraRig({ engine }: { engine: GameEngine }) {
  const { camera } = useThree();
  const view = camera as THREE.PerspectiveCamera;
  const pos = useRef(new THREE.Vector3(engine.player.x, CAMERA.height, engine.player.z + CAMERA.back));
  const look = useRef(
    new THREE.Vector3(engine.player.x, CAMERA.lookHeight, engine.player.z - CAMERA.lookAhead),
  );
  const desired = useMemo(() => new THREE.Vector3(), []);
  const desiredLook = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = engine.player;
    const settings = useTacticalStore.getState().settings;
    const time = state.clock.elapsedTime;
    const shakeAmount = settings.screenShake ? engine.cameraShake : 0;

    const moving = p.speed > 0.2;
    const sway = moving ? Math.sin(p.runPhase * 0.5) * 0.06 : Math.sin(time * 0.8) * 0.012;
    const bob = moving ? Math.abs(Math.sin(p.runPhase * 0.5)) * 0.035 : 0;

    let back = CAMERA.back + (engine.phase === "bossIntro" ? 1.9 : 0);
    let height = CAMERA.height + bob + (engine.phase === "bossIntro" ? 0.55 : 0);
    let shoulder = CAMERA.shoulder;
    let lookAhead: number = CAMERA.lookAhead;

    if (p.dead) {
      const k = Math.min(1, p.deathT / 1.6);
      back += 1.7 * k;
      height -= 1.5 * k;
      shoulder += 0.5 * k;
      lookAhead = 3.2;
    }

    if (engine.timeScale < 0.9 || engine.phase === "victory") {
      back += 0.7;
      height += 0.22;
      lookAhead -= 1.4;
    }

    desired.set(p.x * 0.82 + shoulder + sway, height, p.z + back);
    const follow = 1 - Math.exp(-CAMERA.spring * dt);
    pos.current.lerp(desired, follow);

    desiredLook.set(
      p.x * 0.9 + shoulder * 0.42,
      p.dead ? 0.65 : CAMERA.lookHeight + bob * 0.4,
      p.z - lookAhead,
    );
    look.current.lerp(desiredLook, 1 - Math.exp(-CAMERA.lookSpring * dt));

    const shakeX =
      (Math.sin(time * 43.7) * 0.1 + Math.sin(time * 27.1 + 1.7) * 0.05) * shakeAmount;
    const shakeY =
      (Math.sin(time * 51.3 + 0.4) * 0.075 + Math.sin(time * 19.3) * 0.04) * shakeAmount;
    const shakeZ = Math.sin(time * 33.9 + 2.1) * 0.06 * shakeAmount;

    camera.position.set(
      pos.current.x + shakeX,
      pos.current.y + shakeY,
      pos.current.z + shakeZ,
    );
    camera.lookAt(
      look.current.x + shakeX * 0.4,
      look.current.y + shakeY * 0.4,
      look.current.z,
    );
    camera.rotation.z += shakeAmount * 0.035 * Math.sin(time * 37.7);

    const targetFov = engine.fovTarget;
    view.fov += (targetFov - view.fov) * Math.min(1, dt * 3.2);
    view.updateProjectionMatrix();

    runtimeView.camera = view;
  }, -1);

  return null;
}
