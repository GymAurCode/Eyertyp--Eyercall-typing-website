import type * as THREE from "three";

/*
 * The one camera the DOM overlays need.
 *
 * Floating words, damage numbers and the target brackets are HTML rather than
 * textured quads: crisp text at any resolution, a font we already ship, and no
 * per-label draw call. HTML cannot live inside the WebGL canvas, so the render
 * loop publishes the camera here and the overlay projects world points with it.
 */
export const runtimeView: { camera: THREE.PerspectiveCamera | null } = {
  camera: null,
};
