import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SplashExperience from "../SplashExperience";

// Keep WebGL out of the test: the scene reports completion synchronously.
vi.mock("../components/SplashScene", () => ({
  SplashScene: ({ onTypedUpdate }: { onTypedUpdate: (t: string, c: boolean, s: boolean) => void }) => {
    useEffect(() => {
      onTypedUpdate("EYERTYPE", true, true);
    }, [onTypedUpdate]);
    return <div data-testid="splash-scene" />;
  },
}));

describe("SplashExperience handoff", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function finishIntro() {
    await act(async () => {
      vi.advanceTimersByTime(760);
    });
  }

  it("fades to black and shows only the two choices, with no dialog card", async () => {
    render(<SplashExperience onEnter={vi.fn()} />);
    await finishIntro();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("group", { name: "Splash options" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to website/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /stay on simulator/i })).toBeInTheDocument();
  });

  it("hands off when Continue to website is chosen", async () => {
    const onEnter = vi.fn();
    render(<SplashExperience onEnter={onEnter} />);
    await finishIntro();

    fireEvent.click(screen.getByRole("button", { name: /continue to website/i }));
    expect(onEnter).toHaveBeenCalledOnce();
  });

  it("lifts the curtain back to the studio when Stay on simulator is chosen", async () => {
    const onEnter = vi.fn();
    render(<SplashExperience onEnter={onEnter} />);
    await finishIntro();

    fireEvent.click(screen.getByRole("button", { name: /stay on simulator/i }));
    await act(async () => {
      vi.advanceTimersByTime(700);
    });

    expect(screen.queryByRole("group", { name: "Splash options" })).toBeNull();
    expect(onEnter).not.toHaveBeenCalled();
  });
});