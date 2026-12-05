import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import { flashTexture, ringTexture, softTexture } from "./textures";

/*
 * Runtime effects. The simulation writes plain arrays (particles, flashes,
 * tracers, rings, bullets); this view turns them into GPU buffers every frame.
 * No React state is involved, so a hundred impacts never trigger a render.
 */

const MAX_PARTICLES = 460;
const MAX_FLASHES = 28;
const MAX_TRACERS = 40;
const MAX_RINGS = 14;
const MAX_BULLETS = 160;

const PARTICLE_VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 pcolor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = alpha;
    vColor = pcolor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, size * uScale / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float a = texture2D(map, gl_PointCoord).a * vAlpha;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

export function EffectsView({ engine }: { engine: GameEngine }) {
  const { size, viewport } = useThree();
  const particlesRef = useRef<THREE.Points>(null);
  const tracerMesh = useRef<THREE.InstancedMesh>(null);
  const ringMesh = useRef<THREE.InstancedMesh>(null);
  const bulletMesh = useRef<THREE.InstancedMesh>(null);
  const muzzleLight = useRef<THREE.PointLight>(null);

  const particleGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
    g.setAttribute("pcolor", new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
    g.setAttribute("size", new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1));
    g.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1));
    g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10000);
    return g;
  }, []);

  const particleUniforms = useMemo(
    () => ({
      map: { value: softTexture() },
      uScale: { value: size.height * viewport.dpr * 0.9 },
    }),
    [size.height, viewport.dpr],
  );

  useEffect(() => () => particleGeo.dispose(), [particleGeo]);

  const flashGroup = useMemo(() => {
    const group = new THREE.Group();
    const tex = flashTexture();
    for (let i = 0; i < MAX_FLASHES; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: "#FFFFFF",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      group.add(sprite);
    }
    return group;
  }, []);

  useEffect(
    () => () => {
      for (const child of flashGroup.children) {
        const sprite = child as THREE.Sprite;
        sprite.material.dispose();
      }
      flashGroup.clear();
    },
    [flashGroup],
  );

  const tracerGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const tracerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#FFFFFF",
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const ringGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const ringMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: ringTexture(),
        color: "#FFFFFF",
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );

  const bulletGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const bulletMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#FFFFFF",
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(
    () => () => {
      tracerGeo.dispose();
      tracerMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      bulletGeo.dispose();
      bulletMat.dispose();
    },
    [tracerGeo, tracerMat, ringGeo, ringMat, bulletGeo, bulletMat],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const zAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const tempDir = useMemo(() => new THREE.Vector3(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useFrame((state) => {
    particleUniforms.uScale.value = state.size.height * state.viewport.dpr * 0.9;
    const fx = engine.effects.fx;

    /* ── Particles ─────────────────────────────────────────────────────── */
    const pGeo = particleGeo;
    const posAttr = pGeo.getAttribute("position") as THREE.BufferAttribute;
    const colorAttr = pGeo.getAttribute("pcolor") as THREE.BufferAttribute;
    const sizeAttr = pGeo.getAttribute("size") as THREE.BufferAttribute;
    const alphaAttr = pGeo.getAttribute("alpha") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colorAttr.array as Float32Array;
    const sizeArr = sizeAttr.array as Float32Array;
    const alphaArr = alphaAttr.array as Float32Array;
    const count = Math.min(fx.particles.length, MAX_PARTICLES);
    for (let i = 0; i < count; i += 1) {
      const p = fx.particles[i];
      const i3 = i * 3;
      posArr[i3] = p.x;
      posArr[i3 + 1] = p.y;
      posArr[i3 + 2] = p.z;
      colArr[i3] = p.color[0];
      colArr[i3 + 1] = p.color[1];
      colArr[i3 + 2] = p.color[2];
      const t = p.life / p.ttl;
      sizeArr[i] = p.size;
      alphaArr[i] = Math.pow(1 - t, 1.35);
    }
    pGeo.setDrawRange(0, count);
    posAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;

    /* ── Muzzle / impact flashes ───────────────────────────────────────── */
    const flashes = fx.flashes;
    for (let i = 0; i < MAX_FLASHES; i += 1) {
      const sprite = flashGroup.children[i] as THREE.Sprite | undefined;
      if (!sprite) continue;
      const f = flashes[i];
      if (!f) {
        sprite.visible = false;
        continue;
      }
      const t = Math.min(1, f.life / f.ttl);
      const mat = sprite.material as THREE.SpriteMaterial;
      sprite.visible = true;
      sprite.position.set(f.x, f.y, f.z);
      sprite.scale.setScalar(f.size * (1 + t * 0.7));
      mat.opacity = Math.pow(1 - t, 1.4);
      mat.color.set(f.color);
    }

    /* ── Tracers ───────────────────────────────────────────────────────── */
    const tracer = tracerMesh.current;
    if (tracer) {
      const tracers = fx.tracers;
      const n = Math.min(tracers.length, MAX_TRACERS);
      tracer.count = n;
      for (let i = 0; i < n; i += 1) {
        const tr = tracers[i];
        tempDir.set(tr.x2 - tr.x1, tr.y2 - tr.y1, tr.z2 - tr.z1);
        const len = tempDir.length();
        if (len < 0.001) tempDir.set(0, 0, 1);
        else tempDir.multiplyScalar(1 / len);
        dummy.position.set(
          (tr.x1 + tr.x2) / 2,
          (tr.y1 + tr.y2) / 2,
          (tr.z1 + tr.z2) / 2,
        );
        dummy.quaternion.setFromUnitVectors(zAxis, tempDir);
        dummy.scale.set(0.038, 0.038, Math.max(0.2, len));
        dummy.updateMatrix();
        tracer.setMatrixAt(i, dummy.matrix);
        const fade = Math.pow(1 - tr.life / tr.ttl, 0.7);
        tempColor.set(tr.color).multiplyScalar(fade);
        tracer.setColorAt(i, tempColor);
      }
      tracer.instanceMatrix.needsUpdate = true;
      if (tracer.instanceColor) tracer.instanceColor.needsUpdate = true;
    }

    /* ── Shock rings ───────────────────────────────────────────────────── */
    const ring = ringMesh.current;
    if (ring) {
      const rings = fx.rings;
      const n = Math.min(rings.length, MAX_RINGS);
      ring.count = n;
      for (let i = 0; i < n; i += 1) {
        const r = rings[i];
        const t = Math.min(1, r.life / r.ttl);
        const radius = r.maxRadius * (0.15 + 0.85 * (1 - (1 - t) * (1 - t)));
        dummy.position.set(r.x, r.y, r.z);
        if (r.vertical) {
          dummy.quaternion.copy(state.camera.quaternion);
        } else {
          dummy.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
        }
        dummy.scale.setScalar(radius * 2);
        dummy.updateMatrix();
        ring.setMatrixAt(i, dummy.matrix);
        tempColor.set(r.color).multiplyScalar(Math.pow(1 - t, 1.6));
        ring.setColorAt(i, tempColor);
      }
      ring.instanceMatrix.needsUpdate = true;
      if (ring.instanceColor) ring.instanceColor.needsUpdate = true;
    }

    /* ── Projectiles ───────────────────────────────────────────────────── */
    const bullets = bulletMesh.current;
    if (bullets) {
      const live = engine.bullets;
      const n = Math.min(live.length, MAX_BULLETS);
      bullets.count = n;
      for (let i = 0; i < n; i += 1) {
        const b = live[i];
        tempDir.set(b.vx, b.vy, b.vz);
        const speed = tempDir.length();
        if (speed < 0.001) tempDir.set(0, 0, 1);
        else tempDir.multiplyScalar(1 / speed);
        dummy.position.set(b.x, b.y, b.z);
        dummy.quaternion.setFromUnitVectors(zAxis, tempDir);
        const len = Math.min(2.8, 0.7 + speed * 0.022);
        dummy.scale.set(0.055, 0.055, len);
        dummy.updateMatrix();
        bullets.setMatrixAt(i, dummy.matrix);
        tempColor.set(b.isBoss ? "#646464" : "#AFAFAF");
        bullets.setColorAt(i, tempColor);
      }
      bullets.instanceMatrix.needsUpdate = true;
      if (bullets.instanceColor) bullets.instanceColor.needsUpdate = true;
    }

    /* ── Player muzzle light ───────────────────────────────────────────── */
    const light = muzzleLight.current;
    if (light) {
      const p = engine.player;
      const v = p.muzzleFlash;
      light.intensity = v * 5.5;
      light.position.set(p.x + 0.26, 1.42, p.z - 0.9);
    }
  });

  return (
    <group>
      <points
        ref={particlesRef}
        geometry={particleGeo}
        frustumCulled={false}
      >
        <shaderMaterial
          vertexShader={PARTICLE_VERT}
          fragmentShader={PARTICLE_FRAG}
          uniforms={particleUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>

      <primitive object={flashGroup} />

      <instancedMesh
        ref={tracerMesh}
        args={[tracerGeo, tracerMat, MAX_TRACERS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={ringMesh}
        args={[ringGeo, ringMat, MAX_RINGS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={bulletMesh}
        args={[bulletGeo, bulletMat, MAX_BULLETS]}
        frustumCulled={false}
      />

      <pointLight ref={muzzleLight} color="#D4D4D4" intensity={0} distance={9} decay={2} />
    </group>
  );
}
