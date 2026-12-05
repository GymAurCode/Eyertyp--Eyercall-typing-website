import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import AdBanner from "../components/ads/AdBanner";
import AdSidebar from "../components/ads/AdSidebar";
import { adPlacementsFor } from "../config/ads";

interface StudyLayoutProps {
  children: ReactNode;
}

/**
 * The reading frame shared by Learn and the typing test.
 *
 * It mirrors the Games frame: a vertical reserved unit on each side, the
 * content centred between them, and a full-width unit below. The slots use the
 * existing ad components and their standard placement definitions; no new ad
 * inventory is introduced here. Until a provider is connected the slots stay
 * visible as labelled placeholders, which is the state the product is in.
 */
export default function StudyLayout({ children }: StudyLayoutProps) {
  const { pathname } = useLocation();
  const placements = adPlacementsFor(pathname);
  const left = placements.find((placement) => placement.position === "left");
  const right = placements.find((placement) => placement.position === "right");
  const bottom = placements.find((placement) => placement.position === "bottom");

  return (
    <div className="study-page">
      <div className="study-layout">
        {left ? (
          <AdSidebar
            placementId={left.id}
            className="study-ad-rail"
            showPlaceholder
          />
        ) : null}

        <div className="study-main">{children}</div>

        {right ? (
          <AdSidebar
            placementId={right.id}
            className="study-ad-rail"
            showPlaceholder
          />
        ) : null}
      </div>

      {bottom ? (
        <AdBanner
          placementId={bottom.id}
          className="study-bottom-ad"
          showPlaceholder
        />
      ) : null}
    </div>
  );
}
