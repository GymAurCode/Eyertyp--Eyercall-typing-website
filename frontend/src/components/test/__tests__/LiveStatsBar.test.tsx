import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LiveStatsBar from "../LiveStatsBar";
import { EMPTY_LIVE_STATS } from "../../../engine/testState";

describe("LiveStatsBar progress", () => {
  it("does not reserve space when every live statistic is hidden", () => {
    render(
      <LiveStatsBar
        live={EMPTY_LIVE_STATS}
        showWpm={false}
        showAccuracy={false}
        showTimer={false}
        showWords={false}
        durationSeconds={0}
      />,
    );

    expect(screen.queryByRole("group", { name: "Live statistics" })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("keeps timer visible when WPM is hidden and accuracy is enabled", () => {
    render(
      <LiveStatsBar
        live={{
          ...EMPTY_LIVE_STATS,
          wpm: 42,
          accuracy: 96,
          timeRemaining: 30,
        }}
        showWpm={false}
        showAccuracy
        showTimer
        showWords={false}
        durationSeconds={60}
      />,
    );

    const stats = screen.getByRole("group", { name: "Live statistics" });
    expect(within(stats).queryByText("wpm")).not.toBeInTheDocument();
    expect(within(stats).getByText("accuracy")).toBeInTheDocument();
    expect(within(stats).getByText("time")).toBeInTheDocument();
  });

  it("reports elapsed time as a bounded accessible progress value", () => {
    render(
      <LiveStatsBar
        live={{
          ...EMPTY_LIVE_STATS,
          elapsedSec: 15,
          timeRemaining: 45,
        }}
        showWpm
        showAccuracy
        showTimer
        showWords={false}
        durationSeconds={60}
      />,
    );

    expect(screen.getByRole("progressbar", { name: "Test progress" })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
  });

  it("uses completed words for word-mode progress", () => {
    render(
      <LiveStatsBar
        live={{
          ...EMPTY_LIVE_STATS,
          completedWords: 2,
          totalWords: 10,
          timeRemaining: null,
        }}
        showWpm
        showAccuracy
        showTimer={false}
        showWords
        durationSeconds={0}
      />,
    );

    expect(screen.getByRole("progressbar", { name: "Test progress" })).toHaveAttribute(
      "aria-valuenow",
      "20",
    );
  });
});
