import { memo, useEffect, useRef } from "react";
import type { TypingEngine } from "../../engine/typingEngine";
import { Target, Zap, AlertTriangle, TrendingUp } from "lucide-react";

interface LeftStatsPanelProps {
  engine: TypingEngine;
  active: boolean;
}

function LeftStatsPanelInner({ engine, active }: LeftStatsPanelProps) {
  const wpmRef = useRef<HTMLDivElement>(null);
  const accRef = useRef<HTMLDivElement>(null);
  const rawRef = useRef<HTMLDivElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const charsRef = useRef<HTMLDivElement>(null);
  const analysisRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef({ wpm: -1, acc: -1, raw: -1, err: -1, chars: -1 });

  useEffect(() => {
    if (!active) return;
    const unsub = engine.subscribe(() => {
      const snap = engine.snapshot();
      const wpm = snap.started ? Math.round(snap.adjustedWpm) : 0;
      const raw = snap.started ? Math.round(snap.rawWpm) : 0;
      const acc = snap.started ? Math.round(snap.accuracy * 10) / 10 : 0;
      const err = snap.errors;
      const chars = snap.correct + snap.incorrect;

      if (wpmRef.current && wpm !== prevRef.current.wpm) {
        wpmRef.current.textContent = String(wpm);
        prevRef.current.wpm = wpm;
      }
      if (rawRef.current && raw !== prevRef.current.raw) {
        rawRef.current.textContent = String(raw);
        prevRef.current.raw = raw;
      }
      if (accRef.current && acc !== prevRef.current.acc) {
        accRef.current.textContent = `${acc}%`;
        prevRef.current.acc = acc;
      }
      if (errRef.current && err !== prevRef.current.err) {
        errRef.current.textContent = String(err);
        prevRef.current.err = err;
      }
      if (charsRef.current && chars !== prevRef.current.chars) {
        charsRef.current.textContent = String(chars);
        prevRef.current.chars = chars;
      }

      // Analysis text
      if (analysisRef.current && snap.started) {
        const analysis = generateAnalysis(snap);
        if (analysis !== analysisRef.current.textContent) {
          analysisRef.current.textContent = analysis;
        }
      }
    });
    return unsub;
  }, [engine, active]);

  // Initial analysis
  const initialAnalysis = "Start typing to see your analysis...";

  return (
    <>
      {/* WPM Card */}
      <div className="test-card">
        <div className="test-card-title">
          <Zap size={12} style={{ color: "var(--accent)" }} />
          Speed
        </div>
        <div className="test-stat-big">
          <div ref={wpmRef} className="test-stat-big-value">0</div>
          <div className="test-stat-big-unit">WPM</div>
          <div className="test-stat-big-label">Words Per Minute</div>
        </div>
      </div>

      {/* Accuracy Card */}
      <div className="test-card">
        <div className="test-card-title">
          <Target size={12} style={{ color: "var(--correct)" }} />
          Accuracy
        </div>
        <div className="test-stat-big">
          <div ref={accRef} className="test-stat-big-value" style={{ color: "var(--correct)" }}>0%</div>
          <div className="test-stat-big-label">Accuracy</div>
        </div>
      </div>

      {/* Detailed Stats */}
      <div className="test-card">
        <div className="test-stat-row">
          <span className="test-stat-label">
            <Zap size={12} style={{ color: "var(--accent)" }} />
            Raw WPM
          </span>
          <span ref={rawRef} className="test-stat-value">0</span>
        </div>
        <div className="test-stat-row">
          <span className="test-stat-label">
            <AlertTriangle size={12} style={{ color: "var(--incorrect)" }} />
            Errors
          </span>
          <span ref={errRef} className="test-stat-value" style={{ color: "var(--incorrect)" }}>0</span>
        </div>
        <div className="test-stat-row">
          <span className="test-stat-label">
            <TrendingUp size={12} style={{ color: "var(--sub)" }} />
            Characters
          </span>
          <span ref={charsRef} className="test-stat-value">0</span>
        </div>
      </div>

      {/* Analysis */}
      <div className="test-card">
        <div className="test-card-title">
          <TrendingUp size={12} style={{ color: "var(--accent)" }} />
          Typing Analysis
        </div>
        <div className="test-analysis">
          <div ref={analysisRef} className="test-analysis-text">
            {initialAnalysis}
          </div>
        </div>
      </div>
    </>
  );
}

function generateAnalysis(snap: any): string {
  if (!snap.started) return "Start typing to see your analysis...";

  const acc = snap.accuracy;
  const wpm = snap.adjustedWpm;
  const err = snap.errors;
  const correct = snap.correct;

  if (correct < 5) return "Keep going — building your rhythm...";

  const parts: string[] = [];

  if (acc >= 98) parts.push("Excellent accuracy — you're typing cleanly.");
  else if (acc >= 95) parts.push("Good accuracy with minor slips.");
  else if (acc >= 90) parts.push("Decent accuracy — slow down slightly for precision.");
  else parts.push("Focus on accuracy over speed.");

  if (wpm >= 80) parts.push("Outstanding speed!");
  else if (wpm >= 60) parts.push("Solid speed — keep building.");
  else if (wpm >= 40) parts.push("Good pace — you're improving.");
  else parts.push("Take your time to build muscle memory.");

  if (err > 5) parts.push(`${err} errors so far — watch your finger placement.`);

  return parts.join(" ");
}

const LeftStatsPanel = memo(LeftStatsPanelInner);
export default LeftStatsPanel;
