import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Gamepad2 } from "lucide-react";
import { CombatEngine, activeTargetOf } from "./engine";
import { Scene, hasWebGL } from "./components/Scene";
import { HUD } from "./components/HUD";
import { TypingPanel } from "./components/TypingPanel";
import { SpeedChoice } from "./components/SpeedChoice";
import { Countdown } from "./components/Countdown";
import { PauseOverlay } from "./components/PauseOverlay";
import { GameOver } from "./components/GameOver";
import { ResumeDialog } from "./components/ResumeDialog";
import { LeaveDialog } from "./components/LeaveDialog";
import { TextOnlyStage } from "./components/TextOnlyStage";
import { useGamesStore } from "../../stores/gamesStore";
import {
  clearSavedRun,
  loadPB,
  loadSavedRun,
  savePB,
  saveRun,
  upsertRecord,
} from "./storage";
import type {
  EncounterRecord,
  GameState,
  PersonalBest,
  SavedRun,
  SpeedChoice as SpeedChoiceKind,
} from "./types";
import * as sounds from "./sounds";
import "./threeCombat.css";

/**
 * The page.
 *
 * Its one real job is ownership: one engine, one subscription, torn down on
 * unmount. Everything else — the fight, the typing rules, the paragraph→enemy
 * mapping, the speed progression — lives in the engine.
 *
 * The engine is built inside lazy `useState` initialisers, never during render
 * and never in a `useMemo` keyed on props. The previous build called
 * `loadSavedRun()` in the render body, which returned a fresh object every
 * time, which re-fired its subscription effect every time, whose cleanup ran
 * `engine.destroy()` — cancelling the render loop on every single frame. That
 * is why the old game looked like it froze the moment anything happened.
 */
