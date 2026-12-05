import type { ReactNode } from "react";
import "../games.css";

interface GameLayoutProps {
  children: ReactNode;
}

/*
 * The frame every game opens inside.
 *
 * Three columns, not one: a reserved vertical ad slot, the game, and an
 * identical slot on the other side. Both columns take their width and their
 * gap from the same two tokens, so "equal on the left and the right" is
 * arithmetic rather than two numbers that slowly drift apart, and the game
 * stays horizontally centred because the columns around it are the same size.
 *
 * The rails are deliberately empty. They are the containers the AdSense units
 * will be dropped into; drawing placeholder creatives inside them now would be
 * inventing adverts the product does not have.
 *
 * The stage is the `minmax(0, 1fr)` column, so a game whose own stylesheet
 * asks for `100vw` — the HTML games do — still cannot push the row wider than
 * the viewport or into the rails.
 */
export default function GameLayout({ children }: GameLayoutProps) {
  return (
    <div className="game-layout">
      <aside
        className="game-layout-rail game-layout-rail--left"
        aria-label="Advertisement space"
        data-ad-placement="game_left"
      />
      <div className="game-layout-stage">{children}</div>
      <aside
        className="game-layout-rail game-layout-rail--right"
        aria-label="Advertisement space"
        data-ad-placement="game_right"
      />
    </div>
  );
}
