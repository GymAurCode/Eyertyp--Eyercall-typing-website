/**
 * Typing Cricket, inside the application.
 *
 * The WebGL renderer is replaced by one that refuses to construct, which is
 * exactly what happens in a browser without WebGL and in jsdom. That keeps the
 * suite deterministic: every match runs on the 2D path, while the real browser
 * pass exercises the 3D scene.
 *
 * Randomness is pinned to 0.5. With that draw the bot wins the toss, chooses to
 * bowl, and the player bats; each typed ball is a six, and the chase is six
 * singles. Every number below follows from those outcomes rather than from
 * elapsed time.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EN_1K } from "../../../lib/wordlists";
import { getGameById } from "../../gameRegistry";
import { isGameRoute } from "../../../config/gameRoutes";

vi.mock("three-r128", () => ({
  WebGLRenderer: class {
    constructor() {
      throw new Error("WebGL unavailable in jsdom");
    }
  },
}));

import { TypingCricketGame } from "../TypingCricketGame";

let host: HTMLDivElement;
let game: TypingCricketGame | null = null;

function q<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = host.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

function isHidden(sel: string): boolean {
  return q(sel).classList.contains("hid");
}

function click(sel: string): void {
  q<HTMLButtonElement>(sel).click();
}

function readPhrase(): string {
  return (q("#tc-word").textContent || "").replace(/\u00a0/g, " ");
}

function selectOvers(n: number): void {
  q<HTMLButtonElement>(`[data-g="ov"][data-v="${n}"]`).click();
}

/** Start a match. With random = 0.5 the bot wins the toss and bowls. */
function startMatchWithPlayerBatting(): void {
  selectOvers(1);
  click("#tc-go");
  expect(isHidden("#tc-toss")).toBe(false);

  click("#tc-hd");
  vi.advanceTimersByTime(1000);
  expect(isHidden("#tc-chs")).toBe(true);

  vi.advanceTimersByTime(1800);
  expect(isHidden("#tc-game")).toBe(false);
}

function advanceToGo(): void {
  vi.advanceTimersByTime(1400);
  expect(q("#tc-cue").textContent).toContain("TYPE NOW!");
}

function typeBall(): string {
  const phrase = readPhrase();
  const input = q<HTMLInputElement>("#tc-in");
  input.value = phrase;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return phrase;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((() => 1) as any);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((() => {}) as any);

  host = document.createElement("div");
  document.body.appendChild(host);

  game = new TypingCricketGame();
  game.mount(host);
});

afterEach(() => {
  game?.destroy();
  game = null;
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the games library", () => {
  it("lists Typing Cricket as playable", () => {
    const entry = getGameById("typing-cricket");
    expect(entry).toBeDefined();
    expect(entry?.name).toBe("Typing Cricket");
    expect(entry?.status).toBe("available");
    expect(entry?.route).toBe("/games/typing-cricket");
    expect(entry?.artwork.src).toBe("/games/art/typing-cricket.jpg");
  });

  it("treats its route as a game route", () => {
    expect(isGameRoute("/games/typing-cricket")).toBe(true);
    expect(isGameRoute("/games")).toBe(false);
  });
});

describe("setup and toss", () => {
  it("opens on the original setup screen with 2 overs, Medium and 3D", () => {
    expect(isHidden("#tc-setup")).toBe(false);
    expect(
      q('[data-g="ov"][data-v="2"]').classList.contains("on"),
    ).toBe(true);
    expect(
      q('[data-g="df"][data-v="1"]').classList.contains("on"),
    ).toBe(true);
    expect(
      q('[data-g="view"][data-v="3d"]').classList.contains("on"),
    ).toBe(true);
  });

  it("lets the player win the toss and choose to bat", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.05);

    selectOvers(1);
    click("#tc-go");
    click("#tc-hd");
    vi.advanceTimersByTime(1000);

    expect(q("#tc-tmsg").textContent).toContain("You won the toss");
    expect(isHidden("#tc-chs")).toBe(false);

    click("#tc-bt");
    expect(isHidden("#tc-game")).toBe(false);

    /* With 0.05 the very next draw is below the 7% wide threshold. */
    vi.advanceTimersByTime(1900);
    expect(q("#tc-chips").textContent).toBe("Wd");
    expect(q("#tc-sc").textContent).toBe("YOU 1/0");
    expect(q("#tc-ov").textContent).toBe("Overs 0.0 / 1");
  });

  it("lets the bot win and choose, then starts the match", () => {
    selectOvers(1);
    click("#tc-go");
    click("#tc-hd");
    vi.advanceTimersByTime(1000);

    expect(q("#tc-tmsg").textContent).toContain("Bot won the toss");
    expect(q("#tc-tmsg").textContent).toContain("Bot chose to bowl");

    vi.advanceTimersByTime(1800);
    expect(isHidden("#tc-game")).toBe(false);
    expect(q("#tc-info").textContent).toContain("You are batting");
  });
});

