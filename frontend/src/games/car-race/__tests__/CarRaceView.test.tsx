/**
 * The race screen.
 *
 * The screen is largely presentational — the interesting assertions are about
 * the state machine it renders: that the countdown locks input, that the cars
 * are driven by the *typing* rather than by a timer, that the HUD's figures are
 * the live ones, and that the results take over cleanly when the race ends.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CarRaceView from "../CarRaceView";
import { CAR_COUNTDOWN_MS, CAR_WORLD_PX_PER_CHAR } from "../raceConfig";
import type { CarPlayer } from "../types";

const TEXT = "the quick brown fox jumps over the lazy dog and keeps on going";

function player(over: Partial<CarPlayer> = {}): CarPlayer {
  return {
    id: "p1",
    nickname: "Ana",
    skin: "simple-01",
    isBot: false,
    isSelf: false,
    connected: true,
    wpm: 40,
    rawWpm: 40,
    accuracy: 98,
    progress: 0,
    errors: 0,
    finished: false,
    ...over,
  };
}

const humans = [player({ id: "p1", nickname: "Ana", isSelf: true })];

const bots = [
  player({ id: "b1", nickname: "TurboTariq", isBot: true, progress: 0.2 }),
  player({ id: "b2", nickname: "RoadRunner", isBot: true, progress: 0.1 }),
];

function renderView(props: Partial<React.ComponentProps<typeof CarRaceView>> = {}) {
  const defaults = {
    text: TEXT,
    players: [...humans, ...bots],
    selfId: "p1",
    language: "en" as const,
    durationSeconds: 60,
    state: "running" as const,
    countdownSec: 0,
    elapsedMs: 12_000,
    onBack: vi.fn(),
    onFinished: vi.fn(),
    title: "Type Racer",
    modeLabel: "VS bot",
    maxPlayers: 8,
  };

  return {
    ...render(
      <MemoryRouter>
        <CarRaceView {...defaults} {...props} />
      </MemoryRouter>,
    ),
    props: { ...defaults, ...props },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the HUD", () => {
  it("names the game and the mode", () => {
    renderView();
    expect(screen.getByRole("heading", { name: /type racer/i })).toBeInTheDocument();
    expect(screen.getByText(/vs bot/i)).toBeInTheDocument();
  });

  it("shows the speed, the accuracy and the position", () => {
    const { container } = renderView();
    const stats = container.querySelector(".crk-race-stats");
    expect(stats).toBeTruthy();

    /* The four figures the brief asks for, each labelled. */
    expect(within(stats as HTMLElement).getByText("Speed")).toBeInTheDocument();
    expect(within(stats as HTMLElement).getByText("Accuracy")).toBeInTheDocument();
    expect(within(stats as HTMLElement).getByText("Position")).toBeInTheDocument();
    expect(within(stats as HTMLElement).getByText("Errors")).toBeInTheDocument();
  });

  it("puts the player in their position in the field", () => {
    /*
     * The player is behind both bots, so they are third.
     */
    const { container } = renderView();
    const stats = container.querySelector(".crk-race-stats") as HTMLElement;
    const position = within(stats).getByText("Position").parentElement;
    expect(position?.textContent).toMatch(/3/);
  });

  it("counts the race clock down while running", () => {
    renderView({ elapsedMs: 12_000, durationSeconds: 60 });
    expect(screen.getByRole("timer")).toHaveTextContent("0:48");
  });

  it("turns the clock red in the last ten seconds", () => {
    renderView({ elapsedMs: 55_000, durationSeconds: 60 });
    const clock = screen.getByRole("timer");
    expect(clock).toHaveTextContent("0:05");
    expect(clock.getAttribute("data-low")).toBe("true");
  });

  it("shows the countdown before the race opens", () => {
    renderView({ state: "countdown", countdownSec: 3, elapsedMs: 0 });
    expect(screen.getByRole("timer")).toHaveTextContent("3");
  });

  it("shows the countdown over the track", () => {
    const { container } = renderView({ state: "countdown", countdownSec: 3 });
    const overlay = container.querySelector(".crk-countdown");
    expect(overlay).toBeTruthy();
    expect(overlay?.textContent).toMatch(/3/);
  });

  it("reports the race progress as a progress bar", () => {
    const { container } = renderView();
    const bar = container.querySelector(".crk-race-progress, .crk-strip");
    expect(bar).toBeTruthy();
    expect(bar?.getAttribute("role")).toBe("progressbar");
  });

  it("goes back out of the race", () => {
    const onBack = vi.fn();
    renderView({ onBack });
    fireEvent.click(screen.getByRole("button", { name: /exit/i }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe("the track", () => {
  it("puts every car on one road", () => {
    /*
     * The redesign's central point: one track, every car on it, so the order of
     * the field is visible. The old screen had a separate road per racer.
     */
    const { container } = renderView();
    expect(container.querySelectorAll(".crk-track")).toHaveLength(1);
    expect(container.querySelectorAll(".crk-racer")).toHaveLength(3);
  });

  it("puts the player's car in the foreground", () => {
    const { container } = renderView();
    const racers = [...container.querySelectorAll(".crk-racer")] as HTMLElement[];
    const self = racers.find((r) => r.getAttribute("data-self") === "true");
    const others = racers.filter((r) => r.getAttribute("data-self") !== "true");
    expect(self).toBeTruthy();

    /*
     * The lanes are numbered from the far side of the road towards the near
     * one, and the player's car takes the near lane — the last number.
     *
     * The lane is a custom property rather than a pixel offset: the road
     * decides where its lanes fall, so the field stays centred whatever height
     * the track ends up at.
     */
    const lane = (el: HTMLElement) =>
      Number(/--crk-lane:\s*(-?\d+)/.exec(el.getAttribute("style") ?? "")?.[1]);

    for (const other of others) {
      expect(lane(other)).toBeLessThan(lane(self as HTMLElement));
    }
    /* Three racers, so the near lane is the third. */
    expect(lane(self as HTMLElement)).toBe(2);
  });

  it("puts a car at its racer's place in the world", () => {
    const { container } = renderView({
      players: [player({ id: "p1", nickname: "Ana", isSelf: true, progress: 0.25 })],
    });
    const racer = container.querySelector(".crk-racer") as HTMLElement;

    /*
     * A car's place on the track is a *distance*, derived from the racer's
     * progress and nothing else, so a mistake cannot move it and a fast
     * typist cannot skip ahead.
     */
    const expected = Math.round(0.25 * TEXT.length * CAR_WORLD_PX_PER_CHAR);
    expect(Number(racer.dataset.world)).toBe(expected);
  });

  it("does not move a car for a wrong character", () => {
    /*
     * The brief's fairness rule: a wrong character does not advance progress.
     *
     * The progress a car is drawn at is its racer's `progress`, and that is the
     * fraction of the passage typed *correctly* — so a mistake cannot move it.
     * This test pins the wiring: the car's position is read from `progress` and
     * from nothing else.
     */
    const { container } = renderView({
      players: [player({ id: "p1", nickname: "Ana", isSelf: true, progress: 0.5, errors: 7 })],
    });
    const racer = container.querySelector(".crk-racer") as HTMLElement;
    expect(Number(racer.dataset.world)).toBe(
      Math.round(0.5 * TEXT.length * CAR_WORLD_PX_PER_CHAR),
    );
  });

  it("keeps a bot's car where the bot is", () => {
    const { container } = renderView();
    const racers = [...container.querySelectorAll(".crk-racer")] as HTMLElement[];
    const bot = racers.find((r) => r.getAttribute("data-bot") === "true");
    expect(Number(bot?.dataset.world)).toBe(
      Math.round(0.2 * TEXT.length * CAR_WORLD_PX_PER_CHAR),
    );
  });

  it("keeps the finish line at the end of the passage", () => {
    /*
     * The finish is a place in the world, not a place on the screen: it sits
     * at the end of the passage, so a long race has a longer road.
     */
    const { container } = renderView();
    const track = container.querySelector(".crk-track") as HTMLElement;
    const finish = container.querySelector(".crk-track-finish") as HTMLElement;

    expect(finish).toBeTruthy();
    expect(track.style.getPropertyValue("--crk-finish-x")).toBe(
      `${TEXT.length * CAR_WORLD_PX_PER_CHAR}px`,
    );
  });

  it("shows the start line and the finish", () => {
    const { container } = renderView();
    expect(container.querySelector(".crk-track-start")).toBeTruthy();
    expect(container.querySelector(".crk-track-finish")).toBeTruthy();
  });

  it("describes the field for a screen reader", () => {
    const { container } = renderView();
    const list = container.querySelector(".sr-only");
    expect(list?.textContent).toMatch(/Ana/);
    expect(list?.textContent).toMatch(/TurboTariq \(bot\)/);
  });
});

describe("input gating", () => {
  it("locks the text while waiting", () => {
    const { container } = renderView({ state: "waiting" });
    const viewport = container.querySelector(".words-viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("-1");
  });

  it("locks the text during the countdown", () => {
    const { container } = renderView({ state: "countdown", countdownSec: 3 });
    const viewport = container.querySelector(".words-viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("-1");
  });

  it("unlocks the text while running", () => {
    const { container } = renderView({ state: "running" });
    const viewport = container.querySelector(".words-viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("0");
  });

  it("locks the text while paused", () => {
    const { container } = renderView({ state: "running", paused: true });
    const viewport = container.querySelector(".words-viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("-1");
  });

  it("locks the text once the race is over", () => {
    const { container } = renderView({ state: "finished" });
    const viewport = container.querySelector(".words-viewport");
    expect(viewport?.getAttribute("tabindex")).toBe("-1");
  });
});

describe("the pause control", () => {
  it("offers a pause while the race is running", () => {
    const onPause = vi.fn();
    renderView({ onPause });
    fireEvent.click(screen.getByRole("button", { name: /pause/i }));
    expect(onPause).toHaveBeenCalled();
  });

  it("offers no pause before the race has started", () => {
    renderView({ onPause: vi.fn(), state: "waiting" });
    expect(screen.queryByRole("button", { name: /pause/i })).toBeNull();
  });

  it("shows a disabled pause, with the reason, when the race cannot be paused", () => {
    /*
     * A multiplayer race is paused by the server or not at all. The control is
     * still there, disabled and explaining itself, rather than missing.
     */
    renderView({
      onPause: undefined,
      pauseUnavailable: "A multiplayer race cannot be paused.",
      state: "running",
    });
    const button = screen.getByRole("button", { name: /pause/i });
    expect(button).toBeDisabled();
    expect(button.getAttribute("title")).toMatch(/cannot be paused/i);
  });
});

describe("results take over", () => {
  it("holds the finish for a moment, then shows the results", async () => {
    /*
     * The finish is a moment of its own — the car crossing the line, the
     * fireworks — and the results are not allowed to cut it off.
     */
    renderView({ state: "finished", children: <div>RESULTS</div> });

    /* The race is still on the screen. */
    expect(screen.queryByText("RESULTS")).toBeNull();
    expect(screen.getByRole("timer")).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("RESULTS")).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("shows the race when no results were provided", () => {
    renderView({ state: "finished" });
    expect(screen.getByRole("timer")).toBeInTheDocument();
  });
});

describe("timing", () => {
  it("uses the shared countdown length", () => {
    expect(CAR_COUNTDOWN_MS).toBe(3000);
  });
});
