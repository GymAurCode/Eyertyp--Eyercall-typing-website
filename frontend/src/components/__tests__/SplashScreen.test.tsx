import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SplashScreen, {
  shouldShowSplashForPath,
  shouldShowSplashScreen,
} from "../SplashScreen";

/*
 * The splash is now a native React experience (src/splash) instead of an
 * iframe pointing at a standalone document. These tests pin the host contract
 * around it without booting WebGL: the experience module is mocked, and the
 * host still has to record the session flag, fade, lock scrolling, and hand
 * off exactly once.
 */
vi.mock("../../splash/SplashExperience", () => ({
  default: ({ onEnter }: { onEnter: () => void }) => (
    <div data-testid="splash-experience">
      <button type="button" onClick={onEnter}>
        Enter Website
      </button>
    </div>
  ),
}));

async function renderSplash(onComplete: () => void = vi.fn()) {
  const result = render(<SplashScreen onComplete={onComplete} />);
  // SplashExperience is lazy-loaded so Three.js stays out of the main bundle.
  // Flush the mocked chunk's microtasks before interacting with it.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

function enterWebsite() {
  // Query by text, not role: once the overlay starts fading CSS hides it, and
  // the second press still needs to reach the button to exercise the guard.
  const label = screen.getByText("Enter Website");
  const button = label.closest("button");
  if (!button) throw new Error("Enter Website button is missing");
  fireEvent.click(button);
}

describe("SplashScreen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    document.body.style.overflow = "";
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the 3D experience instead of the retired iframe document", async () => {
    await renderSplash();

    expect(screen.getByTestId("splash-experience")).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
    // No post-intro dialog card: the handoff is a black fade plus two buttons.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ships no legacy splash document", () => {
    expect(existsSync(resolve(process.cwd(), "public/splash/eyertype-splash.html"))).toBe(false);
  });

  it("records the session flag and hands off after the fade", async () => {
    const onComplete = vi.fn();
    await renderSplash(onComplete);

    enterWebsite();
    expect(sessionStorage.getItem("eyertype_splash")).toBe("1");
    expect(onComplete).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(900));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("does not hand off twice if enter is pressed again during the fade", async () => {
    const onComplete = vi.fn();
    await renderSplash(onComplete);

    enterWebsite();
    enterWebsite();
    act(() => vi.advanceTimersByTime(900));

    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("lets Escape enter the site", async () => {
    const onComplete = vi.fn();
    await renderSplash(onComplete);

    fireEvent.keyDown(window, { key: "Escape" });
    act(() => vi.advanceTimersByTime(900));

    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("locks page scroll while the intro is up and restores it on unmount", async () => {
    const { unmount } = await renderSplash();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("only shows the intro once per session", () => {
    expect(shouldShowSplashScreen()).toBe(true);
    sessionStorage.setItem("eyertype_splash", "1");
    expect(shouldShowSplashScreen()).toBe(false);
  });

  it("keeps the intro on the landing page and skips it on deep links", () => {
    expect(shouldShowSplashForPath("/")).toBe(true);
    expect(shouldShowSplashForPath("/privacy")).toBe(false);
    expect(shouldShowSplashForPath("/terms/")).toBe(false);
    expect(shouldShowSplashForPath("/leaderboard")).toBe(false);
    expect(shouldShowSplashForPath("/test")).toBe(false);

    sessionStorage.setItem("eyertype_splash", "1");
    expect(shouldShowSplashForPath("/")).toBe(false);
  });
});
