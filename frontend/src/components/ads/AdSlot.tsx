import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AD_LABEL,
  ADS_ENABLED,
  adPlacementById,
} from "../../config/ads";
import { useAdProvider } from "./AdProvider";

type SlotStatus = "idle" | "loading" | "filled" | "empty" | "error";

export interface AdSlotProps {
  placementId: string;
  className?: string;
  onUnavailable?: () => void;
  /** Keep the reserved box visible when no provider is connected. */
  showPlaceholder?: boolean;
}

export default function AdSlot({
  placementId,
  className = "",
  onUnavailable,
  showPlaceholder = false,
}: AdSlotProps) {
  const placement = adPlacementById(placementId);
  const requestAd = useAdProvider();
  const slotRef = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<SlotStatus>("idle");
  const [creative, setCreative] = useState<ReactNode>(null);

  useEffect(() => {
    if (!placement || !ADS_ENABLED || !placement.enabled) return;
    if (!requestAd) {
      // Placeholders stay in flow; only a real request can collapse a slot.
      if (!showPlaceholder) onUnavailable?.();
      return;
    }

    let active = true;
    let observer: IntersectionObserver | undefined;

    const load = () => {
      setStatus("loading");
      requestAd(placement).then(
        (result) => {
          if (!active) return;
          if (result === null) {
            setStatus("empty");
            onUnavailable?.();
            return;
          }
          setCreative(result);
          setStatus("filled");
        },
        (error: unknown) => {
          if (!active) return;
          console.error(`Ad placement "${placement.id}" failed to load.`, error);
          setStatus("error");
          onUnavailable?.();
        },
      );
    };

    const element = slotRef.current;
    if (
      element &&
      typeof IntersectionObserver !== "undefined" &&
      placement.type !== "interstitial"
    ) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            load();
          }
        },
        { rootMargin: "160px" },
      );
      observer.observe(element);
    } else {
      load();
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [onUnavailable, placement, requestAd, showPlaceholder]);

  if (!placement || !ADS_ENABLED || !placement.enabled) return null;
  if (!requestAd && !showPlaceholder) return null;
  if (status === "empty" || status === "error") return null;

  const message = !requestAd
    ? "Reserved ad space"
    : status === "loading"
      ? "Loading placement"
      : "Reserved ad space";

  return (
    <aside
      ref={slotRef}
      className={`ad-slot ad-slot--${placement.type} ${className}`.trim()}
      aria-label={AD_LABEL}
      role="complementary"
      data-placement-id={placement.id}
      data-placement-type={placement.type}
      data-position={placement.position}
      data-route={placement.route}
      data-min-width={placement.responsive.minWidth}
      data-min-height={placement.responsive.minHeight}
      data-availability={status}
      data-placeholder={!requestAd || status === "idle" ? true : undefined}
    >
      <span className="ad-slot-label">{AD_LABEL}</span>
      {status === "filled" ? (
        <div className="ad-slot-creative">{creative}</div>
      ) : (
        <span className="ad-slot-message">{message}</span>
      )}
    </aside>
  );
}
