/**
 * The race setup panel: the mode selector and the settings that mean
 * something for the chosen mode.
 *
 * The brief asks for three modes and only the settings that matter for the
 * one that is chosen.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RaceSetupPanel from "../RaceSetupPanel";
import type { CarRaceMode } from "../types";

function renderSetup(props: Partial<React.ComponentProps<typeof RaceSetupPanel>> = {}) {
  const defaults = {
    mode: "bot" as CarRaceMode,
    onMode: vi.fn(),
    botCount: 3,
    onBotCount: vi.fn(),
    difficulty: "medium" as const,
    onDifficulty: vi.fn(),
    wordCount: 40,
    onWordCount: vi.fn(),
    duration: 60,
    onDuration: vi.fn(),
    language: "en" as const,
    onLanguage: vi.fn(),
    stopOnError: "letter" as const,
    onStopOnError: vi.fn(),
    allowBots: true,
    onAllowBots: vi.fn(),
    online: true,
    joinCode: "",
    onJoinCode: vi.fn(),
    onJoin: vi.fn(),
    onQuickMatch: vi.fn(),
    onCreateRoom: vi.fn(),
    canRace: true,
  };

  return {
    ...render(
      <MemoryRouter>
        <RaceSetupPanel {...defaults} {...props} />
      </MemoryRouter>,
    ),
    props: { ...defaults, ...props },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the mode selector", () => {
  it("offers VS Bot, Multiplayer and Practice", () => {
    renderSetup();
    const modes = screen.getByRole("radiogroup", { name: /race mode/i });
    const names = within(modes)
      .getAllByRole("radio")
      .map((el) => el.textContent ?? "");
    expect(names.join(" ")).toMatch(/VS Bot/);
    expect(names.join(" ")).toMatch(/Multiplayer/);
    expect(names.join(" ")).toMatch(/Practice/);
  });

  it("marks the chosen mode", () => {
    renderSetup({ mode: "practice" });
    const modes = screen.getByRole("radiogroup", { name: /race mode/i });
    const checked = within(modes)
      .getAllByRole("radio")
      .filter((el) => el.getAttribute("aria-checked") === "true");
    expect(checked).toHaveLength(1);
    expect(checked[0].textContent).toMatch(/Practice/);
  });

  it("reports a mode change", () => {
    const onMode = vi.fn();
    renderSetup({ onMode });
    const modes = screen.getByRole("radiogroup", { name: /race mode/i });
    const multiplayer = within(modes)
      .getAllByRole("radio")
      .find((el) => /Multiplayer/.test(el.textContent ?? ""));
    fireEvent.click(multiplayer as HTMLElement);
    expect(onMode).toHaveBeenCalledWith("multiplayer");
  });
});

describe("the settings", () => {
  it("offers the difficulty only when there are opponents", () => {
    const { unmount } = renderSetup({ mode: "bot" });
    expect(screen.getByLabelText(/opponent difficulty/i)).toBeInTheDocument();
    unmount();

    renderSetup({ mode: "practice" });
    expect(screen.queryByLabelText(/opponent difficulty/i)).toBeNull();
  });

  it("offers the text length and the duration in every mode", () => {
    for (const mode of ["bot", "multiplayer", "practice"] as CarRaceMode[]) {
      const { unmount } = renderSetup({ mode });
      expect(screen.getByRole("radiogroup", { name: /text length/i })).toBeInTheDocument();
      expect(screen.getByRole("radiogroup", { name: /race duration/i })).toBeInTheDocument();
      unmount();
    }
  });

  it("offers the room controls only in multiplayer", () => {
    const { unmount } = renderSetup({ mode: "bot" });
    expect(screen.queryByRole("button", { name: /create a room/i })).toBeNull();
    unmount();

    renderSetup({ mode: "multiplayer" });
    expect(screen.getByRole("button", { name: /create a room/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /find a match/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/room code/i)).toBeInTheDocument();
  });

  it("changes the number of opponents", () => {
    const onBotCount = vi.fn();
    renderSetup({ onBotCount });
    fireEvent.click(screen.getByRole("button", { name: /more opponents/i }));
    expect(onBotCount).toHaveBeenCalledWith(4);
  });

  it("will not drop below one opponent", () => {
    renderSetup({ botCount: 1 });
    expect(screen.getByRole("button", { name: /fewer opponents/i })).toBeDisabled();
  });

  it("will not go above seven opponents", () => {
    renderSetup({ botCount: 7 });
    expect(screen.getByRole("button", { name: /more opponents/i })).toBeDisabled();
  });
});

describe("multiplayer", () => {
  it("says so when the race server is not there", () => {
    renderSetup({ mode: "multiplayer", online: false });
    expect(screen.getByText(/needs the race server/i)).toBeInTheDocument();
  });

  it("will not find a match without the server", () => {
    renderSetup({ mode: "multiplayer", online: false });
    expect(screen.getByRole("button", { name: /find a match/i })).toBeDisabled();
  });

  it("does not say anything about the server in a bot race", () => {
    renderSetup({ mode: "bot", online: false });
    expect(screen.queryByText(/needs the race server/i)).toBeNull();
  });
});
