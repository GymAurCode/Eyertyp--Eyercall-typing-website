import { ArrowRight, Crosshair, RotateCcw, Trophy } from "lucide-react";
import { levelById } from "../game/levels";
import { xpProgress } from "../game/persistence";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";
import { clock, num } from "./format";

interface ResultScreenProps {
  onNext: () => void;
  onReplay: () => void;
  onRetry: () => void;
  onRestartLevel: () => void;
  onLevels: () => void;
}

export function ResultScreen({
  onNext,
  onReplay,
  onRetry,
  onRestartLevel,
  onLevels,
}: ResultScreenProps) {
  const summary = useTacticalStore((state) => state.result);
  const profile = useTacticalStore((state) => state.profile);
  const checkpoint = useTacticalStore((state) => state.checkpoint);

  if (!summary) return null;

  const completed = summary.completed;
  const level = levelById(summary.levelId);
  const next = summary.levelId < 5 ? levelById(summary.levelId + 1) : null;
  const xp = xpProgress(profile.xp);
  const retryAvailable = checkpoint?.levelId === summary.levelId;
  const campaignOver = completed && !next;

  const go = (action: () => void) => () => {
    tacticalAudio.uiClick();
    action();
  };

  return (
    <div className="tt-screen tt-result">
      <div className={`tt-result-card ${completed ? "is-success" : "is-failure"}`}>
        <div className="tt-result-top">
          <div
            className={`tt-result-rank tt-result-rank--${summary.rank}`}
            aria-label={`Rank ${summary.rank}`}
          >
            {summary.rank}
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="tt-kicker">
              {completed ? "AFTER ACTION REPORT" : "EXTRACTION REPORT"} ·{" "}
              {summary.levelName}
            </p>
            <h1
              className={`tt-result-title ${
                completed ? "is-success" : "is-failure"
              }`}
            >
              {completed ? "MISSION COMPLETE" : "OPERATOR DOWN"}
            </h1>
            <p className="tt-result-sub">
              {completed
                ? campaignOver
                  ? "CAMPAIGN COMPLETE // ALL THEATRES SECURED"
                  : `${level.name} secured · ${level.boss.killLine}`
                : `${level.name} · extraction failed — checkpoint retained`}
            </p>

            <div className="tt-result-xp">
              <span>
                LEVEL {String(summary.playerLevel).padStart(2, "0")}
              </span>
              <div className="tt-xpbar">
                <i style={{ width: `${(xp.into / xp.need) * 100}%` }} />
              </div>
              <span>
                <b>+{num(summary.xpGained)} XP</b>
              </span>
            </div>
          </div>
        </div>

        <div className="tt-result-grid" aria-label="Run statistics">
          <div>
            <span>SCORE</span>
            <b>{num(summary.score)}</b>
          </div>
          <div>
            <span>KILLS</span>
            <b>{summary.kills}</b>
          </div>
          <div>
            <span>WPM</span>
            <b>{summary.wpm}</b>
          </div>
          <div>
            <span>ACCURACY</span>
            <b>{summary.accuracy.toFixed(1)}%</b>
          </div>
          <div>
            <span>BEST COMBO</span>
            <b>{summary.bestCombo}</b>
          </div>
          <div>
            <span>WORDS FIRED</span>
            <b>{summary.wordsTyped}</b>
          </div>
          <div>
            <span>DAMAGE TAKEN</span>
            <b>{summary.damageTaken}</b>
          </div>
          <div>
            <span>FIELD TIME</span>
            <b>{clock(summary.playMs)}</b>
          </div>
        </div>

        <div className="tt-result-actions">
          {completed ? (
            <>
              {next ? (
                <button
                  type="button"
                  className="tt-btn tt-btn--primary"
                  onClick={go(onNext)}
                >
                  <ArrowRight size={15} /> NEXT MISSION · {next.name}
                </button>
              ) : (
                <button type="button" className="tt-btn tt-btn--primary" onClick={go(onLevels)}>
                  <Trophy size={15} /> CAMPAIGN REVIEW
                </button>
              )}
              <button type="button" className="tt-btn" onClick={go(onReplay)}>
                <RotateCcw size={14} /> REPLAY
              </button>
              <button type="button" className="tt-btn tt-btn--ghost" onClick={go(onLevels)}>
                <Crosshair size={14} /> MISSION SELECT
              </button>
            </>
          ) : (
            <>
              {retryAvailable && (
                <button
                  type="button"
                  className="tt-btn tt-btn--primary"
                  onClick={go(onRetry)}
                >
                  <RotateCcw size={14} /> RETRY WAVE
                </button>
              )}
              <button
                type="button"
                className={`tt-btn ${retryAvailable ? "" : "tt-btn--primary"}`}
                onClick={go(onRestartLevel)}
              >
                <RotateCcw size={14} /> RESTART LEVEL
              </button>
              <button type="button" className="tt-btn tt-btn--ghost" onClick={go(onLevels)}>
                <Crosshair size={14} /> MISSION SELECT
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
