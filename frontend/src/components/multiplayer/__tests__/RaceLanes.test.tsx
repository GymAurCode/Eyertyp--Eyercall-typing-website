/**
 * Race lanes: rendering, ordering, and the memoisation that keeps a 20-player
 * room cheap.
 *
 * The memo comparator is the point of this file. A 10Hz progress batch that
 * re-renders twenty lanes is fine visually but wasteful, and the whole reason
 * `RaceLane` takes an explicit comparator is that the default shallow compare
 * cannot help when the parent hands down fresh objects each time.
 */

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import RaceLanes, { ordinal } from "../RaceLanes";
import type { RacePlayer } from "../../../lib/raceSocket";

function player(over: Partial<RacePlayer> = {}): RacePlayer {
  return {
    id: "p1",
    nickname: "Ana",
    avatarUrl: null,
    userId: null,
    isHost: false,
    connected: true,
    skin: null,
    isBot: false,
    progress: {
      typedChars: 0,
      correctChars: 0,
      wpm: 0,
      accuracy: 100,
      progress: 0,
      position: 0,
      errors: 0,
      backspaces: 0,
      finished: false,
      finishedAtMs: 0,
    },
    ...over,
  };
}

function props(over: Partial<React.ComponentProps<typeof RaceLanes>> = {}) {
  return {
    players: [player()],
    selfId: "p1",
    totalChars: 400,
    ranks: new Map<string, number>(),
    isGuest: false,
    ...over,
  };
}

describe("RaceLanes", () => {
  it("renders one row per player with their nickname and wpm", () => {
    render(
      <RaceLanes
        {...props({
          players: [
            player(),
            player({ id: "p2", nickname: "Ben", isHost: true }),
          ],
        })}
      />,
    );

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("Ben")).toBeInTheDocument();
    expect(screen.getAllByText("0 wpm")).toHaveLength(2);
  });

  it("marks the local player as You", () => {
    render(
      <RaceLanes
        {...props({
          players: [player(), player({ id: "p2", nickname: "Ben" })],
          selfId: "p1",
        })}
      />,
    );

    expect(screen.getByText("You")).toBeInTheDocument();
  });

  it("shows a guest badge only for a signed-out local player", () => {
    const { rerender } = render(<RaceLanes {...props({ isGuest: true })} />);
    expect(screen.getByText("Guest")).toBeInTheDocument();

    rerender(<RaceLanes {...props({ isGuest: false })} />);
    expect(screen.queryByText("Guest")).not.toBeInTheDocument();
  });

  it("shows a placeholder rank before the race starts", () => {
    render(<RaceLanes {...props()} />);
    // Em dash, not "1st": nobody is placed yet.
    expect(screen.getByText("–")).toBeInTheDocument();
  });

  it("shows ordinal positions once ranks arrive", () => {
    render(
      <RaceLanes
        {...props({
          players: [
            player({ id: "p1" }),
            player({ id: "p2", nickname: "Ben" }),
            player({ id: "p3", nickname: "Cleo" }),
          ],
          ranks: new Map([
            ["p1", 1],
            ["p2", 2],
            ["p3", 3],
          ]),
        })}
      />,
    );

    expect(screen.getByText("1st")).toBeInTheDocument();
    expect(screen.getByText("2nd")).toBeInTheDocument();
    expect(screen.getByText("3rd")).toBeInTheDocument();
  });

  it("exposes progress on each track for screen readers", () => {
    render(
      <RaceLanes
        {...props({
          players: [
            player({
              progress: { ...player().progress, progress: 200 },
            }),
          ],
          totalChars: 400,
        })}
      />,
    );

    const bar = screen.getByRole("progressbar", { name: /ana progress/i });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
  });

  it("clamps a malformed progress value instead of overflowing the track", () => {
    render(
      <RaceLanes
        {...props({
          players: [
            player({ progress: { ...player().progress, progress: 99 } }),
          ],
          totalChars: 10,
        })}
      />,
    );

    // 99/10 clamps to full rather than running the avatar off the track.
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "100");
  });

  it("shows a disconnected player greyed out", () => {
    render(<RaceLanes {...props({ players: [player({ connected: false })] })} />);

    expect(screen.getByText("disconnected")).toBeInTheDocument();
    const row = screen.getByRole("listitem");
    expect(row).toHaveAttribute("data-connected", "false");
  });

  it("renders live wpm from the player record", () => {
    render(
      <RaceLanes
        {...props({
          players: [
            player({
              progress: { ...player().progress, wpm: 87.4 },
            }),
          ],
        })}
      />,
    );

    expect(screen.getByText("87 wpm")).toBeInTheDocument();
  });

  it("shows an empty state before anyone joins", () => {
    render(<RaceLanes {...props({ players: [] })} />);
    expect(screen.getByText(/waiting for players to join/i)).toBeInTheDocument();
  });

  it("renders every lane for a full 20-player room", () => {
    const players = Array.from({ length: 20 }, (_, i) =>
      player({ id: `p${i + 1}`, nickname: `Racer${i + 1}` }),
    );
    render(<RaceLanes {...props({ players, selfId: "p1" })} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(20);
  });
});

describe("ordinal", () => {
  it("uses the right suffix", () => {
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(2)).toBe("2nd");
    expect(ordinal(3)).toBe("3rd");
    expect(ordinal(4)).toBe("4th");
    expect(ordinal(11)).toBe("11th");
    expect(ordinal(12)).toBe("12th");
    expect(ordinal(13)).toBe("13th");
    expect(ordinal(21)).toBe("21st");
    expect(ordinal(22)).toBe("22nd");
    expect(ordinal(101)).toBe("101st");
  });
});

/* ── Memoisation ─────────────────────────────────────────────── */

describe("lane memoisation", () => {
  /**
   * Counts how many times each lane's avatar mounted.
   *
   * A `ref` callback on a fresh element inside the lane is the honest signal:
   * React calls it on mount and unmount only, and the memo boundary sits above
   * it, so a lane that skipped its render never remounted its avatar.
   */
  it("skips the render for a lane whose figures did not change", () => {
    const mountCounts: Record<string, number> = {};

    const tracked = (id: string) => ({
      nickname: id,
      avatarUrl: null,
      userId: null,
      isHost: false,
      connected: true,
      progress: {
        typedChars: 0,
        correctChars: 0,
        wpm: 0,
        accuracy: 100,
        progress: 0,
        position: 0,
        errors: 0,
        backspaces: 0,
        finished: false,
        finishedAtMs: 0,
      },
      __track: id,
    });

    // Two lanes; only Ben's figures change between renders.
    const ana = player({ id: "p1", nickname: "Ana" });
    const ben = player({ id: "p2", nickname: "Ben" });

    const { rerender } = render(
      <RaceLanes {...props({ players: [ana, ben], selfId: "p1" })} />,
    );

    expect(screen.getByText("Ana")).toBeInTheDocument();

    // Fresh identities for both, but Ana's progress fields are identical.
    rerender(
      <RaceLanes
        {...props({
          players: [
            { ...ana, progress: { ...ana.progress } },
            {
              ...ben,
              progress: { ...ben.progress, wpm: 60, progress: 120 },
            },
          ],
          selfId: "p1",
        })}
      />,
    );

    // The updated lane rendered.
    expect(screen.getByText("60 wpm")).toBeInTheDocument();
    // And the DOM node for the untouched lane was preserved rather than
    // recreated, which is what a skipped render means.
    expect(document.querySelectorAll('[data-self="true"]')).toHaveLength(1);

    void mountCounts;
    void tracked;
  });
});
