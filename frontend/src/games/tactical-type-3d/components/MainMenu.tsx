import {
  ArrowLeft,
  BarChart3,
  Crosshair,
  Keyboard,
  Settings,
  Zap,
} from "lucide-react";
import { levelById } from "../game/levels";
import { playerLevelForXp, xpProgress } from "../game/persistence";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";
import { num } from "./format";

interface MainMenuProps {
  onDeploy: () => void;
  onContinue: () => void;
  onStats: () => void;
  onSettings: () => void;
  onBack: () => void;
}

export function MainMenu({
  onDeploy,
  onContinue,
  onStats,
  onSettings,
  onBack,
}: MainMenuProps) {
  const profile = useTacticalStore((state) => state.profile);
  const checkpoint = useTacticalStore((state) => state.checkpoint);
  const audioReady = useTacticalStore((state) => state.audioReady);

  const level = playerLevelForXp(profile.xp);
  const xp = xpProgress(profile.xp);
  const averageWpm = profile.runCount
    ? Math.round(profile.wpmSum / profile.runCount)
    : 0;
  const accuracy = profile.totalTypedChars
    ? (profile.totalCorrectChars / profile.totalTypedChars) * 100
    : 100;

  const run = (action: () => void) => () => {
    tacticalAudio.uiClick();
    action();
  };

  const continueLevel = checkpoint ? levelById(checkpoint.levelId) : null;
  const continueWave = checkpoint
    ? checkpoint.waveIndex >= continueLevel!.waves.length
      ? "BOSS ENGAGEMENT"
      : `WAVE ${checkpoint.waveIndex + 1} // ${
          continueLevel!.waves[checkpoint.waveIndex]?.name ?? "ADVANCE"
        }`
    : "";

  return (
    <div className="tt-screen tt-screen--menu">
      <header className="tt-menu-head">
        <div className="tt-comms">
          <span className="tt-ping" />
          <span>TACTICAL NET // ONLINE</span>
          <span>·</span>
          <span>SECTOR SCAN COMPLETE</span>
        </div>
        <div className={`tt-save-state ${audioReady ? "is-ready" : ""}`}>
          <span className="tt-ping" />
          {audioReady ? "AUDIO LINK ESTABLISHED" : "CLICK OR TYPE TO ENABLE AUDIO"}
        </div>
      </header>

      <div className="tt-menu-body">
        <div className="tt-brand">
          <p className="tt-kicker">TT-3D // THIRD-PERSON TYPING COMBAT</p>
          <h1 className="tt-brand-title">
            TACTICAL
            <br />
            TYPE <em>3D</em>
          </h1>
          <p className="tt-brand-sub">
            An original third-person tactical shooter where every shot is a
            word. Lock a hostile by typing, roll off the firing line, and clear
            five theatres before the command element reaches the field.
          </p>

          <div className="tt-brand-rule">
            <span>OPERATOR RECORD</span>
          </div>

          <div className="tt-menu-profile">
            <div className="tt-profile-hex">
              <b>{String(level).padStart(2, "0")}</b>
              <span>LVL</span>
            </div>
            <div className="tt-profile-copy">
              <p>{profile.callsign}</p>
              <span>
                {num(profile.xp)} XP // {profile.missionsCompleted} MISSIONS
                CLEARED
              </span>
              <div className="tt-xpbar">
                <i style={{ width: `${(xp.into / xp.need) * 100}%` }} />
              </div>
            </div>
            <div className="tt-profile-best">
              <span>BEST SCORE</span>
              <b>{num(profile.bestScore)}</b>
            </div>
          </div>
        </div>

        <aside className="tt-menu-panel">
          {checkpoint && continueLevel && (
            <button
              type="button"
              className="tt-continue"
              onClick={run(onContinue)}
            >
              <span className="tt-continue-kicker">RESUME OPERATION</span>
              <b>{continueLevel.name}</b>
              <span>
                {continueWave}
                {checkpoint.score > 0 ? ` · ${num(checkpoint.score)} PTS` : ""}
              </span>
              <span className="tt-continue-go">CONTINUE MISSION →</span>
            </button>
          )}

          <div className="tt-menu-actions">
            <button
              type="button"
              className="tt-btn tt-btn--primary tt-btn--wide"
              onClick={run(onDeploy)}
            >
              <Crosshair size={17} /> SELECT MISSION
            </button>
            <button
              type="button"
              className="tt-btn tt-btn--wide"
              onClick={run(onStats)}
            >
              <BarChart3 size={15} /> STATISTICS
            </button>
            <button
              type="button"
              className="tt-btn tt-btn--wide"
              onClick={run(onSettings)}
            >
              <Settings size={15} /> SETTINGS
            </button>
            <button
              type="button"
              className="tt-btn tt-btn--ghost tt-btn--wide"
              onClick={run(onBack)}
            >
              <ArrowLeft size={15} /> BACK TO GAMES
            </button>
          </div>

          <div className="tt-last-op">
            <span>RECORDED RUNS</span>
            <b>{profile.runCount ? `${profile.runCount} OPS` : "NO OPS"}</b>
            <span>
              AVG {averageWpm} WPM // ACC {accuracy.toFixed(1)}%
            </span>
          </div>
        </aside>
      </div>

      <footer className="tt-menu-foot">
        <span>
          <Keyboard size={12} /> TYPE TO FIRE
        </span>
        <span>
          <Zap size={12} /> SPACE TO ROLL
        </span>
        <span>
          <Crosshair size={12} /> FIRST LETTER LOCKS TARGET
        </span>
        <span>
          <Settings size={12} /> ESC TO PAUSE
        </span>
        <span className="tt-foot-note">
          ORIGINAL ASSETS · SYNTHESISED AUDIO · LOCAL SAVE
        </span>
      </footer>
    </div>
  );
}
