import { useEffect, useState } from "react";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { useTacticalStore } from "../state/useTacticalStore";
import { tacticalAudio } from "../audio";
import { num } from "./format";

interface PauseScreenProps {
  onResume: () => void;
  onRestart: () => void;
  onAbandon: () => void;
}

export function PauseScreen({ onResume, onRestart, onAbandon }: PauseScreenProps) {
  const hud = useTacticalStore((state) => state.hud);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Escape") {
        event.preventDefault();
        onResume();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onResume]);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4200);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <div className="tt-screen tt-pause">
      <div className="tt-pause-card">
        <div className="tt-pause-head">
          <div>
            <p className="tt-kicker">SIMULATION SUSPENDED</p>
            <h1 className="tt-pause-title">HOLD</h1>
            <p className="tt-pause-sub">
              {hud.levelName} · WAVE {hud.wave}/{hud.totalWaves}
            </p>
          </div>
          <span className="tt-chip">{hud.callsign}</span>
        </div>

        <div className="tt-pause-stats">
          <div>
            <span>SCORE</span>
            <b>{num(hud.score)}</b>
          </div>
          <div>
            <span>KILLS</span>
            <b>{hud.kills}</b>
          </div>
          <div>
            <span>ACCURACY</span>
            <b>{hud.accuracy.toFixed(1)}%</b>
          </div>
          <div>
            <span>COMBO</span>
            <b>{hud.combo}</b>
          </div>
        </div>

        <div className="tt-pause-actions">
          <button
            type="button"
            className="tt-btn tt-btn--primary tt-btn--wide"
            onClick={() => {
              tacticalAudio.uiClick();
              onResume();
            }}
          >
            <Play size={15} /> RESUME MISSION
          </button>
          <button
            type="button"
            className="tt-btn tt-btn--wide"
            onClick={() => {
              tacticalAudio.uiClick();
              onRestart();
            }}
          >
            <RotateCcw size={14} /> RESTART WAVE
          </button>
          <button
            type="button"
            className={`tt-btn tt-btn--wide ${
              armed ? "tt-btn--danger" : "tt-btn--ghost"
            }`}
            onClick={() => {
              tacticalAudio.uiClick();
              if (!armed) {
                setArmed(true);
                return;
              }
              onAbandon();
            }}
          >
            <ArrowLeft size={14} />
            {armed ? "CONFIRM ABANDON" : "ABANDON MISSION"}
          </button>
        </div>

        <p className="tt-pause-hint">
          <b>ESC</b> resumes · progress is saved at the start of each wave
        </p>
      </div>
    </div>
  );
}
