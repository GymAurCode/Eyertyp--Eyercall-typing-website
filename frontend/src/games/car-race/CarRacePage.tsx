/**
 * The car race, in one screen: `/games/car-race`.
 *
 * ## Two screens, one route family
 *
 *   - `/games/car-race`        the **garage** — the car, the shop and the mode;
 *   - `/games/car-race/race`   the race itself.
 *
 * The race never starts by itself. The game opens on the garage, the garage
 * is where the car is chosen and the mode is picked, and the race begins only
 * when the player presses **Start Race**.
 *
 * The deep links still work:
 *
 *   - `/games/car-race/race?mode=solo&…`      a race against bots or a time trial
 *   - `/games/car-race/race?mode=friends&…`   a room on the race server
 *   - `/games/car-race/race?mode=random&…`    a room found by matchmaking
 */

import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Garage from "./Garage";
import CarRaceScreen from "./CarRaceScreen";
import { useRaceOnline } from "./useRaceOnline";
import "./carRace.css";

export default function CarRacePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const online = useRaceOnline();

  const raceMode = params.get("mode");
  const inRace = raceMode === "friends" || raceMode === "random" || raceMode === "solo";

  /*
   * The game marks the body while it is open.
   *
   * A modal is rendered in a portal, outside the game's own markup, so it
   * cannot inherit the game's palette — and the create-room dialog would
   * otherwise be the one warm charcoal panel in a midnight-blue game.
   */
  useEffect(() => {
    document.body.dataset.crk = "true";
    return () => {
      delete document.body.dataset.crk;
    };
  }, []);

  if (inRace) {
    return <CarRaceScreen />;
  }

  return (
    <Garage
      online={online}
      initialTab={
        params.get("tab") === "shop" || params.get("tab") === "race"
          ? (params.get("tab") as "shop" | "race")
          : "cars"
      }
      onExit={() => navigate("/games")}
    />
  );
}

export { useSoloRace } from "./useSoloRace";
