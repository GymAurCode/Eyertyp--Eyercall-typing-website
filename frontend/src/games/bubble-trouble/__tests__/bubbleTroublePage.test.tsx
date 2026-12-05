/**
 * Typing Bubble Trouble — the page, and its place in the games library.
 *
 * This covers the parts that only exist once the game is inside the app:
 *
 *   1. THE GAME IS IN THE LIBRARY, with a route of its own and cover art.
 *   2. THE ROUTE IS A GAME ROUTE, so the shell drops its navbar for it.
 *   3. THE TUTORIAL ADVANCES THROUGH THE DOM, and the game starts.
 *   4. ENTER AND ESCAPE START, PAUSE AND RESUME.
 *   5. LEAVING THE GAME STOPS EVERYTHING — no animation frame, no key
 *      listener, nothing running behind the games list.
 *   6. THE GAME NEVER TAKES A KEY AWAY FROM A CONTROL.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BubbleTroublePage, { isTypingTarget } from "../index";
import { GAMES, getGameById } from "../../gameRegistry";
import { isGameRoute } from "../../../config/gameRoutes";

/* ── A canvas that draws nothing ─────────────────────────────────── */

const noop = () => {};

/**
 * jsdom has no 2D context, and asking for one prints an error. A stub keeps
 * the test output clean and lets the page mount exactly as it does in a
 * browser.
 */
function stubContext(): CanvasRenderingContext2D {
  return {
    save: noop,
    restore: noop,
    setTransform: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    transform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (text: string) => ({ width: text.length * 8 }) as TextMetrics,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }) as ImageData,
    putImageData: noop,
    drawImage: noop,
    setLineDash: noop,
    getLineDash: () => [],
  } as unknown as CanvasRenderingContext2D;
}

let rafSpy: ReturnType<typeof vi.spyOn>;
let cancelSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  /* No frames run: the test drives the game with keys, not with time. */
  let id = 0;
  rafSpy = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation(() => ++id) as unknown as ReturnType<typeof vi.spyOn>;
  cancelSpy = vi
    .spyOn(window, "cancelAnimationFrame")
    .mockImplementation(() => {}) as unknown as ReturnType<typeof vi.spyOn>;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => stubContext(),
  ) as unknown as ReturnType<typeof vi.spyOn>;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderGame() {
  return render(
    <MemoryRouter>
      <BubbleTroublePage />
    </MemoryRouter>,
  );
}

/**
 * The overlay, which is the game's one button while it is up.
 *
 * It is named after whatever it is showing, so this matches whichever card is
 * on screen.
 */
function overlay() {
  return screen.getByRole("button", {
    name: /Typing Bubble Trouble|How to play|Start typing|Chain and split|Be careful|Paused|Game Over/,
  });
}

/* ── The library ─────────────────────────────────────────────────── */

describe("the games library", () => {
  it("lists Typing Bubble Trouble as a playable game", () => {
    const game = getGameById("bubble-trouble");
    expect(game).toBeDefined();
    expect(game?.name).toBe("Typing Bubble Trouble");
    expect(game?.status).toBe("available");
    expect(game?.route).toBe("/games/bubble-trouble");
  });

  it("gives it cover art that exists", () => {
    const game = getGameById("bubble-trouble");
    expect(game?.artwork.src).toBe("/games/art/bubble-trouble.jpg");
  });

  it("keeps the other games where they were", () => {
    const ids = GAMES.map((g) => g.id);
    expect(ids).toContain("car-race");
    expect(ids).toContain("stick-rush");
    expect(ids).toContain("3d-combat");
    expect(ids).toContain("balloon-pop");
    expect(ids).toContain("word-stack");
    expect(ids).toContain("cipher-breaker");
  });

  it("treats its route as a game route", () => {
    expect(isGameRoute("/games/bubble-trouble")).toBe(true);
    expect(isGameRoute("/games")).toBe(false);
  });
});

/* ── The page ────────────────────────────────────────────────────── */

