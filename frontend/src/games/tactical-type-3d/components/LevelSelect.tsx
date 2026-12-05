import { useEffect, useState } from "react";
import { ArrowLeft, Lock, X } from "lucide-react";
import { LEVELS, levelById } from "../game/levels";
import { playerLevelForXp } from "../game/persistence";
import type { Checkpoint } from "../game/types";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";
import { num } from "./format";

interface LevelSelectProps {
  onBack: () => void;
  onDeploy: (levelId: number, checkpoint: Checkpoint | null) => void;
}

export function LevelSelect({ onBack, onDeploy }: LevelSelectProps) {
  const profile = useTacticalStore((state) => state.profile);
  const checkpoint = useTacticalStore((state) => state.checkpoint);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const selected = selectedId !== null ? levelById(selectedId) : null;
  const clearedCount = LEVELS.filter(
    (level) => profile.levelBests[String(level.id)]?.cleared,
  ).length;

  useEffect(() => {
    if (selectedId === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const open = (levelId: number) => {
    tacticalAudio.uiClick();
    setSelectedId(levelId);
  };

  const deploy = (levelId: number, cp: Checkpoint | null) => {
    tacticalAudio.uiClick();
    onDeploy(levelId, cp);
  };

  return (
    <div className="tt-screen tt-screen--page">
      <header className="tt-screen-head">
        <div>
          <button
            type="button"
            className="tt-back"
            onClick={() => {
              tacticalAudio.uiClick();
              onBack();
            }}
          >
            <ArrowLeft size={13} /> COMMAND HUB
          </button>
          <p className="tt-kicker" style={{ marginTop: 10 }}>
            OPERATIONS MAP // FIVE THEATRES
          </p>
          <h1 className="tt-screen-title">
            MISSION <em>SELECT</em>
          </h1>
        </div>
        <div className="tt-screen-meta">
          {profile.callsign} · LEVEL {String(playerLevelForXp(profile.xp)).padStart(2, "0")}
          <b>
            {clearedCount}/{LEVELS.length} THEATRES CLEARED
          </b>
          {checkpoint && (
            <span style={{ display: "block", marginTop: 4 }}>
              CHECKPOINT // {levelById(checkpoint.levelId).name}
            </span>
          )}
        </div>
      </header>

      <div className="tt-levels">
        <div className="tt-level-list">
          {LEVELS.map((level) => {
            const best = profile.levelBests[String(level.id)];
            const previous = profile.levelBests[String(level.id - 1)];
            const unlocked =
              level.id === 1 ||
              Boolean(previous?.cleared) ||
              Boolean(best) ||
              checkpoint?.levelId === level.id;
            const isCurrent = checkpoint?.levelId === level.id;
            const previousLevel = level.id > 1 ? levelById(level.id - 1) : null;

            return (
              <button
                key={level.id}
                type="button"
                disabled={!unlocked}
                className={`tt-level-card ${isCurrent ? "is-current" : ""} ${
                  unlocked ? "" : "is-locked"
                }`}
                onClick={() => unlocked && open(level.id)}
              >
                <span className="tt-level-index">
                  {String(level.id).padStart(2, "0")}
                  <em>OP</em>
                </span>

                <div className="tt-level-main">
                  <div className="tt-level-region">{level.region}</div>
                  <h2 className="tt-level-name">{level.name}</h2>
                  <p className="tt-level-desc">{level.description}</p>
                  <div className="tt-level-tags">
                    <span>
                      WAVES <b>{level.waves.length}</b>
                    </span>
                    <span>
                      BOSS <b>{level.boss.name}</b>
                    </span>
                    <span>
                      PHASES <b>{level.boss.phases}</b>
                    </span>
                    <span className="tt-diff">
                      THREAT
                      {[1, 2, 3, 4, 5].map((pip) => (
                        <i
                          key={pip}
                          className={pip <= level.difficulty ? "is-on" : ""}
                        />
                      ))}
                    </span>
                  </div>
                </div>

                <div className="tt-level-side">
                  {best ? (
                    <span className="tt-level-rank">
                      <b className={`tt-rank--${best.rank}`}>{best.rank}</b>
                      <span>{num(best.score)} PTS</span>
                    </span>
                  ) : (
                    <span className="tt-level-new">NO FIELD RECORD</span>
                  )}
                  {unlocked ? (
                    <span
                      className={`tt-level-state ${
                        best?.cleared ? "is-cleared" : ""
                      }`}
                    >
                      {best?.cleared ? "CLEARED" : isCurrent ? "IN PROGRESS" : "AVAILABLE"}
                    </span>
                  ) : (
                    <span className="tt-level-state is-locked">
                      <Lock size={8} /> LOCKED
                    </span>
                  )}
                  {!unlocked && previousLevel && (
                    <span className="tt-level-hint">
                      Clear {previousLevel.name} to unlock
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {selected && (
        <BriefingModal
          levelId={selected.id}
          checkpoint={checkpoint}
          onClose={() => setSelectedId(null)}
          onDeploy={deploy}
        />
      )}
    </div>
  );
}

function BriefingModal({
  levelId,
  checkpoint,
  onClose,
  onDeploy,
}: {
  levelId: number;
  checkpoint: Checkpoint | null;
  onClose: () => void;
  onDeploy: (levelId: number, cp: Checkpoint | null) => void;
}) {
  const profile = useTacticalStore((state) => state.profile);
  const level = levelById(levelId);
  const best = profile.levelBests[String(level.id)];
  const cp = checkpoint?.levelId === level.id ? checkpoint : null;
  const resumeWave =
    cp && cp.waveIndex >= level.waves.length
      ? "COMMAND ELEMENT"
      : cp
        ? `WAVE ${cp.waveIndex + 1}`
        : "";

  return (
    <div
      className="tt-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="tt-modal" role="dialog" aria-modal="true">
        <div className="tt-modal-head">
          <p className="tt-kicker">MISSION BRIEF // {level.codename}</p>
          <button
            type="button"
            className="tt-modal-close"
            onClick={() => {
              tacticalAudio.uiClick();
              onClose();
            }}
            aria-label="Close briefing"
          >
            <X size={14} />
          </button>
        </div>

        <h2 className="tt-modal-title">{level.name}</h2>
        <p className="tt-modal-region">
          {level.region} · DIFFICULTY {level.difficulty}/5 · BOSS {level.boss.name}
        </p>
        <p className="tt-modal-brief">{level.briefing}</p>

        <div className="tt-modal-meta">
          <div>
            <span>WAVES</span>
            <b>{level.waves.length + 1}</b>
          </div>
          <div>
            <span>BOSS PHASES</span>
            <b>{level.boss.phases}</b>
          </div>
          <div>
            <span>OPERATOR HP</span>
            <b>{level.maxHp}</b>
          </div>
          <div>
            <span>BEST RUN</span>
            <b>{best ? `${best.rank} // ${num(best.score)}` : "—"}</b>
          </div>
        </div>

        <div className="tt-modal-objectives">
          <span>WAVE OBJECTIVES</span>
          <ol>
            {level.waves.map((wave) => (
              <li key={wave.name}>{wave.objective}</li>
            ))}
          </ol>
        </div>

        <div className="tt-modal-actions">
          <button
            type="button"
            className="tt-btn tt-btn--ghost"
            onClick={() => {
              tacticalAudio.uiClick();
              onClose();
            }}
          >
            BACK
          </button>
          {cp && (
            <button
              type="button"
              className="tt-btn tt-btn--primary"
              onClick={() => onDeploy(level.id, cp)}
            >
              RESUME {resumeWave}
            </button>
          )}
          <button
            type="button"
            className={`tt-btn ${cp ? "" : "tt-btn--primary"}`}
            onClick={() => onDeploy(level.id, null)}
          >
            {best?.cleared ? "REPLAY MISSION" : "DEPLOY"}
          </button>
        </div>
      </div>
    </div>
  );
}
