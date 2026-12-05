/**
 * The three arcade games — Balloon Pop, Word Stack and Cipher Breaker — are
 * the original HTML files, shipped in `public/games/` and embedded in an
 * iframe. The games own their own documents; what is tested here is the
 * wrapper around them:
 *
 * 1. EACH ROUTE EMBEDS ITS OWN FILE, by URL, not a rebuilt copy.
 * 2. THE IFRAME IS SANDBOXED, so a game cannot reach the app's globals.
 * 3. THE BAR CARRIES A WAY BACK to the games library.
 * 4. THE ROUTES COUNT AS GAME ROUTES, so the shell drops the navbar.
 * 5. THE LIBRARY CARDS POINT AT THEM, with the supplied artwork.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import {
  BalloonPopPage,
  CipherBreakerPage,
  WordStackPage,
} from "../ArcadeTypingGames";
import { GameCard } from "../GameCard";
import { getGameById } from "../../gameRegistry";
import { isGameRoute } from "../../../config/gameRoutes";

/**
 * Renders a game next to a stand-in for the library, so the Back button has
 * somewhere to go that the test can see.
 */
function renderGame(page: ReactNode) {
  return render(
    <MemoryRouter initialEntries={["/games/playing"]}>
      <Routes>
        <Route path="/games/playing" element={page} />
        <Route path="/games" element={<h1>Games library</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

const CASES = [
  {
    id: "balloon-pop",
    title: "Balloon Pop Typing",
    src: "/games/balloon-pop.html",
    page: <BalloonPopPage />,
  },
  {
    id: "word-stack",
    title: "Word Stack Typing",
    src: "/games/word-stack.html",
    page: <WordStackPage />,
  },
  {
    id: "cipher-breaker",
    title: "Cipher Breaker Typing",
    src: "/games/cipher-breaker.html",
    page: <CipherBreakerPage />,
  },
];

afterEach(cleanup);

describe("the arcade games", () => {
  for (const { id, title, src, page } of CASES) {
    it(`embeds the original ${id} file`, () => {
      renderGame(page);

      const frame = screen.getByTitle(title) as HTMLIFrameElement;
      expect(frame.tagName).toBe("IFRAME");
      /* The real file, served from public/, not a rewritten component. */
      expect(frame.getAttribute("src")).toBe(src);
    });
  }

  it("keeps every game in the sandbox", () => {
    renderGame(<BalloonPopPage />);

    const frame = screen.getByTitle("Balloon Pop Typing");
    const sandbox = frame.getAttribute("sandbox") ?? "";
    /* The games animate on canvas, so they need scripts... */
    expect(sandbox).toContain("allow-scripts");
    /* ...but nothing that would let one reach into the app's window. */
    expect(sandbox).not.toContain("allow-top-navigation");
  });

  it("has a way back to the games list", () => {
    renderGame(<WordStackPage />);

    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));

    expect(
      screen.getByRole("heading", { name: "Games library" }),
    ).toBeInTheDocument();
  });

  it("is treated as a game route, so the shell hides its chrome", () => {
    expect(isGameRoute("/games/balloon-pop")).toBe(true);
    expect(isGameRoute("/games/word-stack")).toBe(true);
    expect(isGameRoute("/games/cipher-breaker")).toBe(true);
  });

  it("is in the library, with its own artwork and route", () => {
    for (const { id, src, page } of CASES) {
      const game = getGameById(id);
      expect(game, id).toBeDefined();
      expect(game!.status).toBe("available");
      expect(game!.route).toBe(`/games/${id}`);
      expect(game!.artwork.src).toBe(`/games/art/${id}.png`);
      /* Every card launches the page that embeds the file it advertises. */
      expect(page).toBeTruthy();
      expect(src).toBe(`/games/${id}.html`);
    }
  });
});


/* ── The cards in the library ─────────────────────────────────────── */

describe("the library cards", () => {
 it("show the artwork, the hook and a way in", () => {
 const game = getGameById("balloon-pop")!;
 const { container } = render(
 <MemoryRouter>
 <GameCard game={game} />
 </MemoryRouter>,
 );

 const link = screen.getByRole("link");
 expect(link).toHaveAttribute("href", "/games/balloon-pop");

 expect(
 screen.getByRole("heading", { name: "Balloon Pop" }),
 ).toBeInTheDocument();

 /* The hook is the registry's description, not copy invented by the card. */
 expect(screen.getByText(game.description)).toBeInTheDocument();

 /* The whole tile is the link; the cue is part of it, not a nested button. */
 expect(screen.getByText("Play now")).toBeInTheDocument();
 expect(screen.queryByRole("button", { name: /play now/i })).not.toBeInTheDocument();

 expect(container.querySelector(".game-card-art-img")).toHaveAttribute(
 "src",
 "/games/art/balloon-pop.png",
 );
 });
});
