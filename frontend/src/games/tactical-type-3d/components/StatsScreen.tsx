import { useEffect, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { LEVELS } from "../game/levels";
import {
  playerLevelForXp,
  resetProfile,
  xpProgress,
} from "../game/persistence";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";
import { duration, num } from "./format";

interface StatsScreenProps {
  onBack: () => void;
}

export function StatsScreen({ onBack }: StatsScreenProps) {
  const profile = useTacticalStore((state) => state.profile);
  const setProfile = useTacticalStore((state) => state.setProfile);
  const setCheckpoint = useTacticalStore((state) => state.setCheckpoint);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4200);
    return () => window.clearTimeout(timer);
  }, [armed]);

  const level = playerLevelForXp(profile.xp);
  const xp = xpProgress(profile.xp);
  const averageWpm = profile.runCount
    ? Math.round(profile.wpmSum / profile.runCount)
    : 0;
  const accuracy = profile.totalTypedChars
    ? (profile.totalCorrectChars / profile.totalTypedChars) * 100
    : 100;

  const reset = () => {
    tacticalAudio.uiClick();
    if (!armed) {
      setArmed(true);
      return;
    }
    const fresh = resetProfile();
    setProfile(fresh);
    setCheckpoint(null);
    setArmed(false);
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
            OPERATOR DOSSIER // LOCAL RECORD
          </p>
          <h1 className="tt-screen-title">
            FIELD <em>STATISTICS</em>
          </h1>
        </div>
        <div className="tt-screen-meta">
          {profile.callsign}
          <b>{profile.runCount} RECORDED OPERATIONS</b>
        </div>
      </header>

      <div className="tt-stats">
        <section className="tt-stats-hero">
          <div className="tt-profile-hex tt-profile-hex--lg">
            <b>{String(level).padStart(2, "0")}</b>
            <span>LVL</span>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{profile.callsign}</h2>
            <p>
              {num(profile.xp)} XP · {profile.missionsCompleted} MISSIONS
              CLEARED · {profile.wordsTyped} WORDS FIRED
            </p>
            <div className="tt-xpbar">
              <i style={{ width: `${(xp.into / xp.need) * 100}%` }} />
            </div>
          </div>
        </section>

        <section className="tt-stats-grid" aria-label="Career totals">
          <div className="tt-stat-tile">
            <span>TOTAL KILLS</span>
            <b>{num(profile.totalKills)}</b>
          </div>
          <div className="tt-stat-tile">
            <span>BEST SCORE</span>
            <b>{num(profile.bestScore)}</b>
          </div>
          <div className="tt-stat-tile">
            <span>HIGHEST COMBO</span>
            <b>{num(profile.highestCombo)}</b>
          </div>
          <div className="tt-stat-tile">
            <span>AVERAGE WPM</span>
            <b>{averageWpm}</b>
            <small>ACROSS {profile.runCount} RUNS</small>
          </div>
          <div className="tt-stat-tile">
            <span>ACCURACY</span>
            <b>{accuracy.toFixed(1)}%</b>
            <small>
              {num(profile.totalCorrectChars)} / {num(profile.totalTypedChars)}
            </small>
          </div>
          <div className="tt-stat-tile">
            <span>MISSIONS CLEARED</span>
            <b>{profile.missionsCompleted}</b>
          </div>
          <div className="tt-stat-tile">
            <span>WORDS TYPED</span>
            <b>{num(profile.wordsTyped)}</b>
          </div>
          <div className="tt-stat-tile">
            <span>FIELD TIME</span>
            <b>{duration(profile.totalPlayMs)}</b>
          </div>
        </section>

        <section className="tt-table-wrap">
          <div className="tt-table-head">
            <b>Theatre Records</b>
            <span className="tt-label">BEST RESULT PER OPERATION</span>
          </div>
          <div className="tt-table">
            <div className="tt-table-row is-head">
              <span>RANK</span>
              <span>THEATRE</span>
              <span>SCORE</span>
              <span>WPM</span>
              <span>ACC</span>
              <span>STATUS</span>
            </div>
            {LEVELS.map((levelDef) => {
              const best = profile.levelBests[String(levelDef.id)];
              return (
                <div className="tt-table-row" key={levelDef.id}>
                  <span className={`tt-rank-cell tt-rank--${best?.rank ?? "D"}`}>
                    {best?.rank ?? "—"}
                  </span>
                  <span>
                    <b>{levelDef.name}</b>
                  </span>
                  <span>{best ? num(best.score) : "—"}</span>
                  <span>{best ? best.wpm : "—"}</span>
                  <span>{best ? `${best.accuracy.toFixed(1)}%` : "—"}</span>
                  <span className={best?.cleared ? "" : "is-muted"}>
                    {best?.cleared
                      ? `CLEARED · ${best.missions}`
                      : best
                        ? "IN PROGRESS"
                        : "UNPLAYED"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="tt-reset">
          <div>
            <h3>Reset Progress</h3>
            <p>
              Clears career totals, theatre records and the active checkpoint.
              This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            className={`tt-btn ${armed ? "tt-btn--danger" : "tt-btn--ghost"}`}
            onClick={reset}
          >
            <RotateCcw size={13} />
            {armed ? "CONFIRM RESET" : "RESET PROGRESS"}
          </button>
        </section>
      </div>
    </div>
  );
}
