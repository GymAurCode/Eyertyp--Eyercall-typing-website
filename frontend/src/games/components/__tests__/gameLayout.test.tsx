/**
 * The frame every game opens inside.
 *
 * The brief asks for one reserved vertical ad slot on each side of the game,
 * the same width on both sides, the same gap on both sides, and the game
 * centred between them — on every game, on desktop. What is tested here is
 * that the frame is built so that is true rather than something that happens
 * to look right at one window size:
 *
 * 1. THERE IS EXACTLY ONE RAIL ON EACH SIDE OF THE STAGE, in that order.
 * 2. THE RAILS ARE EMPTY — reserved containers, not invented adverts.
 * 3. BOTH RAILS AND BOTH GAPS COME FROM ONE DECLARATION each, so they cannot
 *    drift apart, and the grid keeps the game column inside its track.
 * 4. THE GAME CANNOT ESCAPE: it is an iframe inside a clipped, contained
 *    column, and no rule here gives the stage a width of its own.
 * 5. MOBILE DROPS THE RAILS and gives the game the full width.
 * 6. THE SHELL DOES NOT ADD A SECOND PAIR of rails on game routes.
 *
 * jsdom cannot measure layout, so the first, second and sixth statements are
 * checked structurally, and the third, fourth and fifth are checked against
 * the stylesheet source — the one place the geometry is actually written.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import gamesCss from "../../games.css?raw";
import GameLayout from "../GameLayout";
import AdLayout from "../../../components/ads/AdLayout";
import {
  BalloonPopPage,
  CipherBreakerPage,
  WordStackPage,
} from "../ArcadeTypingGames";

afterEach(cleanup);

function renderFrame(children: ReactNode) {
  return render(
    <MemoryRouter>
      <GameLayout>{children}</GameLayout>
    </MemoryRouter>,
  );
}

/** Every simple rule whose selector is exactly `selector`, in file order. */
function ruleBodies(css: string, selector: string): string[] {
  const pattern = new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}",
    "g",
  );
  return [...css.matchAll(pattern)].map((match) => match[1]);
}

const GAMES = [
  ["Balloon Pop", <BalloonPopPage />],
  ["Word Stack", <WordStackPage />],
  ["Cipher Breaker", <CipherBreakerPage />],
] as const;

describe("the game frame", () => {
  it("puts one reserved rail either side of the game, in that order", () => {
    for (const [name, page] of GAMES) {
      const { container, unmount } = renderFrame(page);
      const layout = container.querySelector(".game-layout")!;
      const children = [...layout.children];

      expect(children, name).toHaveLength(3);
      expect(children[0]).toHaveClass(
        "game-layout-rail",
        "game-layout-rail--left",
      );
      expect(children[1]).toHaveClass("game-layout-stage");
      expect(children[2]).toHaveClass(
        "game-layout-rail",
        "game-layout-rail--right",
      );
      /* The game itself is inside the middle column, not beside it. */
      expect(children[1].querySelector("iframe"), name).not.toBeNull();
      unmount();
    }
  });

  it("keeps the rails empty: they are reserved space, not adverts", () => {
    const { container } = renderFrame(<BalloonPopPage />);
    const rails = [...container.querySelectorAll(".game-layout-rail")];

    expect(rails).toHaveLength(2);
    for (const rail of rails) {
      expect(rail.tagName).toBe("ASIDE");
      expect(rail.getAttribute("aria-label")).toBe("Advertisement space");
      /* Nothing to read and nothing to click: the space is empty. */
      expect((rail.textContent ?? "").trim()).toBe("");
      expect(rail.querySelector("img, iframe, canvas, button, a")).toBeNull();
    }
  });

  it("declares each rail width and each gap once", () => {
    const layout = ruleBodies(gamesCss, ".game-layout")[0];

    /* One custom property per length, defined on the grid that uses it. */
    expect(layout).toMatch(/--game-ad-rail:\s*clamp\(/);
    expect(layout).toMatch(/--game-ad-gap:\s*clamp\(/);

    const columns = /grid-template-columns:\s*([^;]+);/.exec(layout)?.[1].trim();
    expect(columns).toBe(
      "var(--game-ad-rail) minmax(0, 1fr) var(--game-ad-rail)",
    );

    const gap = /column-gap:\s*([^;]+);/.exec(layout)?.[1].trim();
    expect(gap).toBe("var(--game-ad-gap)");

    /*
     * Symmetry is structural: no rule anywhere re-positions or re-sizes one
     * rail on its own, so the two cannot disagree.
     */
    expect(gamesCss).not.toMatch(/\.game-layout-rail--(left|right)\s*\{/);
    expect(gamesCss).not.toMatch(/grid-column:\s*3/);
  });

  it("clips and contains the game column so a full-width game stays inside it", () => {
    const stage = ruleBodies(gamesCss, ".game-layout-stage")[0];

    expect(stage).toMatch(/overflow:\s*hidden/);
    expect(stage).toMatch(/contain:\s*layout paint/);
    expect(stage).toMatch(/grid-column:\s*2/);
    expect(stage).toMatch(/width:\s*100%/);
    /* A width of its own would be a way for the column to outgrow its track. */
    expect(stage).not.toMatch(/max-width:\s*[0-9]|min-width:\s*[1-9]/);
  });

  it("drops the rails on phones and gives the game the width", () => {
    const mobile = /@media \(max-width: 767px\) \{([\s\S]*?)\n\}/.exec(
      gamesCss,
    )?.[1];
    expect(mobile, "a phone breakpoint").toBeDefined();
    expect(mobile).toMatch(/\.game-layout-rail\s*\{\s*display:\s*none/);
    expect(mobile).toMatch(
      /\.game-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/,
    );
  });
});

describe("the game frame and the shell rails", () => {
  it("does not add a second pair of rails on a game route", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/games/balloon-pop"]}>
        <AdLayout>
          <GameLayout>
            <BalloonPopPage />
          </GameLayout>
        </AdLayout>
      </MemoryRouter>,
    );

    /* The game owns its pair; the shell contributes none. */
    expect(container.querySelectorAll(".game-layout-rail")).toHaveLength(2);
    expect(container.querySelectorAll(".ad-rail")).toHaveLength(0);
  });
});
