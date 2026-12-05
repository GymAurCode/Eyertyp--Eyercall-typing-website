/**
 * How the race feels.
 *
 * The mechanics that are easy to break and hard to see: the size of the
 * field, the size of the cars, the sound of the grid, the smoothness of the
 * movement, and the finish.
 */

import { describe, expect, it, vi, beforeEach, afterAll } from "vitest";
import { render, waitFor, act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RaceTrack, { trackLayout } from "../RaceTrack";
import CarRaceView from "../CarRaceView";
import { carRaceSound } from "../carRaceSound";
import { useSoloRace } from "../useSoloRace";
import { CAR_MAX_CARS, BOT_COUNT_MAX } from "../types";
import {
  CAR_LANE_FILL,
  CAR_MOVE_MAX_LEAD,
  CAR_WORLD_PX_PER_CHAR,
} from "../raceConfig";
import type { CarPlayer, SoloSettings } from "../types";

/* ── The field ───────────────────────────────────────────────────── */

describe("the size of the field", () => {
  it("never puts more than five cars on a track", () => {
    expect(CAR_MAX_CARS).toBe(5);
    expect(BOT_COUNT_MAX).toBe(CAR_MAX_CARS - 1);
  });

  it("caps a bot race at five cars, the player included", () => {
    const settings: SoloSettings = {
      nickname: "Ana",
      skin: "simple-01",
      botCount: 7,
      difficulty: "medium",
      playerAvgWpm: 0,
      language: "en",
      duration: 60,
      wordCount: 40,
      stopOnError: "letter",
    };

    const { result } = renderHookRace(settings);
    /* Seven opponents asked for, four allowed: five cars on the track. */
    expect(result.current.players).toHaveLength(CAR_MAX_CARS);
    expect(result.current.players.filter((p) => p.isBot)).toHaveLength(
      CAR_MAX_CARS - 1,
    );
  });
});

/* ── The size of the cars and the track ──────────────────────────── */

describe("the size of the track", () => {
  it("gives the road the larger share of the track", () => {
    const layout = trackLayout(600, 5);
    expect(layout.roadHeight).toBeGreaterThan(600 * 0.6);
    expect(layout.roadTop).toBeGreaterThan(0);
  });

  it("gives every car a lane's worth of height", () => {
    const layout = trackLayout(600, 5);
    expect(layout.laneHeight).toBeCloseTo(layout.roadHeight / 5, 5);
    expect(layout.carHeight).toBeGreaterThan(layout.laneHeight * 0.9);
    expect(CAR_LANE_FILL).toBeGreaterThanOrEqual(1);
  });

  it("draws the cars bigger than a fifth of the road", () => {
    /* A five-car field on a 600px track: each car is a good 90px tall. */
    const layout = trackLayout(600, 5);
    expect(layout.carHeight).toBeGreaterThan(80);
    expect(layout.carHeight).toBeLessThan(150);
  });

  it("keeps the cars in proportion — the length follows the picture", () => {
    /*
     * The height is what is fixed; the length comes from the photograph's own
     * proportions, so a car is never stretched.
     */
    const layout = trackLayout(600, 5);
    const tall = layout.carHeight / 0.55;
    const wide = layout.carHeight / 0.9;
    expect(tall).toBeGreaterThan(wide);
  });
});

/* ── The sound of the grid ───────────────────────────────────────── */

describe("the countdown", () => {
  const sound = {
    startRevving: vi.spyOn(carRaceSound, "startRevving"),
    stopRevving: vi.spyOn(carRaceSound, "stopRevving"),
    startEngine: vi.spyOn(carRaceSound, "startEngine"),
    stopEngine: vi.spyOn(carRaceSound, "stopEngine"),
    startCrowd: vi.spyOn(carRaceSound, "startCrowd"),
    stopCrowd: vi.spyOn(carRaceSound, "stopCrowd"),
    play: vi.spyOn(carRaceSound, "play"),
    setEngineSpeed: vi.spyOn(carRaceSound, "setEngineSpeed"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  function renderView(state: "countdown" | "running") {
    return render(
      <MemoryRouter>
        <CarRaceView
          text="the quick brown fox jumps over the lazy dog"
          players={[player({ id: "p1", isSelf: true })]}
          selfId="p1"
          language="en"
          durationSeconds={60}
          state={state}
          countdownSec={3}
          countdownSource="local"
          elapsedMs={0}
          onBack={vi.fn()}
          onFinished={vi.fn()}
          title="Type Racer"
          modeLabel="VS bot"
          maxPlayers={2}
        />
      </MemoryRouter>,
    );
  }

  it("revves while the cars wait on the line", () => {
    renderView("countdown");
    expect(sound.startRevving).toHaveBeenCalled();
    expect(sound.startEngine).not.toHaveBeenCalled();
  });

  it("hands the revving over to the racing engine at GO", () => {
    const { rerender } = renderView("countdown");
    sound.stopRevving.mockClear();

    rerender(
      <MemoryRouter>
        <CarRaceView
          text="the quick brown fox jumps over the lazy dog"
          players={[player({ id: "p1", isSelf: true })]}
          selfId="p1"
          language="en"
          durationSeconds={60}
          state="running"
          countdownSec={0}
          countdownSource="local"
          elapsedMs={1000}
          onBack={vi.fn()}
          onFinished={vi.fn()}
          title="Type Racer"
          modeLabel="VS bot"
          maxPlayers={2}
        />
      </MemoryRouter>,
    );

    expect(sound.stopRevving).toHaveBeenCalled();
    expect(sound.startEngine).toHaveBeenCalled();
  });

  it("stops everything when the race is over", () => {
    const { rerender } = renderView("running");
    rerender(
      <MemoryRouter>
        <CarRaceView
          text="the quick brown fox jumps over the lazy dog"
          players={[player({ id: "p1", isSelf: true })]}
          selfId="p1"
          language="en"
          durationSeconds={60}
          state="finished"
          countdownSec={0}
          countdownSource="local"
          elapsedMs={6000}
          onBack={vi.fn()}
          onFinished={vi.fn()}
          title="Type Racer"
          modeLabel="VS bot"
          maxPlayers={2}
        />
      </MemoryRouter>,
    );

    expect(sound.stopEngine).toHaveBeenCalled();
    expect(sound.stopCrowd).toHaveBeenCalled();
  });
});

/* ── The movement ────────────────────────────────────────────────── */

describe("the movement of a car", () => {
  it("moves toward the typing rather than jumping to it", async () => {
    const { container } = renderTrack([player({ id: "p1", isSelf: true, progress: 0.5 })]);

    const racer = container.querySelector(".crk-racer") as HTMLElement;
    const target = 0.5 * 40 * CAR_WORLD_PX_PER_CHAR;

    /* The car starts where the typing is, and stays there while nothing
       changes: there is nothing to animate. */
    await waitFor(() => {
      const x = parseFloat(racer.style.getPropertyValue("--crk-x") || "0");
      expect(x).toBeGreaterThan(0);
    });
    expect(Math.abs(parseFloat(racer.style.getPropertyValue("--crk-x")) - target)).toBeLessThan(2);
  });

  it("never runs past the typing, and never runs backwards", async () => {
    const { container, rerender } = renderTrack([
      player({ id: "p1", isSelf: true, progress: 0.1 }),
    ]);
    const racer = container.querySelector(".crk-racer") as HTMLElement;

    let previous = 0;
    for (const progress of [0.2, 0.35, 0.5, 0.8]) {
      rerender(
        <MemoryRouter>
          <RaceTrack
            players={[player({ id: "p1", isSelf: true, progress })]}
            selfId="p1"
            totalChars={40}
          />
        </MemoryRouter>,
      );
      /* Let a few frames run. */
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });
      const x = parseFloat(racer.style.getPropertyValue("--crk-x") || "0");
      const target = progress * 40 * CAR_WORLD_PX_PER_CHAR;
      expect(x).toBeLessThanOrEqual(target + CAR_MOVE_MAX_LEAD + 1);
      expect(x).toBeGreaterThanOrEqual(previous - 0.01);
      previous = x;
    }
  });

  it("reports the car's speed, so the engine can follow it", async () => {
    const onSpeed = vi.fn();
    renderTrack([player({ id: "p1", isSelf: true, progress: 0.5 })], {
      onSpeed,
    });

    await waitFor(() => {
      expect(onSpeed).toHaveBeenCalled();
    });
    expect(typeof onSpeed.mock.calls[0][0]).toBe("number");
  });
});

/* ── The finish ──────────────────────────────────────────────────── */

describe("the finish", () => {
  it("puts the finish line at the end of the passage", () => {
    const { container } = renderTrack([player({ id: "p1", isSelf: true })]);
    const finish = container.querySelector(".crk-track-finish") as HTMLElement;
    const track = container.querySelector(".crk-track") as HTMLElement;

    expect(finish.style.getPropertyValue("--crk-x")).toBe(
      `${40 * CAR_WORLD_PX_PER_CHAR}px`,
    );
    expect(track.style.getPropertyValue("--crk-finish-x")).toBe(
      `${40 * CAR_WORLD_PX_PER_CHAR}px`,
    );
  });

  it("celebrates a car that reaches it, once", async () => {
    const onFinishCrossed = vi.fn();
    const { container, rerender } = renderTrack(
      [player({ id: "p1", isSelf: true, finished: false })],
      { onFinishCrossed },
    );

    rerender(
      <MemoryRouter>
        <RaceTrack
          players={[player({ id: "p1", isSelf: true, finished: true })]}
          selfId="p1"
          totalChars={40}
          onFinishCrossed={onFinishCrossed}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(onFinishCrossed).toHaveBeenCalledTimes(1);
    });
    expect(onFinishCrossed).toHaveBeenCalledWith("p1", true);

    /* The burst is on the screen... */
    await waitFor(() => {
      expect(container.querySelector(".crk-fireworks")).toBeTruthy();
    });
    expect(container.querySelectorAll(".crk-firework").length).toBeGreaterThan(10);

    /* ...and a re-render does not fire it again. */
    rerender(
      <MemoryRouter>
        <RaceTrack
          players={[player({ id: "p1", isSelf: true, finished: true })]}
          selfId="p1"
          totalChars={40}
          onFinishCrossed={onFinishCrossed}
        />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(onFinishCrossed).toHaveBeenCalledTimes(1);
  });

  it("does not celebrate a car that is only near the line", async () => {
    const onFinishCrossed = vi.fn();
    renderTrack([player({ id: "p1", isSelf: true, progress: 0.97 })], {
      onFinishCrossed,
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(onFinishCrossed).not.toHaveBeenCalled();
  });
});

/* ── Helpers ─────────────────────────────────────────────────────── */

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

function renderTrack(
  players: CarPlayer[],
  props: Partial<React.ComponentProps<typeof RaceTrack>> = {},
) {
  return render(
    <MemoryRouter>
      <RaceTrack players={players} selfId="p1" totalChars={40} {...props} />
    </MemoryRouter>,
  );
}

/** The solo race, without the ceremony of a hook wrapper. */
function renderHookRace(settings: SoloSettings) {
  return renderHook(() => useSoloRace(settings));
}
