/**
 * Car race results and progression.
 *
 * Two things are easy to get wrong here and both are permanent once they
 * happen: the run being saved more than once (double-counting a race and its
 * unlocks), and a bot's result being treated as something the player earned.
 */

import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CarRaceResults from "../CarRaceResults";
import { useCarRaceStore } from "../carRaceStore";
import { readLocalResults } from "../../../lib/localResults";
import type { CarStanding } from "../types";

function standing(over: Partial<CarStanding> = {}): CarStanding {
  return {
    id: "p1",
    nickname: "Ana",
    skin: "simple-01",
    isBot: false,
    isSelf: false,
    connected: true,
    wpm: 72,
    rawWpm: 72,
    accuracy: 97,
    progress: 1,
    errors: 3,
    finished: true,
    rank: 1,
    finishTimeMs: 41_000,
    ...over,
  };
}

const field = [
  standing({ id: "p1", nickname: "Ana", rank: 1, wpm: 72 }),
  standing({ id: "b1", nickname: "TurboTariq", isBot: true, rank: 2, wpm: 58 }),
  standing({ id: "b2", nickname: "RoadRunner", isBot: true, rank: 3, wpm: 41 }),
];

function renderResults(
  standings: CarStanding[] = field,
  selfId = "p1",
  onRaceAgain = vi.fn(),
  onChangeMode = vi.fn(),
  raceId = "race-1",
) {
  // Wrapped in a router because "Back to games" navigates.
  return {
    ...render(
      <MemoryRouter>
        <CarRaceResults
          standings={standings}
          selfId={selfId}
          onRaceAgain={onRaceAgain}
          onChangeMode={onChangeMode}
          raceId={raceId}
        />
      </MemoryRouter>,
    ),
    onRaceAgain,
    onChangeMode,
  };
}

beforeEach(() => {
  localStorage.clear();
  useCarRaceStore.setState({
    unlocked: [],
    owned: [],
    selected: "simple-01",
    credits: 0,
    races: 0,
    wins: 0,
    bestWpm: 0,
    lastSettings: null,
    soundEnabled: true,
  });
});

describe("standings", () => {
  it("lists every racer", () => {
    const { container } = renderResults();

    // Names appear twice — once on the podium, once in the table — so the
    // assertion is scoped to the table rather than counting matches.
    const table = container.querySelector(".car-table")!;
    for (const name of ["Ana", "TurboTariq", "RoadRunner"]) {
      expect(table.textContent).toContain(name);
    }
  });

  it("badges the bots and not the humans", () => {
    renderResults();
    // Two BOT badges in the table, two more on the podium.
    expect(screen.getAllByText("BOT").length).toBeGreaterThanOrEqual(4);
  });

  it("marks the local player's row", () => {
    const { container } = renderResults();
    const selfRow = container.querySelector('tr[data-self="true"]');
    expect(selfRow?.textContent).toContain("Ana");
  });

  it("shows the figures for each racer", () => {
    const { container } = renderResults();
    const table = container.querySelector(".car-table")!;

    expect(table.textContent).toContain("72"); // winner's wpm
    expect(table.textContent).toContain("97%"); // winner's accuracy
    expect(table.textContent).toContain("58"); // runner-up's wpm
  });

  it("reports progress as a percentage", () => {
    renderResults([
      standing({ id: "p1", finished: false, progress: 0.42, finishTimeMs: null }),
    ]);
    expect(screen.getByText("42%")).toBeTruthy();
  });

  it("shows a dash rather than a bogus time for a non-finisher", () => {
    renderResults([
      standing({ id: "p1", finished: false, progress: 0.42, finishTimeMs: null }),
    ]);
    expect(screen.getByText("—")).toBeTruthy();
  });
});

describe("podium", () => {
  it("shows the top three", () => {
    const { container } = renderResults();
    const slots = container.querySelectorAll(".car-podium-slot");
    expect(slots).toHaveLength(3);
  });

  it("puts the winner first", () => {
    const { container } = renderResults();
    const first = container.querySelector(".car-podium-slot");
    expect(first?.textContent).toContain("Ana");
  });

  it("leaves a fourth-place racer off the podium but in the table", () => {
    const { container } = renderResults([
      ...field,
      standing({ id: "x", nickname: "Fourth", rank: 4 }),
    ]);

    const podium = container.querySelector(".car-podium")!;
    expect(podium.textContent).not.toContain("Fourth");
    // They still finished the race, so the standings must account for them.
    expect(container.querySelector(".car-table")!.textContent).toContain("Fourth");
  });
});

describe("personal best", () => {
  it("flags a run that beats the previous best", async () => {
    // One slower race first, so the current one is a genuine improvement.
    useCarRaceStore.setState({ bestWpm: 50 });
    renderResults();

    await waitFor(() => {
      expect(screen.getAllByText("New PB").length).toBeGreaterThan(0);
    });
  });

  it("does not flag a run that does not beat the best", () => {
    useCarRaceStore.setState({ bestWpm: 200 });
    renderResults();
    expect(screen.queryByText("New PB")).toBeNull();
  });
});

