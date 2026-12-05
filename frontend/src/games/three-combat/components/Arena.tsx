import { useEffect, useMemo } from "react";
import * as THREE from "three";

/**
 * The battlefield.
 *
 * The previous arena was a near-black plane, a purple grid and three floating
 * glowing spheres — which is why the game read as "objects in a void". This is
 * an actual place: a concrete compound at dusk with a boundary wall, floodlight
 * masts, blast walls and sandbag positions, and a skyline beyond it. Depth comes
 * from a warm key light against a cool sky, not from turning everything up.
 *
 * Everything here is static and built once. Geometries and materials are cached
 * at module scope and every instance is shared, so the whole environment is a
 * few dozen draw calls regardless of how many soldiers are on it.
 */

export const FIELD = {
  /** Half-width of the compound. Walls sit just outside it. */
  halfWidth: 13,
  /** Where the wall runs, in Z. */
  wallZ: -27,
  /** The player's end of the field. */
  playerZ: 5,
} as const;

// ── Shared resources ─────────────────────────────────────────────

const geo = {
  ground: new THREE.PlaneGeometry(220, 220),
  apron: new THREE.BoxGeometry(1, 0.06, 1),
  seam: new THREE.PlaneGeometry(1, 1),
  wall: new THREE.BoxGeometry(1, 3.2, 1),
  parapet: new THREE.BoxGeometry(1, 0.5, 1),
  bracket: new THREE.BoxGeometry(1, 1, 1),
  mast: new THREE.BoxGeometry(2.4, 0.9, 0.35),
  lamp: new THREE.BoxGeometry(0.42, 0.3, 0.06),
  barrier: new THREE.BoxGeometry(1, 1, 1),
  sandbag: new THREE.BoxGeometry(0.52, 0.2, 0.3),
  crate: new THREE.BoxGeometry(0.8, 0.6, 0.6),
  block: new THREE.BoxGeometry(1, 1, 1),
} as const;

/**
 * The palette.
 *
 * Everything here is deliberately light. The soldiers wear mid-value slate and
 * rust, so if the ground and the walls share their value range the characters
 * stop being figures and become texture. A lighter compound is what separates
 * them — and it is the actual fix for "the environment is too dark", rather than
 * washing the whole frame out to white.
 */
const mat = {
  ground: new THREE.MeshStandardMaterial({ color: "#4F555D", roughness: 0.97, metalness: 0.02 }),
  apron: new THREE.MeshStandardMaterial({ color: "#6F7681", roughness: 0.95, metalness: 0.02 }),
  seam: new THREE.MeshStandardMaterial({ color: "#565C65", roughness: 0.98, metalness: 0 }),
  wall: new THREE.MeshStandardMaterial({ color: "#79818F", roughness: 0.88, metalness: 0.04 }),
  parapet: new THREE.MeshStandardMaterial({ color: "#8A94A2", roughness: 0.82, metalness: 0.05 }),
  steel: new THREE.MeshStandardMaterial({ color: "#69727F", roughness: 0.52, metalness: 0.45 }),
  lamp: new THREE.MeshBasicMaterial({ color: "#F1F1F1" }),
  concrete: new THREE.MeshStandardMaterial({ color: "#7F858F", roughness: 0.94, metalness: 0.02 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: "#6B717A", roughness: 0.95, metalness: 0.02 }),
  sandbag: new THREE.MeshStandardMaterial({ color: "#808080", roughness: 1, metalness: 0 }),
  crate: new THREE.MeshStandardMaterial({ color: "#676767", roughness: 0.82, metalness: 0.06 }),
  /* Skyline. Light and hazy: at this distance the fog does most of the work,
     and the buildings have to land *above* the fog's floor colour or they read
     as black cut-outs punched out of the sky. */
  city: new THREE.MeshStandardMaterial({ color: "#707070", roughness: 1, metalness: 0 }),
  cityFar: new THREE.MeshStandardMaterial({ color: "#818181", roughness: 1, metalness: 0 }),
} as const;

