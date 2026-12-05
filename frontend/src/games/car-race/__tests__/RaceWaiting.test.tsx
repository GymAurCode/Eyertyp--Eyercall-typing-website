/**
 * The waiting room.
 *
 * A room is only useful if the people in it can find each other, so the code,
 * the invite link and the grid are the things this screen has to get right.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RaceWaiting from "../RaceWaiting";
import type { CarPlayer } from "../types";

function player(over: Partial<CarPlayer> = {}): CarPlayer {
  return {
    id: "p1",
    nickname: "Ana",
    skin: "classic-red",
    isBot: false,
    isSelf: false,
    connected: true,
    wpm: 0,
    rawWpm: 0,
    accuracy: 100,
    progress: 0,
    errors: 0,
    finished: false,
    ...over,
  };
}

function renderWaiting(props: Partial<React.ComponentProps<typeof RaceWaiting>> = {}) {
  const defaults = {
    name: "Saturday race",
    code: "ABC123",
    invitePath: "/games/car-race/race?mode=friends&room=ABC123",
    players: [player({ id: "p1", nickname: "Ana" })],
    maxPlayers: 4,
    isHost: true,
    onStart: vi.fn(),
    onLeave: vi.fn(),
    modeLabel: "Multiplayer",
  };

  return {
    ...render(<RaceWaiting {...defaults} {...props} />),
    props: { ...defaults, ...props },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the room", () => {
  it("names the room and shows its code", () => {
    renderWaiting();
    expect(screen.getByRole("heading", { name: /saturday race/i })).toBeInTheDocument();
    expect(screen.getByText("ABC123")).toBeInTheDocument();
  });

  it("lists the racers", () => {
    renderWaiting({
      players: [
        player({ id: "p1", nickname: "Ana" }),
        player({ id: "b1", nickname: "TurboTariq", isBot: true }),
      ],
    });
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("TurboTariq")).toBeInTheDocument();
  });

  it("shows the empty seats", () => {
    renderWaiting({ players: [player()], maxPlayers: 3 });
    expect(screen.getAllByText("Empty seat")).toHaveLength(2);
  });

  it("shows the invite link", () => {
    renderWaiting();
    const link = screen.getByText(/car-race\/race\?mode=friends&room=ABC123/);
    expect(link).toBeInTheDocument();
  });
});

describe("starting", () => {
  it("offers the host a start button", () => {
    const onStart = vi.fn();
    renderWaiting({ onStart });
    fireEvent.click(screen.getByRole("button", { name: /start the race/i }));
    expect(onStart).toHaveBeenCalled();
  });

  it("does not offer it to anybody else", () => {
    renderWaiting({ isHost: false });
    expect(screen.queryByRole("button", { name: /start the race/i })).toBeNull();
    expect(screen.getByText(/the host starts the race/i)).toBeInTheDocument();
  });

  it("always offers a way out", () => {
    const onLeave = vi.fn();
    renderWaiting({ onLeave });
    fireEvent.click(screen.getByRole("button", { name: /leave the room/i }));
    expect(onLeave).toHaveBeenCalled();
  });
});