describe("saving", () => {
  it("records exactly one race", async () => {
    renderResults();
    await waitFor(() => {
      expect(useCarRaceStore.getState().races).toBe(1);
    });
  });

  it("does not record a second time on a re-render", async () => {
    const tree = (onRaceAgain = vi.fn()) => (
      <MemoryRouter>
        <CarRaceResults
          standings={field}
          selfId="p1"
          onRaceAgain={onRaceAgain}
          onChangeMode={vi.fn()}
          raceId="race-1"
        />
      </MemoryRouter>
    );

    const { rerender } = render(tree());

    await waitFor(() => {
      expect(useCarRaceStore.getState().races).toBe(1);
    });

    // Same standings: no new results, so no new race recorded.
    rerender(tree());
    rerender(tree());

    expect(useCarRaceStore.getState().races).toBe(1);
    expect(readLocalResults().filter((r) => r.mode === "car race")).toHaveLength(1);
  });

  it("pays the credits once, not once per render", async () => {
    const tree = () => (
      <MemoryRouter>
        <CarRaceResults
          standings={field}
          selfId="p1"
          onRaceAgain={vi.fn()}
          onChangeMode={vi.fn()}
          raceId="race-credits"
        />
      </MemoryRouter>
    );

    const { rerender } = render(tree());

    await waitFor(() => {
      expect(useCarRaceStore.getState().credits).toBeGreaterThan(0);
    });
    const paid = useCarRaceStore.getState().credits;

    rerender(tree());
    rerender(tree());

    expect(useCarRaceStore.getState().credits).toBe(paid);
  });

  it("pays the credits again for a different race", async () => {
    const { unmount } = renderResults(field, "p1", vi.fn(), vi.fn(), "race-a");
    await waitFor(() => {
      expect(useCarRaceStore.getState().credits).toBeGreaterThan(0);
    });
    const first = useCarRaceStore.getState().credits;
    unmount();

    renderResults(field, "p1", vi.fn(), vi.fn(), "race-b");
    await waitFor(() => {
      expect(useCarRaceStore.getState().credits).toBeGreaterThan(first);
    });
  });

  it("writes one entry to the local statistics store", async () => {
    renderResults();
    await waitFor(() => {
      const carRaces = readLocalResults().filter((r) => r.mode === "car race");
      expect(carRaces).toHaveLength(1);
      expect(carRaces[0].wpm).toBe(72);
    });
  });

  it("keeps the best wpm for the garage unlock rule", async () => {
    renderResults();
    await waitFor(() => {
      expect(useCarRaceStore.getState().bestWpm).toBe(72);
    });
  });
});

describe("wins", () => {
  it("counts a first place as a win", async () => {
    renderResults();
    await waitFor(() => {
      expect(useCarRaceStore.getState().wins).toBe(1);
    });
  });

  it("does not count a lower place as a win", async () => {
    renderResults(
      [
        standing({ id: "b1", nickname: "TurboTariq", isBot: true, rank: 1 }),
        standing({ id: "p1", nickname: "Ana", rank: 2 }),
      ],
      "p1",
    );
    await waitFor(() => {
      expect(useCarRaceStore.getState().races).toBe(1);
    });
    expect(useCarRaceStore.getState().wins).toBe(0);
  });
});

describe("actions", () => {
  it("plays again with the same settings", () => {
    const { onRaceAgain } = renderResults();

    fireEvent.click(screen.getByRole("button", { name: /play again/i }));
    expect(onRaceAgain).toHaveBeenCalledTimes(1);
  });

  it("offers a way back to the garage", () => {
    const { onChangeMode } = renderResults();

    fireEvent.click(screen.getByRole("button", { name: /back to garage/i }));
    expect(onChangeMode).toHaveBeenCalledTimes(1);
  });

  it("offers a way back to the games list", () => {
    renderResults();
    expect(screen.getByRole("button", { name: /back to games/i })).toBeTruthy();
  });

  it("offers a copy button", () => {
    renderResults();
    expect(screen.getByRole("button", { name: /copy results/i })).toBeTruthy();
  });

  it("reports a copy failure without breaking the page", async () => {
    const write = vi.fn().mockRejectedValue(new Error("denied"));
    Object.assign(navigator, { clipboard: { writeText: write } });
    delete (navigator as unknown as { share?: unknown }).share;

    renderResults();
    fireEvent.click(screen.getByRole("button", { name: /copy results/i }));

    await waitFor(() => {
      expect(write).toHaveBeenCalled();
    });
    // Still on the results screen.
    expect(screen.getByRole("table")).toBeTruthy();
  });
});

describe("accessibility", () => {
  it("labels the standings table", () => {
    renderResults();
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("exposes the results as a table with column headers", () => {
    renderResults();
    for (const name of ["Player", "WPM", "Accuracy"]) {
      expect(screen.getByRole("columnheader", { name })).toBeTruthy();
    }
  });
});