describe("a ball", () => {
  it("asks for three words from the application's own word list", () => {
    startMatchWithPlayerBatting();
    advanceToGo();

    const words = readPhrase().split(" ");
    expect(words).toHaveLength(3);
    for (const word of words) expect(EN_1K).toContain(word);
  });

  it("rejects a wrong key, counts it, and shakes the word", () => {
    startMatchWithPlayerBatting();
    advanceToGo();

    const phrase = readPhrase();
    const wrong = phrase[0] === "z" ? "q" : "z";
    const input = q<HTMLInputElement>("#tc-in");

    input.value = wrong;
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(input.value).toBe("");
    expect(q("#tc-st").textContent).toBe("Mistakes: 1");
    expect(q("#tc-word").classList.contains("shake")).toBe(true);

    vi.advanceTimersByTime(200);
    expect(q("#tc-word").classList.contains("shake")).toBe(false);

    input.value = phrase;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(q("#tc-st").textContent).toContain("1 mistakes");
    expect(q("#tc-st").textContent).toContain("accuracy");
  });

  it("times the player out after twelve seconds", () => {
    startMatchWithPlayerBatting();
    advanceToGo();

    vi.advanceTimersByTime(12000);

    expect(q("#tc-wpm").textContent).toContain("Time up");
    expect(q("#tc-st").textContent).toBe("100% accuracy, 0 mistakes");
  });

  it("falls back to the 2D view when WebGL is unavailable", () => {
    startMatchWithPlayerBatting();

    expect(q<HTMLElement>("#tc-c2").style.display).toBe("block");
    expect(q<HTMLElement>("#tc-c3").style.display).toBe("none");
    expect(
      q('[data-g="view"][data-v="2d"]').classList.contains("on"),
    ).toBe(true);
  });
});

describe("a full match", () => {
  it("plays both innings, the analytics, the result and Play Again", () => {
    startMatchWithPlayerBatting();

    for (let i = 0; i < 6; i++) {
      advanceToGo();
      typeBall();
      vi.advanceTimersByTime(5000);
    }

    expect(isHidden("#tc-md")).toBe(false);
    expect(q("#tc-mt").textContent).toBe("Over 1 Analytics");
    expect(q("#tc-mbtn").textContent).toBe("Next Over");
    expect(q("#tc-md").textContent).toContain("Accuracy");
    expect(q("#tc-md").textContent).toContain("Bot avg");

    click("#tc-mbtn");
    expect(q("#tc-mt").textContent).toBe("Innings Break");
    expect(q("#tc-mbtn").textContent).toBe("Start Chase");
    expect(q("#tc-md").textContent).toContain("Target");

    click("#tc-mbtn");

    for (let i = 0; i < 6; i++) {
      advanceToGo();
      typeBall();
      vi.advanceTimersByTime(5000);
    }

    expect(q("#tc-mt").textContent).toBe("Over 1 Analytics");
    click("#tc-mbtn");

    expect(q("#tc-mt").textContent).toContain("You Win");
    expect(q("#tc-mbtn").textContent).toBe("Play Again");

    click("#tc-mbtn");
    expect(isHidden("#tc-setup")).toBe(false);
    expect(isHidden("#tc-game")).toBe(true);
  });
});

describe("leaving the page", () => {
  it("clears every timer, frame and listener, and leaves nothing behind", () => {
    startMatchWithPlayerBatting();
    advanceToGo();
    typeBall();

    /* jsdom's input.focus() queues an internal selection timer of its own. */
    vi.advanceTimersByTime(1);

    expect(vi.getTimerCount()).toBeGreaterThan(0);

    game!.destroy();
    game = null;

    expect(vi.getTimerCount()).toBe(0);
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(host.innerHTML).toBe("");

    /* The detached game had pending ball timers; none of them may fire. */
    expect(() => vi.advanceTimersByTime(20000)).not.toThrow();
    expect(host.innerHTML).toBe("");

    /* The resize listener is gone: a resize now reaches no removed DOM. */
    expect(() => window.dispatchEvent(new Event("resize"))).not.toThrow();
  });

  it("can mount a fresh game into the same host without duplicate loops", () => {
    startMatchWithPlayerBatting();
    game!.destroy();
    game = null;

    game = new TypingCricketGame();
    game.mount(host);

    expect(isHidden("#tc-setup")).toBe(false);
    startMatchWithPlayerBatting();
    expect(isHidden("#tc-game")).toBe(false);

    advanceToGo();
    const phrase = typeBall();
    expect(phrase.split(" ")).toHaveLength(3);
  });
});
