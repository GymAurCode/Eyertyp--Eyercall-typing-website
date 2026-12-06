import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter, Link, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdManager, { useAdManager } from "../AdManager";
import { AdProvider, type AdProviderAdapter } from "../AdProvider";

/*
 * Shipped config keeps full-screen ad overlays off (see config/ads.ts). These
 * tests exercise the overlay mechanism itself, so they opt back in and leave a
 * separate assertion that the real config stays disabled.
 */
vi.mock("../../../config/ads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../config/ads")>();
  return {
    ...actual,
    TEST_INTERSTITIAL_POLICY: { ...actual.TEST_INTERSTITIAL_POLICY, enabled: true },
    LEADERBOARD_INTERSTITIAL_POLICY: {
      ...actual.LEADERBOARD_INTERSTITIAL_POLICY,
      enabled: true,
    },
  };
});

function TestCompletionControls() {
  const { recordCompletedTest, setTestResultsReady } = useAdManager();
  const sequence = useRef(0);

  return (
    <div>
      <button
        type="button"
        onClick={() => recordCompletedTest(`completion-${++sequence.current}`)}
      >
        Complete test
      </button>
      <button type="button" onClick={() => setTestResultsReady(true)}>
        Show results
      </button>
      <button type="button" onClick={() => setTestResultsReady(false)}>
        Start test
      </button>
    </div>
  );
}

function TestRoute() {
  return (
    <MemoryRouter
      initialEntries={["/test"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AdManager>
        <TestCompletionControls />
      </AdManager>
    </MemoryRouter>
  );
}

function LeaderboardRoutes() {
  return (
    <MemoryRouter
      initialEntries={["/leaderboard"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AdManager>
        <Routes>
          <Route
            path="/leaderboard"
            element={
              <>
                <h1>Leaderboard</h1>
                <Link to="/dashboard">Dashboard</Link>
              </>
            }
          />
          <Route
            path="/dashboard"
            element={
              <>
                <h1>Dashboard</h1>
                <Link to="/leaderboard">Leaderboard</Link>
              </>
            }
          />
        </Routes>
      </AdManager>
    </MemoryRouter>
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("shipped ad configuration", () => {
  it("keeps full-screen ad overlays disabled", async () => {
    const actual = await vi.importActual<typeof import("../../../config/ads")>(
      "../../../config/ads",
    );

    expect(actual.TEST_INTERSTITIAL_POLICY.enabled).toBe(false);
    expect(actual.LEADERBOARD_INTERSTITIAL_POLICY.enabled).toBe(false);
    expect(actual.ADS_ENABLED).toBe(true);
  });
});

describe("test-completion interstitials", () => {
  it("waits for results and triggers once after five unique completions", async () => {
    render(<TestRoute />);
    const complete = screen.getByRole("button", { name: "Complete test" });

    for (let index = 0; index < 5; index += 1) fireEvent.click(complete);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(await screen.findByRole("dialog")).toHaveAccessibleName("ADVERTISEMENT");
    expect(screen.getByRole("complementary", { name: "ADVERTISEMENT" })).toHaveTextContent(
      "Reserved ad space",
    );
    expect(window.localStorage.getItem("eyertype.ads.test-completions.v1")).toBe("5");
    expect(window.localStorage.getItem("eyertype.ads.test-interstitial-pending.v1")).toBe(
      "false",
    );
  });

  it("does not trigger before the configured five-test interval", () => {
    render(<TestRoute />);
    const complete = screen.getByRole("button", { name: "Complete test" });

    for (let index = 0; index < 4; index += 1) fireEvent.click(complete);
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deduplicates completion callbacks with the same id", () => {
    function DuplicateCompletion() {
      const { recordCompletedTest } = useAdManager();
      return (
        <button type="button" onClick={() => recordCompletedTest("same-run")}>
          Complete
        </button>
      );
    }

    render(
      <MemoryRouter
        initialEntries={["/test"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AdManager>
          <DuplicateCompletion />
        </AdManager>
      </MemoryRouter>,
    );
    const complete = screen.getByRole("button", { name: "Complete" });
    fireEvent.click(complete);
    fireEvent.click(complete);

    expect(window.localStorage.getItem("eyertype.ads.test-completions.v1")).toBe("1");
  });
});

describe("leaderboard interstitial frequency cap", () => {
  it("shows once per cap window and lets the leaderboard open on repeat visits", async () => {
    vi.useFakeTimers();
    render(<LeaderboardRoutes />);

    expect(screen.getByRole("dialog")).toHaveAccessibleName("ADVERTISEMENT");
    expect(screen.getByRole("heading", { name: "Leaderboard" })).toBeInTheDocument();

    for (let second = 0; second < 6; second += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Close advertisement" }));
    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    fireEvent.click(screen.getByRole("link", { name: "Leaderboard" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Leaderboard" })).toBeInTheDocument();
  });

  it("opens the leaderboard normally when provider inventory is empty", async () => {
    const adapter: AdProviderAdapter = {
      loadAd: vi.fn().mockResolvedValue(null),
    };

    render(
      <AdProvider adapter={adapter}>
        <MemoryRouter
          initialEntries={["/leaderboard"]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <AdManager>
            <h1>Leaderboard</h1>
          </AdManager>
        </MemoryRouter>
      </AdProvider>,
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Leaderboard" })).toBeInTheDocument();
    expect(adapter.loadAd).toHaveBeenCalledWith(
      expect.objectContaining({ id: "leaderboard_interstitial" }),
    );
  });
});
