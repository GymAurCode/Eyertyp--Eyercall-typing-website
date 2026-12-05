import { useGLTF } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Group } from "three";

const LOGO_URL = "/3dlogo.glb";

/** The EyerCall mark is a shallow extrusion, so a slow turntable shows depth. */
function LogoModel() {
  const { scene } = useGLTF(LOGO_URL);
  const model = useMemo(() => scene.clone(true), [scene]);
  const group = useRef<Group>(null);
  const reduceMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  useFrame((state, delta) => {
    if (!group.current) return;
    if (!reduceMotion) group.current.rotation.y += delta * 0.42;
    group.current.position.y = reduceMotion
      ? 0
      : Math.sin(state.clock.elapsedTime * 1.1) * 0.05;
  });

  return (
    <group ref={group} rotation={[0.03, -0.14, 0]}>
      <primitive object={model} scale={0.92} />
    </group>
  );
}

class LogoErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <span className="public-3d-logo__placeholder" aria-hidden="true" />
    ) : (
      this.props.children
    );
  }
}

/**
 * jsdom (and browsers with WebGL disabled) cannot create a 3D context. Probe
 * once before mounting Canvas so the About page degrades to a quiet mark
 * instead of throwing.
 */
function supportsWebGL() {
  if (
    typeof window === "undefined" ||
    typeof window.WebGLRenderingContext === "undefined"
  ) {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") || canvas.getContext("webgl"),
    );
  } catch {
    return false;
  }
}

export default function EyercallLogo3D() {
  const [webgl, setWebgl] = useState(false);

  useEffect(() => {
    setWebgl(supportsWebGL());
  }, []);

  return (
    <div
      className="public-main-logo public-main-logo--3d"
      data-about-logo="3d"
      role="img"
      aria-label="EyerCall 3D logo"
    >
      {webgl ? (
        <LogoErrorBoundary>
          <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 0, 6.8], fov: 33 }}
            gl={{
              alpha: true,
              antialias: true,
              powerPreference: "high-performance",
            }}
            style={{ width: "100%", height: "100%" }}
            aria-hidden="true"
          >
            <ambientLight intensity={1.8} />
            <directionalLight position={[4, 6, 7]} intensity={3.2} />
            <directionalLight
              position={[-5, -2, 4]}
              intensity={1.5}
              color="#8ff7ea"
            />
            <directionalLight
              position={[0, 3, -5]}
              intensity={2}
              color="#1fa6d8"
            />
            <Suspense fallback={null}>
              <LogoModel />
            </Suspense>
          </Canvas>
        </LogoErrorBoundary>
      ) : (
        <span className="public-3d-logo__placeholder" aria-hidden="true" />
      )}
    </div>
  );
}
