import { useCallback, useEffect, useState } from "react";
import AdSlot from "./AdSlot";

export default function AdBanner({
  placementId,
  className = "",
  showPlaceholder = false,
}: {
  placementId: string;
  className?: string;
  showPlaceholder?: boolean;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const hideWhenUnavailable = useCallback(() => setUnavailable(true), []);

  useEffect(() => {
    setUnavailable(false);
  }, [placementId]);

  if (unavailable) return null;

  return (
    <div className={`ad-band ${className}`.trim()}>
      <AdSlot
        placementId={placementId}
        onUnavailable={hideWhenUnavailable}
        showPlaceholder={showPlaceholder}
      />
    </div>
  );
}
