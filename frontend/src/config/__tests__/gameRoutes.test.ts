/**
 * Which routes are a game, and which are a page.
 *
 * ## Why it matters
 *
 * The shell's navbar is a floating panel over the content, and the content
 * clears it with a top padding. On a game route both have to go: a game owns
 * the whole viewport, and the 80 pixels of padding is 80 pixels of picture the
 * player cannot use.
 *
 * The check has to be *narrow*, though. A lobby is a page — it has a heading, a
 * form and a list of things to click — and a player arriving at one expects to
 * be able to navigate away without hunting for a back button.
 */

import { describe, expect, it } from "vitest";
import { isGameRoute } from "../gameRoutes";

describe("isGameRoute", () => {
  it("is true for the screens where something is being played", () => {
    expect(isGameRoute("/games/stick-rush")).toBe(true);
    expect(isGameRoute("/games/3d-combat")).toBe(true);
    expect(isGameRoute("/games/car-race/race")).toBe(true);
  });

  it("is true for the car race's setup, which is the same screen", () => {
    /*
     * The car race has no lobby: the setup, the race and the results are one
     * route, so the whole of it owns the viewport.
     */
    expect(isGameRoute("/games/car-race")).toBe(true);
  });

  it("is false for the games index", () => {
    expect(isGameRoute("/games")).toBe(false);
  });

  it("is false for the ordinary pages", () => {
    expect(isGameRoute("/")).toBe(false);
    expect(isGameRoute("/test")).toBe(false);
    expect(isGameRoute("/leaderboard")).toBe(false);
    expect(isGameRoute("/settings")).toBe(false);
    expect(isGameRoute("/multiplayer")).toBe(false);
    expect(isGameRoute("/multiplayer/room/ABC123")).toBe(false);
    expect(isGameRoute("")).toBe(false);
  });

  it("is true for any other game under /games", () => {
    /* A new game lands on the generic shell, which is a game. */
    expect(isGameRoute("/games/rock-paper-scissors")).toBe(true);
  });

  it("ignores a trailing slash", () => {
    expect(isGameRoute("/games/stick-rush/")).toBe(true);
    expect(isGameRoute("/games/")).toBe(false);
  });
});
