import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import {
  ADS_ENABLED,
  LEADERBOARD_INTERSTITIAL_POLICY,
  TEST_INTERSTITIAL_POLICY,
  adPlacementById,
} from "../../config/ads";
import AdInterstitial from "./AdInterstitial";

const TEST_COUNT_KEY = "eyertype.ads.test-completions.v1";
const TEST_PENDING_KEY = "eyertype.ads.test-interstitial-pending.v1";
const LEADERBOARD_IMPRESSIONS_KEY =
  "eyertype.ads.leaderboard-interstitial-impressions.v1";

interface AdManagerContextValue {
  recordCompletedTest: (completionId: string) => void;
  setTestResultsReady: (ready: boolean) => void;
  isInterstitialOpen: boolean;
}

interface InterstitialRequest {
  id: "test_interstitial" | "leaderboard_interstitial";
  countdownSeconds: number;
}

const noop = () => undefined;
const AdManagerContext = createContext<AdManagerContextValue>({
  recordCompletedTest: noop,
  setTestResultsReady: noop,
  isInterstitialOpen: false,
});

function readTestCount(): number {
  if (typeof window === "undefined") return 0;
  try {
    const value = window.localStorage.getItem(TEST_COUNT_KEY);
    if (value === null) return 0;
    const stored = Number(value);
    if (Number.isSafeInteger(stored) && stored >= 0) return stored;
    console.error("The persisted completed-test ad count is invalid.");
    return 0;
  } catch (error) {
    console.error("Could not read the completed-test ad count.", error);
    return 0;
  }
}

function readPendingTestInterstitial(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(TEST_PENDING_KEY) === "true";
  } catch (error) {
    console.error("Could not read the pending test advertisement.", error);
    return false;
  }
}

function readLeaderboardImpressions(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const value = window.localStorage.getItem(LEADERBOARD_IMPRESSIONS_KEY);
    if (value === null) return [];
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) {
      throw new TypeError("Expected an array of impression timestamps.");
    }
    const timestamps: number[] = [];
    for (const item of parsed) {
      if (typeof item !== "number" || !Number.isFinite(item)) {
        throw new TypeError("Expected an array of impression timestamps.");
      }
      timestamps.push(item);
    }
    return timestamps;
  } catch (error) {
    console.error("Could not read leaderboard advertisement frequency data.", error);
    return [];
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.error(`Could not persist advertisement state "${key}".`, error);
  }
}

function normalizedPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
}

export function useAdManager(): AdManagerContextValue {
  return useContext(AdManagerContext);
}

export default function AdManager({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [storedState] = useState(() => ({
    completedTests: readTestCount(),
    testInterstitialPending: readPendingTestInterstitial(),
  }));
  const completedTestsRef = useRef(storedState.completedTests);
  const pendingTestInterstitialRef = useRef(storedState.testInterstitialPending);
  const resultsReadyRef = useRef(false);
  const processedCompletionIds = useRef(new Set<string>());
  const previousPath = useRef<string | null>(null);
  const currentInterstitialRef = useRef<InterstitialRequest | null>(null);
  const queuedInterstitials = useRef<InterstitialRequest[]>([]);
  const [currentInterstitial, setCurrentInterstitial] =
    useState<InterstitialRequest | null>(null);

  const enqueueInterstitial = useCallback((request: InterstitialRequest) => {
    if (currentInterstitialRef.current) {
      queuedInterstitials.current.push(request);
      return;
    }
    currentInterstitialRef.current = request;
    setCurrentInterstitial(request);
  }, []);

  const showPendingTestInterstitial = useCallback(() => {
    if (
      !ADS_ENABLED ||
      !TEST_INTERSTITIAL_POLICY.enabled ||
      !adPlacementById("test_interstitial")?.enabled ||
      !resultsReadyRef.current ||
      !pendingTestInterstitialRef.current
    ) {
      return;
    }

    pendingTestInterstitialRef.current = false;
    writeStorage(TEST_PENDING_KEY, "false");
    enqueueInterstitial({
      id: "test_interstitial",
      countdownSeconds: TEST_INTERSTITIAL_POLICY.countdownSeconds,
    });
  }, [enqueueInterstitial]);

  const recordCompletedTest = useCallback(
    (completionId: string) => {
      if (
        !ADS_ENABLED ||
        !TEST_INTERSTITIAL_POLICY.enabled ||
        !adPlacementById("test_interstitial")?.enabled
      ) {
        return;
      }
      if (!completionId.trim()) {
        throw new Error("A completed test must have a unique completion id.");
      }
      if (processedCompletionIds.current.has(completionId)) return;
      processedCompletionIds.current.add(completionId);

      const count = completedTestsRef.current + 1;
      completedTestsRef.current = count;
      writeStorage(TEST_COUNT_KEY, String(count));

      if (
        ADS_ENABLED &&
        TEST_INTERSTITIAL_POLICY.enabled &&
        count % TEST_INTERSTITIAL_POLICY.everyCompletedTests === 0
      ) {
        pendingTestInterstitialRef.current = true;
        writeStorage(TEST_PENDING_KEY, "true");
        showPendingTestInterstitial();
      }
    },
    [showPendingTestInterstitial],
  );

  const setTestResultsReady = useCallback(
    (ready: boolean) => {
      resultsReadyRef.current = ready;
      if (ready) showPendingTestInterstitial();
    },
    [showPendingTestInterstitial],
  );

  const closeInterstitial = useCallback(() => {
    const next = queuedInterstitials.current.shift() ?? null;
    currentInterstitialRef.current = next;
    setCurrentInterstitial(next);
  }, []);

  useEffect(() => {
    const path = normalizedPath(pathname);
    const wasSamePath = previousPath.current === path;
    previousPath.current = path;
    if (
      wasSamePath ||
      path !== "/leaderboard" ||
      !ADS_ENABLED ||
      !LEADERBOARD_INTERSTITIAL_POLICY.enabled ||
      !adPlacementById("leaderboard_interstitial")?.enabled
    ) {
      return;
    }

    const now = Date.now();
    const recentImpressions = readLeaderboardImpressions().filter(
      (timestamp) =>
        Number.isFinite(timestamp) &&
        timestamp <= now &&
        now - timestamp < LEADERBOARD_INTERSTITIAL_POLICY.windowMs,
    );
    if (
      recentImpressions.length >=
      LEADERBOARD_INTERSTITIAL_POLICY.maxImpressions
    ) {
      return;
    }

    recentImpressions.push(now);
    writeStorage(LEADERBOARD_IMPRESSIONS_KEY, JSON.stringify(recentImpressions));
    enqueueInterstitial({
      id: "leaderboard_interstitial",
      countdownSeconds: LEADERBOARD_INTERSTITIAL_POLICY.countdownSeconds,
    });
  }, [enqueueInterstitial, pathname]);

  const stableContextValue = useMemo(
    () => ({
      recordCompletedTest,
      setTestResultsReady,
      isInterstitialOpen: currentInterstitial !== null,
    }),
    [currentInterstitial, recordCompletedTest, setTestResultsReady],
  );

  return (
    <AdManagerContext.Provider value={stableContextValue}>
      {children}
      {currentInterstitial && (
        <AdInterstitial
          key={currentInterstitial.id}
          placementId={currentInterstitial.id}
          countdownSeconds={currentInterstitial.countdownSeconds}
          onClose={closeInterstitial}
        />
      )}
    </AdManagerContext.Provider>
  );
}
