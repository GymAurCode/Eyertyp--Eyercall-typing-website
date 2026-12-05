import { useState } from "react";
import { Gamepad2 } from "lucide-react";
import { GameCard } from "../games/components/GameCard";
import {
  GAME_CATEGORIES,
  getOrderedGames,
  type GameCategory,
} from "../games/gameRegistry";
import "../games/games.css";
import {
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  Segmented,
} from "../components/ui";

type FilterCategory = "all" | GameCategory;

export default function GamesPage() {
  const [selectedCategory, setSelectedCategory] =
    useState<FilterCategory>("all");

  const filteredGames = getOrderedGames(
    selectedCategory === "all" ? undefined : selectedCategory,
  );

  const options = [
    { value: "all" as const, label: "All" },
    ...GAME_CATEGORIES.map((c) => ({ value: c.key, label: c.label })),
  ];

  return (
    <PageShell>
      <PageHeader
        icon={<Gamepad2 size={22} />}
        title="Games"
        subtitle="Improve your typing while playing."
        actions={
          <Segmented
            ariaLabel="Game category"
            value={selectedCategory}
            onChange={setSelectedCategory}
            options={options}
            wrap
          />
        }
      />

      {filteredGames.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Gamepad2 size={20} aria-hidden="true" />}
            title="No games in this category"
            body="Check back later for new games."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-2"
                onClick={() => setSelectedCategory("all")}
              >
                Show all games
              </button>
            }
          />
        </Card>
      ) : (
        <div className="games-grid">
          {filteredGames.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
        </div>
      )}
    </PageShell>
  );
}
