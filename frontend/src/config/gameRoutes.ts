/**
 * Which routes are a *game* rather than a page.
 *
 * ## Why this exists
 *
 * The shell's navbar is a floating panel over the content, and the content clears
 * it with a top padding. A game does not want either: the game owns the whole
 * viewport, the panel is over the play area, and the 80 pixels of padding it
 * reserves is 80 pixels of picture the player cannot use.
 *
 * So the shell asks this question and, on a game route, drops the navbar and the
 * padding. The games' own layouts are already full-bleed — `.sr-game`,
 * `.dc-game` and `.crk-match` are all `position: fixed; inset: 0` — so nothing
 * else has to change.
 *
 * ## Lobbies keep the navbar
 *
 * Only the *playing* screens are listed. A lobby is a page: it has a heading, a
 * form and a list of things to click, and a player arriving there expects to be
 * able to navigate away without hunting for a back button.
 */

/** The exact paths that are a game in progress. */
const GAME_PATHS = new Set([
  "/games/stick-rush",
  "/games/3d-combat",
  "/games/car-race",
  "/games/car-race/race",
  "/games/bubble-trouble",
  "/games/typing-cricket",
  "/games/tactical-type-3d",
  "/games/balloon-pop",
  "/games/word-stack",
  "/games/cipher-breaker",
]);

/**
 * Whether a path is a game in progress.
 *
 * The check is deliberately narrow. A lobby is a page: it has a heading, a form
 * and a list of things to click, and a player arriving there expects to be
 * able to navigate away without hunting for a back button.
 *
 * The car race is the exception: its setup, its race and its results are one
 * screen, so there is no lobby to speak of. It owns the whole viewport and
 * carries its own way out — "Exit" on the race, "Back to games" on the setup.
 */
export function isGameRoute(pathname: string): boolean {
  if (!pathname) return false;
  const path = pathname.replace(/\/+$/, "") || "/";

  if (GAME_PATHS.has(path)) return true;

  /*
   * Any other game under `/games/` is a game too — the generic shell at
   * `/games/:gameId` is where a new game lands — but a game's lobby and its
   * sub-routes are not.
   */
  if (!path.startsWith("/games/")) return false;
  const rest = path.slice("/games/".length);
  if (!rest) return false;
  /* A lobby is the game's own name; anything deeper is the game itself. */
  return !rest.includes("/") && !LOBBY_NAMES.has(rest);
}

/**
 * The games that have a lobby of their own.
 *
 * These are the ones whose first screen is a page rather than a game, so their
 * path is excluded from the check above.
 */
const LOBBY_NAMES = new Set<string>();