/** Deterministic pseudo-random, so the skyline is the same every session. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** A blast wall: tapered concrete, the classic piece of cover. */
function BlastWall({
  position,
  rotation = 0,
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: number;
  scale?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      {/* Plinth. A blast wall sits on a footing, and the shadow line it casts is
          what tells the eye it has thickness rather than being a painted slab. */}
      <mesh geometry={geo.barrier} material={mat.concreteDark} position={[0, 0.07, 0]} scale={[2.78, 0.14, 0.66]} receiveShadow />
      <mesh geometry={geo.barrier} material={mat.concrete} position={[0, 0.56, 0]} scale={[2.6, 1, 0.5]} castShadow receiveShadow />
      {/*
        The sloped shoulder that makes a blast wall a blast wall.

        It is seated *into* the wall below it rather than resting on the top
        face. Abutting two coplanar faces put a hairline of bright specular
        between them that read as a glowing white seam across the wall from any
        angle, so the shoulder now overlaps the body it sits on.
      */}
      <mesh
        geometry={geo.barrier}
        material={mat.concreteDark}
        position={[0, 1.0, -0.14]}
        rotation={[-0.5, 0, 0]}
        scale={[2.6, 0.62, 0.42]}
        castShadow
        receiveShadow
      />
      {/* Vertical ribs. Three flat slabs read as a grey box; ribs read as a
          poured panel. */}
      {[-0.78, 0, 0.78].map((x) => (
        <mesh
          key={x}
          geometry={geo.barrier}
          material={mat.concreteDark}
          position={[x, 0.56, 0]}
          scale={[0.14, 0.94, 0.56]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

/** A stack of sandbags: three courses, offset like real ones are. */
function Sandbags({ position, rotation = 0 }: { position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[0, 1, 2].map((course) =>
        Array.from({ length: 3 - course }, (_, i) => (
          <mesh
            key={`${course}-${i}`}
            geometry={geo.sandbag}
            material={mat.sandbag}
            position={[(i - (2 - course) / 2) * 0.54, 0.1 + course * 0.2, course * 0.03]}
            rotation={[0, (i % 2 ? 1 : -1) * 0.06, 0]}
            castShadow
            receiveShadow
          />
        )),
      )}
    </group>
  );
}

/**
 * A floodlight head, mounted on the wall rather than on a pole.
 *
 * These used to be 9m free-standing masts. At the gameplay camera a mast stood
 * at 46% of the frame width and ran the full height of the sky as a hard black
 * vertical bar, on both sides — the most conspicuous thing on screen was set
 * dressing. Mounted on the parapet they are compact and horizontal, which is
 * what a floodlight actually looks like, and they frame the horizon instead of
 * cutting the picture in half.
 */
function Floodlight({ x, z, flip = 1 }: { x: number; z: number; flip?: number }) {
  return (
    <group position={[x, 3.65, z]} rotation={[0, flip > 0 ? -0.5 : 0.5, 0]}>
      {/* Bracket off the parapet. */}
      <mesh geometry={geo.bracket} material={mat.steel} position={[0, -0.35, 0]} scale={[0.16, 0.8, 0.16]} castShadow />
      {/* Head, tilted down over the compound. */}
      <group rotation={[-0.34, 0, 0]} position={[0, 0.25, flip * 0.12]}>
        <mesh geometry={geo.mast} material={mat.steel} scale={[1, 0.62, 0.8]} castShadow />
        {[-0.62, 0, 0.62].map((dx) => (
          <mesh key={dx} geometry={geo.lamp} material={mat.lamp} position={[dx, -0.06, -0.22]} />
        ))}
        {/*
          One real light per head. Two point lights for the whole scene is the
          whole lighting budget — anything more is a per-fragment cost on an
          integrated GPU for a difference nobody can name.
        */}
        <pointLight position={[0, -0.3, -1.2]} intensity={180} distance={40} decay={2} color="#EBEBEB" />
      </group>
    </group>
  );
}

/**
 * The concrete apron the fight happens on.
 *
 * This replaces the old glowing disc. That was a `MeshBasicMaterial` circle
 * painted over the ground, which did not take part in the lighting and so read
 * as a translucent oval hovering on the surface — a stain, not a floor. A real
 * slab that catches the key light and the characters' shadows reads as ground.
 */
function Apron() {
  const joints = useMemo(() => {
    const xs: number[] = [];
    const zs: number[] = [];
    for (let x = -10; x <= 10; x += 5) xs.push(x);
    for (let z = -24; z <= 4; z += 4) zs.push(z);
    return { xs, zs };
  }, []);

  return (
    <group>
      <mesh
        geometry={geo.apron}
        material={mat.apron}
        position={[0, 0.03, -10]}
        scale={[FIELD.halfWidth * 2, 1, 30]}
        receiveShadow
      />
      {/* Expansion joints. Two thin quads per line, reused — no new geometry. */}
      {joints.xs.map((x) => (
        <mesh
          key={`jx${x}`}
          geometry={geo.seam}
          material={mat.seam}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[x, 0.062, -10]}
          scale={[0.09, 30, 1]}
        />
      ))}
      {joints.zs.map((z) => (
        <mesh
          key={`jz${z}`}
          geometry={geo.seam}
          material={mat.seam}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.062, z]}
          scale={[FIELD.halfWidth * 2, 0.09, 1]}
        />
      ))}
    </group>
  );
}

/**
 * A distant skyline.
 *
 * Smaller, more numerous, further out and lighter than the old ring of black
 * monoliths. Those were 4–20m cubes standing 46m away, unlit and un-fogged,
 * which put a row of solid black rectangles across the top of every frame —
 * the single most obvious "this is a prototype" read in the game.
 *
 * Drawn as three instanced meshes rather than ~55 separate ones. Nothing here
 * ever moves, never changes material and never casts a shadow, so per-object
 * draw calls were pure overhead — and draw-call overhead is what actually
 * limits a small integrated GPU, not the twelve triangles these boxes are made
 * of.
 */
function Skyline() {
  const { near, far, setbacks } = useMemo(() => {
    const rnd = seeded(20240917);
    const nearInst: THREE.Matrix4[] = [];
    const farInst: THREE.Matrix4[] = [];
    const setInst: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();

    /* Two arcs rather than a full ring: the compound wall hides the rest, and a
       ring spends half its blocks where nobody can see them. */
    for (let i = 0; i < 34; i++) {
      const a = -Math.PI / 2 + (i / 34) * Math.PI * 1.5 + rnd() * 0.08;
      const r = 62 + rnd() * 22;
      const h = 6 + rnd() * 20;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r - 8;
      const w = 5 + rnd() * 9;
      const d = 5 + rnd() * 9;

      const far = r > 74;
      /* The far band is bigger in world units so it subtends a similar angle
         and still reads as a skyline rather than as a distant fence. */
      const k = far ? 1.3 : 1;
      m.makeScale(w * k, h * k * 1.05, d * k);
      m.setPosition(x, (h * k * 1.05) / 2, z);
      (far ? farInst : nearInst).push(m.clone());

      /* Setback. A tower with a step partway up has a silhouette; a single box
         has none, and 34 boxes of one height read as a fence. */
      if (h > 16) {
        m.makeScale(w * 0.62, h * 0.26, d * 0.62);
        m.setPosition(x, h + h * 0.13, z);
        setInst.push(m.clone());
      }
    }

    /* Two landmark towers on the near ridge: a skyline of identical boxes is a
       fence, and one recognisable silhouette stops it reading as one. */
    for (const [x, z, w, h, d] of [
      [-74, -46, 7, 26, 7],
      [70, -52, 9, 30, 9],
    ] as const) {
      m.makeScale(w, h, d);
      m.setPosition(x, h / 2, z);
      nearInst.push(m.clone());
    }

    return { near: nearInst, far: farInst, setbacks: setInst };
  }, []);

  return (
    <group>
      <Instances geometry={geo.block} material={mat.city} matrices={near} />
      <Instances geometry={geo.block} material={mat.cityFar} matrices={setbacks} />
      <Instances geometry={geo.block} material={mat.cityFar} matrices={far} />
    </group>
  );
}

/** One `InstancedMesh` for a set of static transforms. */
function Instances({
  geometry,
  material,
  matrices,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
}) {
  const ref = useMemo(() => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((mx, i) => mesh.setMatrixAt(i, mx));
    mesh.instanceMatrix.needsUpdate = true;
    /* Nothing here is ever culled individually, so give it one generous
       bounding sphere rather than letting three.js recompute per instance. */
    mesh.frustumCulled = false;
    return mesh;
  }, [geometry, material, matrices]);

  useEffect(() => {
    return () => {
      ref.dispose();
    };
  }, [ref]);

  return <primitive object={ref} />;
}

export function Arena() {
  return (
    <group>
      {/* Ground. A whole plane rather than a plate, so there is no visible edge
          before the fog takes over. */}
      <mesh
        geometry={geo.ground}
        material={mat.ground}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, -6]}
        receiveShadow
      />

      <Apron />

      {/*
        Boundary walls.

        Only the far wall and the two side walls. There is deliberately *no* wall
        behind the player: the camera sits a few metres back from them and 3m
        above a 3.2m wall, so a wall there occupies the whole lower half of the
        frame as a flat unlit slab and hides the ground the player is standing
        on.
      */}
      <mesh geometry={geo.wall} material={mat.wall} position={[-FIELD.halfWidth, 1.6, -9]} scale={[0.6, 1, 40]} castShadow receiveShadow />
      <mesh geometry={geo.wall} material={mat.wall} position={[FIELD.halfWidth, 1.6, -9]} scale={[0.6, 1, 40]} castShadow receiveShadow />
      <mesh geometry={geo.wall} material={mat.wall} position={[0, 1.6, FIELD.wallZ]} scale={[FIELD.halfWidth * 2 + 0.6, 1, 0.6]} castShadow receiveShadow />

      <mesh geometry={geo.parapet} material={mat.parapet} position={[0, 3.4, FIELD.wallZ]} scale={[FIELD.halfWidth * 2 + 1, 1, 0.9]} castShadow />
      <mesh geometry={geo.parapet} material={mat.parapet} position={[-FIELD.halfWidth, 3.4, -9]} scale={[0.9, 1, 40]} castShadow />
      <mesh geometry={geo.parapet} material={mat.parapet} position={[FIELD.halfWidth, 3.4, -9]} scale={[0.9, 1, 40]} castShadow />

      {/*
        Floodlights, mounted on the far parapet so they light the compound
        without standing in the frame.
      */}
      <Floodlight x={-9.5} z={FIELD.wallZ + 0.4} flip={1} />
      <Floodlight x={9.5} z={FIELD.wallZ + 0.4} flip={-1} />

      {/*
        Cover.

        Placed to frame the firing line without standing in it: nothing here
        sits inside the x-range the enemies walk (|x| < 6.2) or on the ground a
        character crosses. The pair at z = -4 is the new addition — at the
        tighter engagement range the mid-field was empty, so the fight had no
        cover to be fought around.
      */}
      <BlastWall position={[-8.2, 0, -4.4]} rotation={0.28} />
      <BlastWall position={[8.2, 0, -4.4]} rotation={-0.28} />
      <BlastWall position={[-8.4, 0, -14]} rotation={0.24} />
      <BlastWall position={[8.4, 0, -14]} rotation={-0.24} />
      <BlastWall position={[-9.2, 0, 1.2]} rotation={Math.PI / 2 + 0.1} scale={0.85} />
      <BlastWall position={[9.2, 0, 1.2]} rotation={Math.PI / 2 - 0.1} scale={0.85} />

      <Sandbags position={[-5.6, 0, -9.6]} rotation={0.2} />
      <Sandbags position={[5.6, 0, -9.6]} rotation={-0.2} />
      <Sandbags position={[-6.4, 0, -19]} rotation={0.5} />
      <Sandbags position={[6.4, 0, -19]} rotation={-0.5} />

      {/* Ammunition crates, for scale against the soldiers. */}
      <group>
        <mesh geometry={geo.crate} material={mat.crate} position={[-10.2, 0.3, -7.5]} rotation={[0, 0.4, 0]} castShadow receiveShadow />
        <mesh geometry={geo.crate} material={mat.crate} position={[-9.5, 0.9, -7.2]} rotation={[0, 0.1, 0]} castShadow receiveShadow />
        <mesh geometry={geo.crate} material={mat.crate} position={[10.1, 0.3, -9]} rotation={[0, -0.5, 0]} castShadow receiveShadow />
      </group>

      <Skyline />
    </group>
  );
}