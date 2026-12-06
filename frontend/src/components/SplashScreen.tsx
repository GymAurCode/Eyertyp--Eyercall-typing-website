import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./SplashScreen.css";

// Keep Three.js out of the main bundle. Returning visitors and the app shell
// only pay for the 3D scene when the splash is actually mounted.
const SplashExperience = lazy(() => import("../splash/SplashExperience"));

/*
 * The site's splash host.
 *
 * The intro itself is the EYERTYPE 3D experience in `src/splash`: a React
 * component, not an iframe, so it shares the app's bundle and fonts and can
 * hand control back without any postMessage bridge. This file only owns the
 * lifecycle around it:
 *
 *   - once per browser session (the `eyertype_splash` session flag),
 *   - the fade that reveals the site underneath,
 *   - locking page scroll while the intro is up,
 *   - Escape as a keyboard shortcut to enter the site.
 *
 * "Enter Website" inside the experience and Escape both call `finish`; the
 * guard makes sure a double tap still hands off exactly once.
 */

const SESSION_KEY = "eyertype_splash";
/** Matches the overlay's own fade, so the app arrives as the overlay lifts. */
const FADE_MS = 900;

export function shouldShowSplashScreen() {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) !== "1";
  } catch (error) {
    console.warn("Unable to read the splash-screen session state; showing the splash.", error);
    return true;
  }
}

/**
 * The intro belongs to the landing experience only. Deep links (a review
 * link to /privacy, a shared /test result, a bookmarked /leaderboard) should
 * show their page immediately instead of asking the visitor to enter the site.
 */
export function shouldShowSplashForPath(pathname: string) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
  return path === "/" && shouldShowSplashScreen();
}

function markSplashSeen() {
  try {
    window.sessionStorage.setItem(SESSION_KEY, "1");
  } catch (error) {
    console.warn("Unable to save the splash-screen session state.", error);
  }
}

type SplashBoundaryProps = {
  onError: () => void;
  children: ReactNode;
};

/**
 * Last-resort guard.
 *
 * The scene is WebGL: a browser with WebGL disabled, a driver reset, or a
 * failed script makes `THREE.WebGLRenderer` throw while the effect mounts.
 * Without this, the throw would take the whole app down with it. Skipping
 * straight to the site is the safe outcome — the intro is decoration, the
 * site is the point.
 */
class SplashBoundary extends Component<SplashBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("The 3D splash could not start; opening the site directly.", error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type SplashScreenProps = {
  onComplete: () => void;
  /** Mount the site underneath once the handoff starts (or is ready). */
  onPrepareSite?: () => void;
};

export default function SplashScreen({ onComplete, onPrepareSite }: SplashScreenProps) {
  const [isClosing, setIsClosing] = useState(false);
  const finishedRef = useRef(false);
  const revealTimerRef = useRef(0);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    markSplashSeen();
    // Start the app behind the curtain so the fade reveals real content, not
    // an empty frame. The splash never mounts the site while it is animating.
    onPrepareSite?.();
    setIsClosing(true);
    revealTimerRef.current = window.setTimeout(onComplete, FADE_MS);
  }, [onComplete, onPrepareSite]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    /*
     * Escape is the keyboard escape hatch: the intro's on-screen button is the
     * primary path, but a focused-only keyboard user should not be trapped.
     */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      finish();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(revealTimerRef.current);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [finish]);

  return (
    <div className={`eyertype-splash${isClosing ? " is-closing" : ""}`} role="presentation">
      <SplashBoundary onError={finish}>
        <Suspense fallback={<div className="eyertype-splash__boot" aria-hidden="true" />}>
          <SplashExperience onEnter={finish} onReady={onPrepareSite} closing={isClosing} />
        </Suspense>
      </SplashBoundary>
    </div>
  );
}
