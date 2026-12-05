import React, { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import lottie, { AnimationItem } from "lottie-web";

export interface LottiePlayerProps {
  /** Lottie animation JSON data */
  data: object;
  /** Loop the animation */
  loop?: boolean;
  /** Autoplay the animation */
  autoplay?: boolean;
  /** Play speed */
  speed?: number;
  /** Show error if animation fails */
  fallback?: ReactNode;
  /** Additional CSS properties */
  style?: React.CSSProperties;
  className?: string;
  /** Ref to the animation item */
  ref?: (animation: AnimationItem | null) => void;
}

function isValidLottieJson(data: unknown): data is object {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return false;
  }

  const animation = data as {
    totalFrames?: unknown;
    ip?: unknown;
    op?: unknown;
    layers?: unknown;
  };

  return (
    typeof animation.totalFrames === "number" ||
    (typeof animation.ip === "number" &&
      typeof animation.op === "number" &&
      Array.isArray(animation.layers))
  );
}

export function LottiePlayer({
  data,
  loop = true,
  autoplay = true,
  speed = 1,
  fallback,
  style,
  className,
  ref,
}: LottiePlayerProps) {
  const animationRef = useRef<AnimationItem | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const initializedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!data) {
      if (fallback) return;
      return;
    }

    if (!isValidLottieJson(data)) {
      console.warn(
        "LottiePlayer: Invalid animation data provided. Expected a Lottie JSON object with totalFrames.",
      );
      if (fallback) return;
      return;
    }

    if (initializedRef.current) {
      return;
    }

    const container = containerRef.current || document.createElement("div");
    if (!containerRef.current) {
      containerRef.current = container as HTMLDivElement;
    }

    const player = lottie.loadAnimation({
      renderer: "svg",
      container: containerRef.current,
      loop,
      autoplay,
      animationData: data,
    } as any);

    if (ref) {
      ref(player);
    }

    animationRef.current = player;
    initializedRef.current = true;

    return () => {
      player?.stop();
      player?.destroy();
      initializedRef.current = false;
    };
  }, [data, loop, autoplay, speed, ref]);

  return (
    <div
      ref={containerRef}
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        ...style,
      }}
      className={className}
    >
      {fallback ?? <span className="lottie-fallback">Animation</span>}
    </div>
  );
}