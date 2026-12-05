import { useEffect, useMemo } from "react";
import type { LevelDef, MapProp, Quality } from "../game/types";
import { buildLevelPropGeometries } from "./propGeometry";

/*
 * The static battlefield. One merged mesh per material bucket — solid, metal,
 * emissive and foliage — with vertex colours baked in `props.ts`.
 */
export function Props({
  level,
  props,
  quality,
}: {
  level: LevelDef;
  props: MapProp[];
  quality: Quality;
}) {
  const set = useMemo(
    () => buildLevelPropGeometries(level, props, quality),
    [level, props, quality],
  );

  useEffect(
    () => () => {
      set.solid?.dispose();
      set.metal?.dispose();
      set.glow?.dispose();
      set.foliage?.dispose();
    },
    [set],
  );

  return (
    <group>
      {set.solid && (
        <mesh geometry={set.solid} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.93} metalness={0.02} />
        </mesh>
      )}
      {set.metal && (
        <mesh geometry={set.metal} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.52} metalness={0.55} />
        </mesh>
      )}
      {set.foliage && (
        <mesh geometry={set.foliage} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.98} metalness={0} flatShading />
        </mesh>
      )}
      {set.glow && (
        <mesh geometry={set.glow}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
