import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Lock } from "lucide-react";
import { useGamesStore } from "../../stores/gamesStore";
import { categoryShort } from "../gameRegistry";
import type { GameDefinition } from "../gameRegistry";

interface GameCardProps {
  game: GameDefinition;
}

/**
 * One tile in the games library.
 *
 * The whole tile is the hit target — artwork on top, a fixed-height footer with
 * the name and one line of metadata underneath — rather than a button bolted to
 * the bottom of a description. A card that is 70% artwork and 30% text reads as
 * a game; a card that is 40% artwork and 60% copy reads as a form row.
 *
 * The link is a real `<Link>`, so the tile gets an href: middle-click,
 * cmd-click, "copy link address" and the back button all behave, none of which
 * they did when this was a `<button>` calling `navigate()`. The route itself is
 * unchanged, so the games behind these tiles are exactly the games that were
 * there before.
 */
export function GameCard({ game }: GameCardProps) {
  /**
   * Set when the artwork fails to load. The `<img>` is then simply never
   * rendered, which leaves the gradient painted underneath it — a tinted tile
   * in the right colour family rather than a broken-image glyph and a collapsed
   * frame.
   */
  const [artFailed, setArtFailed] = useState(false);

  /*
   * Subscribe to this game's record rather than to the whole `progress` map, so
   * finishing a round re-renders one tile instead of the entire library, and so
   * a score that changes while the page is open actually updates.
   */
  const progress = useGamesStore((s) => s.progress[game.id]);
  const isAvailable = game.status === "available";

  const art = (
    <div
      className="game-card-art"
      /* Behind the image: the graceful fallback, and the tile's own colour while
         the file is still in flight. */
      style={{ backgroundImage: game.previewGradient }}
    >
      {!artFailed && (
        <img
          className="game-card-art-img"
          src={game.artwork.src}
          /* Decorative on purpose: the game's name is the adjacent heading, so an
             alt string would only make a screen reader say it twice. */
          alt=""
          /* Below-the-fold tiles should not compete with the first row for
             bandwidth, and each file is small enough that decoding is cheap. */
          loading="lazy"
          decoding="async"
          style={{ objectPosition: game.artwork.objectPosition }}
          onError={() => setArtFailed(true)}
        />
      )}

      {/*
       * At most one badge on the whole grid, and only where the name cannot say
       * it. An unreleased game says so in the footer instead, so the badge does
       * not have to sit on top of the artwork as well.
       */}
      {game.featured && <span className="game-card-badge">Featured</span>}

      {/*
       * The whole tile is the link, so this cue is a span, not a nested
       * button: a control inside a link is invalid markup and would compete
       * with the tile for the click. It still reads — and lights up on hover —
       * as the thing to press. An unreleased tile has nothing to press.
       */}
      {isAvailable && (
       <span className="game-card-play">
       Play now
       <ArrowRight size={12} aria-hidden="true" />
       </span>
      )}
    </div>
  );

  const footer = (
    <div className="game-card-body">
      <h3 className="game-card-title">{game.name}</h3>
      <p className="game-card-desc">{game.description}</p>
      <div className="game-card-meta">
        <span className="game-card-category">{categoryShort(game.category)}</span>
        {!isAvailable ? (
          <span className="game-card-status">
            <Lock size={11} aria-hidden="true" />
            Soon
          </span>
        ) : progress && progress.gamesPlayed > 0 ? (
          <span className="game-card-best">Best {progress.bestScore.toLocaleString()}</span>
        ) : null}
      </div>
    </div>
  );

  if (!isAvailable) {
    /*
     * Unreleased: the tile is shown at the same size as every other one so the
     * grid does not reflow when it is added, and it is not a link — there is
     * nothing behind it yet. No `aria-disabled` either: that attribute only
     * means something on something focusable, and the footer already says
     * "Soon".
     */
    return (
      <div className="game-card" data-status="coming_soon">
        {art}
        {footer}
      </div>
    );
  }

  return (
    <Link className="game-card" to={game.route}>
      {art}
      {footer}
    </Link>
  );
}

export default GameCard;