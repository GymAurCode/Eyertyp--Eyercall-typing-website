import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { adPlacementsFor } from "../../config/ads";
import { isGameRoute } from "../../config/gameRoutes";
import { isStudyRoute } from "../../config/studyRoutes";
import AdBanner from "./AdBanner";
import AdSidebar from "./AdSidebar";

export interface AdLayoutProps {
  children: ReactNode;
}

export default function AdLayout({ children }: AdLayoutProps) {
  const { pathname } = useLocation();
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markUnavailable = useCallback((placementId: string) => {
    setUnavailableIds((current) => new Set(current).add(placementId));
  }, []);

  useEffect(() => {
    setUnavailableIds(new Set());
  }, [pathname]);
  /*
   * Game routes reserve their own pair of rails inside `GameLayout`, either
   * side of the game. Mounting the shell's rails there as well would put four
   * columns around one game — and because the shell's rails and the game's
   * rails are sized by different rules, the pair nearest the game would stop
   * being equal and evenly spaced. One owner per screen: the shell keeps the
   * site-wide rails, `GameLayout` keeps the game's.
   *
   * Learn and the typing test follow the same rule with `StudyLayout`.
   */
  const study = isStudyRoute(pathname);
  const placements = adPlacementsFor(pathname).filter(
    (placement) =>
      placement.type !== "interstitial" &&
      !(isGameRoute(pathname) && placement.type === "sidebar") &&
      !study,
  );
  const left = placements.find((placement) => placement.position === "left");
  const right = placements.find((placement) => placement.position === "right");
  const bottom = placements.find((placement) => placement.position === "bottom");
  const visibleLeft = left && !unavailableIds.has(left.id) ? left : undefined;
  const visibleRight =
    right && !unavailableIds.has(right.id) ? right : undefined;
  const sideMode =
    visibleLeft && visibleRight
      ? "both"
      : visibleLeft
        ? "left"
        : visibleRight
          ? "right"
          : undefined;

  return (
    <>
      <main
        className="app-main"
        id="main-content"
        data-ads={sideMode}
      >
        {visibleLeft && (
          <AdSidebar
            placementId={visibleLeft.id}
            onUnavailable={markUnavailable}
          />
        )}
        <div className="app-content">{children}</div>
        {visibleRight && (
          <AdSidebar
            placementId={visibleRight.id}
            onUnavailable={markUnavailable}
          />
        )}
      </main>
      {bottom && <AdBanner placementId={bottom.id} />}
    </>
  );
}
