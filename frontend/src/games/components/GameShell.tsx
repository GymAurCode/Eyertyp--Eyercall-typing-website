import { useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Pause, Play } from "lucide-react";
import { getGameById } from "../gameRegistry";
import { useGamesStore } from "../../stores/gamesStore";
import ComingSoon from "./ComingSoon";

interface GameShellProps {
  children?: React.ReactNode;
}

export default function GameShell({ children }: GameShellProps) {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const {
    setCurrentGame,
    resetGameState,
    gameState,
    setPaused,
  } = useGamesStore();

  const game = gameId ? getGameById(gameId) : null;

  useEffect(() => {
    if (game) {
      setCurrentGame(game);
    }
    return () => resetGameState();
  }, [game, setCurrentGame, resetGameState]);

  if (!game) {
    return (
      <div className="game-shell">
        <div className="game-shell-error">
          <p>Game not found</p>
          <button onClick={() => navigate("/games")}>Back to Games</button>
        </div>
      </div>
    );
  }

  if (game.status === "coming_soon") {
    return (
      <div className="game-shell">
        <div className="game-shell-header">
          <button onClick={() => navigate("/games")} className="game-shell-back">
            <ArrowLeft size={16} />
            Back
          </button>
          <h2 className="game-shell-title">{game.name}</h2>
          <div />
        </div>
        <ComingSoon />
      </div>
    );
  }

  return (
    <div className="game-shell">
      {/* Game Header */}
      <div className="game-shell-header">
        <button onClick={() => navigate("/games")} className="game-shell-back">
          <ArrowLeft size={16} />
          Back
        </button>

        <h2 className="game-shell-title">{game.name}</h2>

        <div className="game-shell-controls">
          {gameState.isPlaying && (
            <button
              onClick={() => setPaused(!gameState.isPaused)}
              className="game-shell-control-btn"
              title={gameState.isPaused ? "Resume" : "Pause"}
            >
              {gameState.isPaused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
          <div className="game-shell-score">
            {gameState.currentScore.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Game Area */}
      <div className="game-shell-area">
        {children || (
          <div className="game-shell-placeholder">
            Game area — individual games will be implemented here
          </div>
        )}
      </div>

      {/* Game Footer */}
      <div className="game-shell-footer">
        {game.description}
      </div>
    </div>
  );
}
