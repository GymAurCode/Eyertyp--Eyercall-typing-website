import { useEffect, useRef } from "react";
import type { GameState } from "../types";
import { EnemyStickman, PlayerStickman } from "./Stickman";

interface BattlefieldProps {
  state: GameState;
}

const BATTLEFIELD_START = 92;
const PLAYER_X = 8;

export function Battlefield({ state }: BattlefieldProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollLeft = 0;
    }
  }, []);

  return (
    <div className="sr-battlefield" ref={containerRef}>
      {/* Ground line */}
      <div className="sr-ground" />

      {/* Enemies */}
      {state.enemies
        .filter((e) => e.alive || e.defeating)
        .map((enemy) => {
          const xPos = BATTLEFIELD_START - enemy.progress;
          const isActive = enemy.id === state.activeEnemyId;
          const yPos = getLaneY(enemy.lane);
          const showWord = !enemy.defeating;

          return (
            <div
              key={enemy.id}
              className={`sr-enemy ${isActive ? "sr-enemy-active" : ""} ${enemy.defeating ? "sr-enemy-defeating" : ""}`}
              style={{
                left: `${xPos}%`,
                top: `${yPos}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              {showWord && (
                <div className={`sr-enemy-word ${isActive ? "sr-enemy-word-active" : ""}`}>
                  {isActive ? (
                    <span>
                      <span className="sr-word-typed">
                        {enemy.word.slice(0, state.typedPos)}
                      </span>
                      <span className="sr-word-remaining">
                        {enemy.word.slice(state.typedPos)}
                      </span>
                    </span>
                  ) : (
                    enemy.word
                  )}
                </div>
              )}
              <EnemyStickman defeated={enemy.defeating} />
            </div>
          );
        })}

      {/* Player */}
      <div
        className="sr-player"
        style={{ left: `${PLAYER_X}%`, bottom: "38%" }}
      >
        <PlayerStickman />
        <div className="sr-player-label">YOU</div>
      </div>

      {/* Danger zone indicator */}
      <div className="sr-danger-zone" style={{ left: `${PLAYER_X + DANGER}%` }} />
    </div>
  );
}

const DANGER = 12;

function getLaneY(lane: number): number {
  const lanes = [25, 35, 45, 55, 65, 75];
  return lanes[lane % lanes.length];
}