export default function ThreeCombatPage() {
  const navigate = useNavigate();
  const updateProgress = useGamesStore((s) => s.updateProgress);

  /* Read once, at mount. Never inside render. */
  const [savedRun] = useState<SavedRun | null>(() => loadSavedRun());
  const [personalBest] = useState<PersonalBest | null>(() => loadPB());
  const [webgl] = useState(() => hasWebGL());

  const [engine, setEngine] = useState<CombatEngine>(
    () => new CombatEngine(savedRun ?? undefined),
  );
  const [state, setState] = useState<GameState>(() => engine.snapshotPublic());
  const [showLeave, setShowLeave] = useState(false);
  const [countdownDone, setCountdownDone] = useState(false);

  const globalInputRef = useRef<HTMLInputElement>(null);

  /* ── Subscription: exactly one, for the life of the current engine ── */

  useEffect(() => {
    setState(engine.snapshotPublic());

    const unsubscribe = engine.subscribe(({ event, state: next, record }) => {
      setState(next);

      /*
       * Written twice per encounter on purpose: once when it completes, and
       * again once the player answers the speed screen, because the answer
       * belongs on the same row. `upsertRecord` keys on run + encounter, so the
       * second write updates rather than duplicates.
       */
      if (record) upsertRecord(record);

      if (event === "gameover") {
        const existing = loadPB();
        if (!existing || next.score > existing.score) {
          savePB({
            score: next.score,
            encounter: next.encounter,
            wpm: next.wpm,
            accuracy: next.accuracy,
            enemiesDefeated: next.enemiesDefeated,
          });
          sounds.playNewPB();
        }
        if (next.score > 0) updateProgress("3d-combat", next.score);
        clearSavedRun();
      }
    });

    return () => {
      unsubscribe();
      /* Also true when swapping engines for a new run: the old fight's loop and
         its audio graph go with it. */
      engine.destroy();
      sounds.dispose();
    };
  }, [engine, updateProgress]);

  /* ── Keyboard ──────────────────────────────────────────────────── */

  const focusTyping = useCallback(() => {
    window.setTimeout(() => globalInputRef.current?.focus(), 60);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const phase = engine.state.phase;
      if (phase === "playing") {
        engine.pause();
        e.preventDefault();
      } else if (phase === "paused") {
        engine.resume();
        focusTyping();
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [engine, focusTyping]);

  const handleKeyDown = useCallback(
    (key: string) => {
      if (engine.state.phase !== "playing") return;
      if (engine.handleKey(key)) sounds.playKeypress();
    },
    [engine],
  );

  /* ── Flow ──────────────────────────────────────────────────────── */

  const beginRun = useCallback(() => {
    clearSavedRun();
    /* Swapping the engine unmounts the old scene and the old fight with it. */
    setEngine(new CombatEngine());
    setCountdownDone(false);
  }, []);

  const handleCountdownComplete = useCallback(() => {
    if (engine.state.phase !== "countdown") return;
    engine.startPlaying();
    setCountdownDone(true);
    focusTyping();
  }, [engine, focusTyping]);

  /**
   * Answers the speed screen.
   *
   * The new target is applied by `chooseSpeed`, then the next encounter is laid
   * out at it. Nothing is scored here: the only way points are earned in this
   * game is an elimination, and the record's `bonusPoints` stays zero.
   */
  const handleChooseSpeed = useCallback(
    (choice: SpeedChoiceKind) => {
      engine.chooseSpeed(choice);
      if (choice === "increase") sounds.playSpeedUp();
      engine.beginNextEncounter();
      setCountdownDone(false);
      engine.startCountdown();
    },
    [engine],
  );

  const handleSaveExit = useCallback(() => {
    saveRun(engine.toSave());
    navigate("/games");
  }, [engine, navigate]);

  const handleDiscard = useCallback(() => {
    clearSavedRun();
    navigate("/games");
  }, [navigate]);

  const handleBackClick = useCallback(() => {
    if (engine.state.phase === "playing" && engine.state.enemiesDefeated > 0) {
      setShowLeave(true);
    } else {
      handleDiscard();
    }
  }, [engine, handleDiscard]);

  /* ── Derived view values ───────────────────────────────────────── */

  const inPlay = state.phase === "playing" || state.phase === "paused";
  const enemiesRemaining = Math.max(0, state.encounterEnemies - state.encounterKills);

  /* Identity, not position — see `Scene` for why. */
  const enemyIds = useMemo(() => state.enemies.map((e) => e.id), [state.enemies]);
  const bulletIds = useMemo(() => state.bullets.map((b) => b.id), [state.bullets]);
  const targetId = useMemo(() => activeTargetOf(state)?.id ?? null, [state]);

  /* ── Menu ──────────────────────────────────────────────────────── */

  if (state.phase === "menu") {
    return savedRun ? (
      <ResumeDialog
        score={savedRun.score}
        encounter={savedRun.encounter}
        enemiesDefeated={savedRun.enemiesDefeated}
        targetWpm={savedRun.targetWpm}
        onResume={() => {
          /*
           * Straight back into the fight. This used to call `startCountdown`
           * while also setting `countdownDone`, which suppresses the countdown
           * component — so the phase sat on "countdown" forever and a resumed
           * run could never actually be played.
           */
          setCountdownDone(true);
          engine.startPlaying();
          focusTyping();
        }}
        onNewGame={beginRun}
      />
    ) : (
      <StartScreen
        personalBest={personalBest}
        webgl={webgl}
        onStart={() => {
          setCountdownDone(false);
          engine.startCountdown();
        }}
        onBack={() => navigate("/games")}
      />
    );
  }

  return (
    <div className="dc-game" tabIndex={-1} data-phase={state.phase}>
      {/* ── Top: HUD ── */}
      {inPlay && (
        <div className="dc-top">
          <button
            type="button"
            onClick={handleBackClick}
            className="dc-back"
            aria-label="Leave game"
          >
            <ArrowLeft size={15} />
            <span>Leave</span>
          </button>
          <HUD
            state={state}
            enemiesRemaining={enemiesRemaining}
            onPause={() => engine.pause()}
          />
        </div>
      )}

      {/* ── Middle: the fight, in its own row so nothing floats over it ── */}
      {webgl ? (
        <div className="dc-stage">
          <Scene
            engine={engine}
            enemyIds={enemyIds}
            bulletIds={bulletIds}
            targetId={targetId}
          />
        </div>
      ) : (
        <TextOnlyStage
          enemiesRemaining={enemiesRemaining}
          enemiesTotal={state.encounterEnemies}
          encounter={state.encounter}
          targetWpm={state.targetWpm}
        />
      )}

      {/* ── Bottom: the typing panel ── */}
      {inPlay && (
        <TypingPanel
          state={state}
          enemiesRemaining={enemiesRemaining}
          onKey={handleKeyDown}
        />
      )}

      {state.phase === "countdown" && !countdownDone && (
        <Countdown onComplete={handleCountdownComplete} />
      )}

      {state.phase === "speed_choice" && (
        <SpeedChoice record={choiceRecordOf(state)} onChoose={handleChooseSpeed} />
      )}

      {state.phase === "paused" && (
        <PauseOverlay
          onResume={() => {
            engine.resume();
            focusTyping();
          }}
          onSaveExit={handleSaveExit}
        />
      )}

      {state.phase === "gameover" && (
        <GameOver
          state={state}
          onPlayAgain={beginRun}
          onBackToGames={() => navigate("/games")}
        />
      )}

      {showLeave && (
        <LeaveDialog
          onSaveExit={() => {
            setShowLeave(false);
            handleSaveExit();
          }}
          onContinuePlaying={() => {
            setShowLeave(false);
            focusTyping();
          }}
          onDiscard={() => {
            setShowLeave(false);
            handleDiscard();
          }}
        />
      )}

      {/* Keystrokes land here as well, so the game is playable on a device with
          no physical keyboard without duplicating the typing rules. */}
      <input
        ref={globalInputRef}
        type="text"
        className="dc-sr-input"
        aria-label="Type the paragraph"
        onKeyDown={(e) => {
          if (e.key === "Tab" || e.key === "Escape") return;
          if (e.key.length === 1) {
            e.preventDefault();
            handleKeyDown(e.key);
          }
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
    </div>
  );
}

/**
 * The record the speed screen renders.
 *
 * The engine holds it, because the engine is what knows when the encounter is
 * over. This is the fallback for the one render that happens before the first
 * `encounter_complete` event lands.
 */
function choiceRecordOf(state: GameState): EncounterRecord {
  if (state.pendingChoice) return state.pendingChoice;
  const summary = state.lastEncounterSummary;
  return {
    id: `${state.runId}#${state.encounter}`,
    runId: state.runId,
    encounter: state.encounter,
    paragraph: state.encounterParagraph,
    completedAt: Date.now(),
    targetWpm: summary?.targetWpm ?? state.targetWpm,
    actualWpm: summary?.actualWpm ?? 0,
    accuracy: summary?.accuracy ?? state.accuracy,
    durationMs: summary?.durationMs ?? 0,
    enemiesEliminated: summary?.enemiesEliminated ?? 0,
    enemiesTotal: summary?.enemiesTotal ?? state.encounterEnemies,
    scoreGained: summary?.scoreGained ?? 0,
    speedChoice: null,
    nextTargetWpm: null,
    bonusPoints: 0,
  };
}

/** The start card — and the place the WebGL fallback explains itself. */
function StartScreen({
  personalBest,
  onStart,
  onBack,
  webgl,
}: {
  personalBest: PersonalBest | null;
  onStart: () => void;
  onBack: () => void;
  webgl: boolean;
}) {
  return (
    <div className="dc-overlay">
      <div className="dc-start">
        <span className="dc-start-kicker">
          <Gamepad2 size={14} aria-hidden="true" />
          Mission briefing
        </span>
        <h1 className="dc-start-title">3D Combat</h1>
        <p className="dc-start-lede">
          Each paragraph is an encounter, and its length decides how many hostiles
          walk in — roughly five per twenty-five words. You clear the field by
          finishing the paragraph and putting them all down.
        </p>

        {!webgl && (
          <p className="dc-start-warning" role="status">
            <AlertTriangle size={15} aria-hidden="true" />
            WebGL is unavailable here, so the battlefield is hidden. The encounter
            still plays: typing, hostiles, health and the speed choice all work, and
            the roster is listed above the typing panel.
          </p>
        )}

        <dl className="dc-start-rules">
          <Rule term="Correct character">
            Fires a round at the nearest hostile — one shot every four characters.
          </Rule>
          <Rule term="Mistake">
            No shot, and your chain resets.
          </Rule>
          <Rule term="Target speed">
            Starts at 5 wpm. Clear a paragraph and you choose whether the next one is
            5 wpm faster.
          </Rule>
          <Rule term="Encounter ends">
            Paragraph finished and every hostile down.
          </Rule>
        </dl>

        {personalBest && personalBest.score > 0 && (
          <div className="dc-start-pb">
            <span className="dc-hud-label">Personal best</span>
            <span className="dc-start-pb-value">{personalBest.score.toLocaleString()}</span>
            <span className="dc-hud-label">
              {personalBest.enemiesDefeated} hostiles · encounter {personalBest.encounter}
            </span>
          </div>
        )}

        <div className="dc-start-actions">
          <button type="button" className="dc-btn dc-btn-primary" onClick={onStart}>
            Start mission
          </button>
          <button type="button" className="dc-btn dc-btn-ghost" onClick={onBack}>
            Back to games
          </button>
        </div>
      </div>
    </div>
  );
}

function Rule({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="dc-start-rule">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}