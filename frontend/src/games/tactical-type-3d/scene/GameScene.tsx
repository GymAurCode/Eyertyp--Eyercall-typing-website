import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { GameEngine } from "../game/GameEngine";
import type { Quality } from "../game/types";
import { Barrels } from "./Barrels";
import { CameraRig } from "./CameraRig";
import { EffectsView } from "./EffectsView";
import { Lighting } from "./Lighting";
import { Props } from "./Props";
import { SkyDome } from "./SkyDome";
import { EnemySoldiers, PlayerSoldier } from "./Soldiers";
import { Terrain } from "./Terrain";
import { Weather } from "./Weather";

function EngineTicker({ engine }: { engine: GameEngine }) {
  const acc = useRef({ t: 0, frames: 0 });
  useFrame((_, delta) => {
    engine.update(delta);
    const a = acc.current;
    a.t += delta;
    a.frames += 1;
    if (a.t >= 0.5) {
      engine.store.getState().setFps(Math.round(a.frames / a.t));
      a.t = 0;
      a.frames = 0;
    }
  }, -20);
  return null;
}

export function GameScene({ engine, quality }: { engine: GameEngine; quality: Quality }) {
  const theme = engine.level.theme;
  return (
    <>
      <color attach="background" args={[theme.fogColor]} />
      <fogExp2 attach="fog" args={[theme.fogColor, theme.fogDensity]} />

      <EngineTicker engine={engine} />
      <CameraRig engine={engine} />
      <SkyDome theme={theme} />
      <Lighting engine={engine} theme={theme} quality={quality} />
      <Terrain level={engine.level} quality={quality} />
      <Props level={engine.level} props={engine.map.props} quality={quality} />
      <Barrels engine={engine} />
      <PlayerSoldier engine={engine} quality={quality} />
      <EnemySoldiers engine={engine} quality={quality} />
      <EffectsView engine={engine} />
      <Weather theme={theme} quality={quality} />
    </>
  );
}
