import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AD_PLACEMENTS,
  adPlacementsFor,
} from "../../../config/ads";
import { AdProvider, type AdProviderAdapter } from "../AdProvider";
import AdSlot from "../AdSlot";
import AdLayout from "../AdLayout";
import { MemoryRouter } from "react-router-dom";
import adsCss from "../../../styles/ads.css?raw";
import interstitialCss from "../../../styles/ad-interstitial.css?raw";
import publicCss from "../../../styles/public.css?raw";
import tokensCss from "../../../styles/tokens.css?raw";

describe("ad placement configuration", () => {
  it("uses unique ids and leaves provider placement ids empty", () => {
    const ids = AD_PLACEMENTS.map((placement) => placement.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(AD_PLACEMENTS.every((placement) => placement.providerPlacementId === "")).toBe(true);
    expect(AD_PLACEMENTS.every((placement) => placement.enabled)).toBe(true);
  });

  it("maps public, app, dynamic profile and interstitial placements", () => {
    expect(adPlacementsFor("/").map(({ id }) => id)).toEqual([
      "home_left",
      "home_right",
    ]);
    expect(adPlacementsFor("/about").map(({ id }) => id)).toEqual([
      "about_left",
      "about_right",
    ]);
    expect(adPlacementsFor("/contact")).toEqual([]);
    expect(adPlacementsFor("/test/").map(({ id }) => id)).toContain(
      "typing_bottom",
    );
    expect(adPlacementsFor("/profile/someone").map(({ id }) => id)).toContain(
      "profile_left",
    );
    expect(adPlacementsFor("/games/stick-rush").map(({ id }) => id)).toEqual([
      "game_left",
      "game_right",
    ]);
    expect(adPlacementsFor("/leaderboard").map(({ id }) => id)).toContain(
      "leaderboard_interstitial",
    );
  });

  it("keeps the horizontal unit on the typing test only", () => {
    const bottomPages = AD_PLACEMENTS.filter(
      (placement) => placement.position === "bottom",
    ).map((placement) => placement.id);

    expect(bottomPages).toEqual(["typing_bottom"]);
    for (const path of [
      "/",
      "/about",
      "/contact",
      "/dashboard",
      "/learn",
      "/learn/urdu",
      "/leaderboard",
      "/profile/someone",
      "/settings",
      "/history",
      "/stats",
      "/games",
    ]) {
      expect(
        adPlacementsFor(path).filter((placement) => placement.position === "bottom"),
      ).toEqual([]);
    }
    expect(
      adPlacementsFor("/test").find(
        (placement) => placement.position === "bottom",
      )?.id,
    ).toBe("typing_bottom");
  });
});

describe("AdSlot", () => {
  it("hides unavailable inventory without a provider", () => {
    const { container } = render(<AdSlot placementId="dashboard_left" />);
    expect(container.querySelector(".ad-slot")).toBeNull();
  });

  it("renders the provider creative when one is returned", async () => {
    const adapter: AdProviderAdapter = {
      loadAd: vi.fn().mockResolvedValue(<span data-testid="creative">Creative</span>),
    };

    render(
      <AdProvider adapter={adapter}>
        <AdSlot placementId="typing_bottom" />
      </AdProvider>,
    );

    expect(await screen.findByTestId("creative")).toBeInTheDocument();
    expect(adapter.loadAd).toHaveBeenCalledTimes(1);
    expect(adapter.loadAd).toHaveBeenCalledWith(
      expect.objectContaining({ id: "typing_bottom", providerPlacementId: "" }),
    );
  });

  it("collapses empty provider inventory and reports it to its owner", async () => {
    const onUnavailable = vi.fn();
    const adapter: AdProviderAdapter = {
      loadAd: vi.fn().mockResolvedValue(null),
    };
    const { container } = render(
      <AdProvider adapter={adapter}>
        <AdSlot placementId="leaderboard_interstitial" onUnavailable={onUnavailable} />
      </AdProvider>,
    );

    await waitFor(() => expect(container.querySelector(".ad-slot")).toBeNull());
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent provider requests for one placement", async () => {
    let resolveAd: ((value: null) => void) | undefined;
    const adapter: AdProviderAdapter = {
      loadAd: vi.fn(
        () =>
          new Promise<null>((resolve) => {
            resolveAd = resolve;
          }),
      ),
    };

    render(
      <AdProvider adapter={adapter}>
        <>
          <AdSlot placementId="dashboard_left" />
          <AdSlot placementId="dashboard_left" />
        </>
      </AdProvider>,
    );

    await waitFor(() => expect(adapter.loadAd).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolveAd?.(null);
      await Promise.resolve();
    });
  });

  it("removes route layout space when provider inventory is empty", async () => {
    const adapter: AdProviderAdapter = {
      loadAd: vi.fn().mockResolvedValue(null),
    };
    const { container } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AdProvider adapter={adapter}>
          <AdLayout>
            <div>Dashboard content</div>
          </AdLayout>
        </AdProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(container.querySelector(".ad-rail")).toBeNull();
      expect(container.querySelector(".ad-band")).toBeNull();
    });
    expect(container.querySelector(".app-main")).not.toHaveAttribute("data-ads");
  });
});

describe("ad layout safety", () => {
  it("keeps app display ads in normal flow and hides them at the existing fit gates", () => {
    expect(adsCss).not.toMatch(/position\s*:\s*fixed/);
    expect(adsCss).not.toMatch(/position\s*:\s*absolute/);
    expect(adsCss).toMatch(/\.app-main\[data-ads="both"\]\s*\{[^}]*display:\s*grid/s);
    expect(adsCss).toMatch(/@media \(max-width: 1559px\), \(max-height: 734px\)/);
    expect(adsCss).toMatch(/@media \(max-width: 639px\), \(max-height: 880px\)/);
  });

  it("isolates full-screen overlays from display-slot positioning rules", () => {
    expect(interstitialCss).toMatch(/\.ad-interstitial-backdrop\s*\{[^}]*position:\s*fixed/s);
    expect(adsCss).not.toMatch(/z-index\s*:/);
  });

  it("gives public side placements a wide-screen-only grid", () => {
    expect(publicCss).toMatch(/@media \(min-width: 1700px\) and \(min-height: 735px\)/);
    expect(publicCss).toMatch(/\.public-main\[data-ads="both"\]/);
  });

  it("keeps the existing standard display-slot geometry", () => {
    const token = (name: string) =>
      new RegExp(`${name}:\\s*([^;]+);`).exec(tokensCss)?.[1]?.trim();
    expect(token("--ad-rail-width")).toBe("168px");
    expect(token("--ad-rail-min-height")).toBe("540px");
    expect(token("--ad-banner-height")).toBe("90px");
  });
});
