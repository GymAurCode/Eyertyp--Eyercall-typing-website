import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameState, SavedRun } from "./types";
import { StickRushEngine } from "./engine";
import { Battlefield } from "./components/Battlefield";
import { HUD } from "./components/HUD";
import { Countdown } from "./components/Countdown";
import { PauseOverlay } from "./components/PauseOverlay";
import { GameOver } from "./components/GameOver";
import { ResumeDialog } from "./components/ResumeDialog";
import { LeaveDialog } from "./components/LeaveDialog";
import { playKeypress, playCombo } from "./sounds";
import { useGamesStore } from "../../stores/gamesStore";
import "./stickRush.css";

const SAVE_KEY = "typemaster.stick-rush-saved";
const PB_KEY = "typemaster.stick-rush-pb";

function loadSavedRun(): SavedRun | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedRun;
  } catch {
    return null;
  }
}

function saveRun(run: SavedRun) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(run));
  } catch {}
}

function clearSavedRun() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {}
}

function loadPB(): number {
  try {
    return Number(localStorage.getItem(PB_KEY)) || 0;
  } catch {
    return 0;
  }
}

function savePB(score: number) {
  try {
    localStorage.setItem(PB_KEY, String(score));
  } catch {}
}

export default function StickRushPage() {
  const navigate = useNavigate();
  const updateProgress = useGamesStore((s) => s.updateProgress);
  const engineRef = useRef<StickRushEngine | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [showLeave, setShowLeave] = useState(false);
  const [countdownDone, setCountdownDone] = useState(false);

  const savedRun = loadSavedRun();
  const personalBest = loadPB();

  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new StickRushEngine(savedRun ?? undefined, personalBest);
    }
    return engineRef.current;
  }, [savedRun, personalBest]);

  useEffect(() => {
    const engine = getEngine();
    const unsub = engine.subscribe((ev) => {
      setState({ ...ev.state });
      if (ev.type === "gameover") {
        const s = ev.state;
        if (s.score > 0) {
          updateProgress("stick-rush", s.score);
        }
        if (s.score >= loadPB()) {
          savePB(s.score);
        }
        clearSavedRun();
      }
    });

    setState({ ...engine.state });

    return () => {
      unsub();
      engine.destroy();
    };
  }, [getEngine, updateProgress]);

  useEffect(() => {
    if (engineRef.current?.state.phase === "playing") {
      inputRef.current?.focus();
    }
  }, [state?.phase]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const engine = engineRef.current;
        if (!engine) return;
        if (engine.state.phase === "playing") {
          engine.pause();
          e.preventDefault();
        } else if (engine.state.phase === "paused") {
          engine.resume();
          e.preventDefault();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      const engine = engineRef.current;
      if (!engine || engine.state.phase !== "playing") return;

      if (e.key === "Tab" || e.key === "Escape") return;
      e.preventDefault();

      const prevCombo = engine.state.combo;
      const wasCorrect = engine.handleKey(e.key);

      if (e.key !== "Backspace" && e.key.length === 1) {
        if (wasCorrect) {
          playKeypress();
          if (engine.state.combo > prevCombo && engine.state.combo > 1) {
            playCombo(engine.state.combo);
          }
        }
      }
    },
    []
  );

  const handleStartNewGame = useCallback(() => {
    clearSavedRun();
    const engine = new StickRushEngine(undefined, loadPB());
    engineRef.current = engine;
    engine.subscribe((ev) => {
      setState({ ...ev.state });
      if (ev.type === "gameover") {
        const s = ev.state;
        if (s.score > 0) updateProgress("stick-rush", s.score);
        if (s.score >= loadPB()) savePB(s.score);
        clearSavedRun();
      }
    });
    setCountdownDone(false);
    engine.startCountdown();
    setState({ ...engine.state });
  }, [updateProgress]);

  const handleResumeRun = useCallback(() => {
    const engine = getEngine();
    setCountdownDone(true);
    engine.startCountdown();
    setState({ ...engine.state });
  }, [getEngine]);

  const handleCountdownComplete = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.state.phase === "countdown") {
      engine.startPlaying();
      setCountdownDone(true);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resume();
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const handleSaveExit = useCallback(() => {
    const engine = engineRef.current;
    if (engine) {
      const save = engine.toSave();
      saveRun(save);
      engine.destroy();
    }
    navigate("/games");
  }, [navigate]);

  const handleDiscard = useCallback(() => {
    clearSavedRun();
    const engine = engineRef.current;
    if (engine) engine.destroy();
    navigate("/games");
  }, [navigate]);

  const handleBackClick = useCallback(() => {
    const engine = engineRef.current;
    if (engine && engine.state.phase === "playing" && engine.state.enemiesDefeated > 0) {
      setShowLeave(true);
    } else {
      handleDiscard();
    }
  }, [handleDiscard]);

  if (!state) return null;

  if (state.phase === "menu" && savedRun) {
    return (
      <ResumeDialog
        score={savedRun.score}
        enemiesDefeated={savedRun.enemiesDefeated}
        onResume={handleResumeRun}
        onNewGame={handleStartNewGame}
      />
    );
  }

  return (
    <div className="sr-game" tabIndex={-1}>
      {/* Back button */}
      <div className="sr-top-bar">
        <button onClick={handleBackClick} className="sr-back-btn">
          &larr; Back
        </button>
        <div className="sr-top-title">STICK RUSH</div>
        <div style={{ width: 80 }} />
      </div>

      {/* HUD */}
      {(state.phase === "playing" || state.phase === "paused") && (
        <HUD state={state} onPause={handlePause} />
      )}

      {/* Battlefield */}
      <div className="sr-battlefield-container">
        <Battlefield state={state} />
      </div>

      {/* Typing input (hidden but always focused) */}
      {(state.phase === "playing" || state.phase === "paused") && (
        <div className="sr-input-area">
          <div className="sr-input-display">
            {(() => {
              const activeEnemy = state.enemies.find(
                (e) => e.id === state.activeEnemyId && e.alive
              );
              if (!activeEnemy) {
                return <span className="sr-input-waiting">Waiting for enemy...</span>;
              }
              const typed = activeEnemy.word.slice(0, state.typedPos);
              const remaining = activeEnemy.word.slice(state.typedPos);
              return (
                <>
                  <span className="sr-input-typed">{typed}</span>
                  <span className="sr-input-cursor">|</span>
                  <span className="sr-input-remaining">{remaining}</span>
                </>
              );
            })()}
          </div>
          <input
            ref={inputRef}
            type="text"
            className="sr-hidden-input"
            onKeyDown={handleKeyDown}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </div>
      )}

      {/* Countdown */}
      {state.phase === "countdown" && !countdownDone && (
        <Countdown onComplete={handleCountdownComplete} />
      )}

      {/* Start screen */}
      {state.phase === "menu" && !savedRun && (
        <div className="sr-overlay">
          <div className="sr-overlay-card sr-start-card">
            <h2 className="sr-overlay-title">STICK RUSH</h2>
            <p className="sr-overlay-subtitle">Type the words to defeat approaching enemies!</p>
            {personalBest > 0 && (
              <div className="sr-personal-best">
                <span className="sr-personal-best-label">PERSONAL BEST</span>
                <span className="sr-personal-best-value">{personalBest.toLocaleString()}</span>
              </div>
            )}
            <div className="sr-overlay-actions">
              <button onClick={handleStartNewGame} className="sr-btn sr-btn-primary">
                START GAME
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause overlay */}
      {state.phase === "paused" && (
        <PauseOverlay onResume={handleResume} onSaveExit={handleSaveExit} />
      )}

      {/* Game Over */}
      {state.phase === "gameover" && (
        <GameOver
          state={state}
          onPlayAgain={handleStartNewGame}
          onBackToGames={() => navigate("/games")}
        />
      )}

      {/* Leave dialog */}
      {showLeave && (
        <LeaveDialog
          onSaveExit={() => {
            setShowLeave(false);
            handleSaveExit();
          }}
          onContinuePlaying={() => {
            setShowLeave(false);
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
          onDiscard={() => {
            setShowLeave(false);
            handleDiscard();
          }}
        />
      )}
    </div>
  );
}
