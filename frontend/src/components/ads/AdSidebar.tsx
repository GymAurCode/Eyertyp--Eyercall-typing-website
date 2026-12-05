import { useCallback } from "react";
import AdSlot from "./AdSlot";

export default function AdSidebar({
  placementId,
  className = "",
  onUnavailable,
  showPlaceholder = false,
}: {
  placementId: string;
  className?: string;
  onUnavailable?: (placementId: string) => void;
  showPlaceholder?: boolean;
}) {
  const reportUnavailable = useCallback(
    () => onUnavailable?.(placementId),
    [onUnavailable, placementId],
  );

  return (
    <div className={`ad-rail ${className}`.trim()}>
      <AdSlot
        placementId={placementId}
        onUnavailable={reportUnavailable}
        showPlaceholder={showPlaceholder}
      />
    </div>
  );
}