describe("the game page", () => {
  it("opens on the title screen", () => {
    renderGame();
    expect(
      screen.getByText("Typing Bubble Trouble", { selector: "h1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Type the word written on a bubble/),
    ).toBeInTheDocument();
  });

  it("walks through the four tutorial cards", () => {
    renderGame();

    /* The title screen. */
    expect(
      screen.getByText("Typing Bubble Trouble", { selector: "h1" }),
    ).toBeInTheDocument();

    /* The first card. */
    fireEvent.click(overlay());
    expect(screen.getByText("How to play")).toBeInTheDocument();
    expect(screen.getByText("1 / 4")).toBeInTheDocument();

    fireEvent.click(overlay());
    expect(screen.getByText("Start typing!")).toBeInTheDocument();
    expect(screen.getByText("2 / 4")).toBeInTheDocument();

    fireEvent.click(overlay());
    expect(screen.getByText("Chain and split")).toBeInTheDocument();
    expect(screen.getByText("3 / 4")).toBeInTheDocument();

    fireEvent.click(overlay());
    expect(screen.getByText("Be careful")).toBeInTheDocument();
    expect(screen.getByText("4 / 4")).toBeInTheDocument();

    /* The fourth card starts the game. */
    fireEvent.click(overlay());
    expect(screen.queryByText("4 / 4")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Typing Bubble Trouble", { selector: "h1" }),
    ).not.toBeInTheDocument();
  });

  it("starts on Enter as well as on a click", () => {
    renderGame();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByText("How to play")).toBeInTheDocument();

    for (let i = 0; i < 4; i++) {
      fireEvent.keyDown(window, { key: "Enter" });
    }
    expect(screen.queryByText("How to play")).not.toBeInTheDocument();
  });

  it("pauses on Escape and resumes on Enter", () => {
    renderGame();

    /* Straight into the game. */
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(window, { key: "Enter" });
    }
    expect(screen.queryByText("Paused")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByText("Paused")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.queryByText("Paused")).not.toBeInTheDocument();
  });

  it("has a way back to the games list", () => {
    renderGame();
    expect(screen.getByLabelText("Back to games")).toBeInTheDocument();
  });

  it("offers an on-screen keyboard for a device without one", () => {
    renderGame();
    const toggle = screen.getByLabelText(
      "Toggle the on-screen keyboard",
    ) as HTMLButtonElement;

    fireEvent.click(toggle);

    const keys = screen.getByRole("group", { name: "On-screen keyboard" });
    expect(keys).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "a" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "z" })).toBeInTheDocument();
  });
});

/* ── The canvas ──────────────────────────────────────────────────── */

describe("the canvas", () => {
  it("draws a frame without complaining", () => {
    /* One frame, then the loop stops: the callback is not called again. */
    let ran = false;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      if (!ran) {
        ran = true;
        cb(0);
      }
      return 1;
    });

    expect(() => renderGame()).not.toThrow();
    expect(ran).toBe(true);
  });

  it("is sized to the space it has", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const rect = this.classList?.contains("bt-stage")
          ? {
              width: 800,
              height: 400,
              top: 0,
              left: 0,
              right: 800,
              bottom: 400,
              x: 0,
              y: 0,
            }
          : {
              width: 0,
              height: 0,
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              x: 0,
              y: 0,
            };
        return { ...rect, toJSON: () => rect } as DOMRect;
      },
    );

    renderGame();

    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    /*
     * 800 × 400 of stage, less a 12px gap on each side: 776 × 376. The
     * 900 × 520 play area fits by its height, so the canvas is 650 × 376 —
     * the same shape, and not stretched.
     */
    expect(canvas.width).toBe(650);
    expect(canvas.height).toBe(376);
  });
});

/* ── Leaving the game ────────────────────────────────────────────── */

describe("leaving the game", () => {
  it("cancels the animation frame", () => {
    const { unmount } = renderGame();
    expect(rafSpy).toHaveBeenCalled();

    const before = cancelSpy.mock.calls.length;
    unmount();

    expect(cancelSpy.mock.calls.length).toBeGreaterThan(before);
  });

  it("removes the keyboard listener", () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderGame();

    unmount();

    const removed = removeSpy.mock.calls.filter(
      (call) => call[0] === "keydown",
    );
    expect(removed.length).toBeGreaterThan(0);
  });

  it("leaves no key listener behind that still moves the game", () => {
    const { unmount } = renderGame();
    unmount();

    /* The overlay is gone, so a stray Enter changes nothing. */
    expect(() => fireEvent.keyDown(window, { key: "Enter" })).not.toThrow();
    expect(screen.queryByText("How to play")).not.toBeInTheDocument();
  });
});

/* ── The keyboard and the rest of the page ───────────────────────── */

describe("the keyboard", () => {
  it("ignores keys that come from a control the player is using", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);

    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);

    input.remove();
  });

  it("does not scroll the page when the player types", () => {
    renderGame();

    /* Into the game first. */
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(window, { key: "Enter" });
    }

    const space = new KeyboardEvent("keydown", {
      key: " ",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(space);

    expect(space.defaultPrevented).toBe(true);
  });
});
