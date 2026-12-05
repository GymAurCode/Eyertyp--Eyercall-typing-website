export type AdPlacementType = "sidebar" | "banner" | "interstitial";
export type AdPosition = "left" | "right" | "bottom" | "interstitial";

export interface AdPlacementDefinition {
  id: string;
  type: AdPlacementType;
  page: string;
  route: string;
  position: AdPosition;
  responsive: {
    minWidth?: number;
    minHeight?: number;
  };
  enabled: boolean;
  providerPlacementId: string;
}

interface DisplayPage {
  page: string;
  route: string;
  minWidth: number;
  positions: readonly ("left" | "right" | "bottom")[];
}

const DISPLAY_PAGES: readonly DisplayPage[] = [
  { page: "home", route: "/", minWidth: 1700, positions: ["left", "right"] },
  { page: "about", route: "/about", minWidth: 1700, positions: ["left", "right"] },
  {
    page: "dashboard",
    route: "/dashboard",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "typing",
    route: "/test",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "leaderboard",
    route: "/leaderboard",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "stats",
    route: "/stats",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "profile",
    route: "/profile/:username",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "history",
    route: "/history",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "achievements",
    route: "/achievements",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "multiplayer",
    route: "/multiplayer",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "settings",
    route: "/settings",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "practice",
    route: "/learn",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "urdu_practice",
    route: "/learn/urdu",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "games",
    route: "/games",
    minWidth: 1560,
    positions: ["left", "right", "bottom"],
  },
  {
    page: "game",
    route: "/games/:gameId",
    minWidth: 1560,
    positions: ["left", "right"],
  },
];

function displayPlacement(
  page: DisplayPage,
  position: "left" | "right" | "bottom",
): AdPlacementDefinition {
  const type = position === "bottom" ? "banner" : "sidebar";

  return {
    id: `${page.page}_${position}`,
    type,
    page: page.page,
    route: page.route,
    position,
    responsive: {
      minWidth: type === "sidebar" ? page.minWidth : 640,
      minHeight: type === "sidebar" ? 735 : 881,
    },
    enabled: true,
    providerPlacementId: "",
  };
}

const interstitial = (
  id: string,
  page: string,
  route: string,
): AdPlacementDefinition => ({
  id,
  type: "interstitial",
  page,
  route,
  position: "interstitial",
  responsive: {},
  enabled: true,
  providerPlacementId: "",
});

/**
 * All inventory switches, route mappings, responsive gates, and future provider
 * identifiers live here. Empty provider ids are intentional until a provider
 * is selected; enabled placements render labelled placeholders in the meantime.
 */
export const AD_PLACEMENTS: readonly AdPlacementDefinition[] = [
  ...DISPLAY_PAGES.flatMap((page) =>
    page.positions.map((position) => displayPlacement(page, position)),
  ),
  interstitial("test_interstitial", "typing", "/test"),
  interstitial("leaderboard_interstitial", "leaderboard", "/leaderboard"),
];

export type AdPlacementId = (typeof AD_PLACEMENTS)[number]["id"];

export const ADS_ENABLED = true;
export const AD_LABEL = "ADVERTISEMENT";

export const TEST_INTERSTITIAL_POLICY = {
  enabled: true,
  everyCompletedTests: 5,
  countdownSeconds: 5,
} as const;

export const LEADERBOARD_INTERSTITIAL_POLICY = {
  enabled: true,
  maxImpressions: 1,
  windowMs: 24 * 60 * 60 * 1000,
  countdownSeconds: 5,
} as const;

function normalizePath(pathname: string): string {
  if (pathname.length > 1) return pathname.replace(/\/+$/, "") || "/";
  return pathname || "/";
}

function routeMatches(route: string, pathname: string): boolean {
  const routeParts = route.split("/").filter(Boolean);
  const pathParts = pathname.split("/").filter(Boolean);
  if (
    routeParts.length === 2 &&
    routeParts[0] === "games" &&
    routeParts[1].startsWith(":")
  ) {
    return pathParts.length >= 2 && pathParts[0] === "games";
  }
  return (
    routeParts.length === pathParts.length &&
    routeParts.every((part, index) => part.startsWith(":") || part === pathParts[index])
  );
}

export function adPlacementsFor(pathname: string): AdPlacementDefinition[] {
  if (!ADS_ENABLED) return [];

  const path = normalizePath(pathname);
  return AD_PLACEMENTS.filter(
    (placement) => placement.enabled && routeMatches(placement.route, path),
  );
}

export function adPlacementById(
  id: string,
): AdPlacementDefinition | undefined {
  return AD_PLACEMENTS.find((placement) => placement.id === id);
}
