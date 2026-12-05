import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import type { AdPlacementDefinition } from "../../config/ads";

export interface AdProviderAdapter {
  loadAd(placement: AdPlacementDefinition): Promise<ReactNode | null>;
}

type AdRequest = (placement: AdPlacementDefinition) => Promise<ReactNode | null>;

const AdProviderContext = createContext<AdRequest | null>(null);

export function AdProvider({
  adapter,
  children,
}: {
  adapter?: AdProviderAdapter;
  children: ReactNode;
}) {
  const inFlight = useRef(new Map<string, Promise<ReactNode | null>>());

  const requestAd = useCallback(
    (placement: AdPlacementDefinition) => {
      if (!adapter) return Promise.resolve(null);

      const currentRequest = inFlight.current.get(placement.id);
      if (currentRequest) return currentRequest;

      const request = Promise.resolve().then(() => adapter.loadAd(placement));
      const trackedRequest = request.finally(() => {
        if (inFlight.current.get(placement.id) === trackedRequest) {
          inFlight.current.delete(placement.id);
        }
      });

      inFlight.current.set(placement.id, trackedRequest);
      return trackedRequest;
    },
    [adapter],
  );

  const value = useMemo(() => (adapter ? requestAd : null), [adapter, requestAd]);

  return (
    <AdProviderContext.Provider value={value}>
      {children}
    </AdProviderContext.Provider>
  );
}

export function useAdProvider(): AdRequest | null {
  return useContext(AdProviderContext);
}
