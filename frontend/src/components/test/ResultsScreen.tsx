import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, RotateCcw, Share2, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import type { TestCompleteResponse } from "../../lib/types";
import type { FallbackResult } from "../../engine/useTypingTest";
import type { TypingEngine } from "../../engine/typingEngine";
import {
  describeTestType,
  describeTestTypeInline,
  type PerfSample,
  type TestType,
} from "../../engine/testState";
import { movingAverage, clampPercent, finiteOrZero, safeCount } from "../../engine/metrics";
import { useThemeChart } from "./useThemeChart";
import { saveLocalResult } from "../../lib/localResults";
import { useAuthStore } from "../../stores/authStore";
import { Button } from "../ui";
import WordsHistoryModal from "./WordsHistoryModal";

export interface ResultsScreenProps {
  /** Server result, or null when the test could not be saved. */
  result: TestCompleteResponse | null;
  /** Always present: the client-side metrics. */
  local: FallbackResult;
  samples: PerfSample[];
  /** The expected text, used by the words-history modal. */
  text: string;
  /** The finished engine, used to replay the log for the words history. */
  engine: TypingEngine | null;
  testType: TestType | null;
  onNextTest: () => void;
  onRestartTest: () => void;
}

/** Animates 0 -> target with an ease-out curve. Returns the live value. */
function useCountUp(target: number, duration = 900, enabled = true): number {
  const [value, setValue] = useState(0);
  const frameRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }

    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target, duration, enabled]);

  return value;
}

/* ── Chart data ─────────────────────────────────────────────── */

interface ChartPoint extends PerfSample {
  /** Centred moving average, drawn as a dashed trend line. */
  trend: number | null;
  /**
   * Plotted on the right-hand "Errors" axis. Recharts draws a dot per point, so
   * a single scatter series needs one series per possible error count.
   */
  err0?: number;
  err1?: number;
  err2?: number;
  err3?: number;
  err4plus?: number;
}

const MAX_MARKED_ERRORS = 4;

function buildPoints(samples: PerfSample[]): ChartPoint[] {
  const trend = movingAverage(
    samples.map((s) => s.wpm),
    5,
  );

  return samples.map((s, i) => {
    const point: ChartPoint = { ...s, trend: trend[i] };

    // Only plot a marker on seconds that actually had an error.
    if (s.errors > 0) {
      const slot = Math.min(s.errors, MAX_MARKED_ERRORS);
      if (slot === 1) point.err1 = s.errors;
      else if (slot === 2) point.err2 = s.errors;
      else if (slot === 3) point.err3 = s.errors;
      else point.err4plus = s.errors;
    }

    return point;
  });
}

/** Seconds with at least one error, for the "x" marker overlay. */
function errorSeconds(samples: PerfSample[]): number[] {
  return samples.filter((s) => s.errors > 0).map((s) => s.time);
}

/* ── Presentation helpers ───────────────────────────────────── */

export default function ResultsScreen({
  result,
  local,
  samples,
  text,
  engine,
  testType,
  onNextTest,
  onRestartTest,
}: ResultsScreenProps) {
  const chart = useThemeChart();
  const reduced = useReducedMotion();
  const user = useAuthStore((s) => s.user);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  // Prefer the server's authoritative numbers; fall back to the local snapshot.
  // Both sides are funnelled through the safe helpers: the server payload is
  // not trusted to be finite, and one Infinity here produces a chart with no
  // visible axes.
  const r = result?.result;
  const pick = (serverValue: number | undefined, localValue: number): number =>
    r && serverValue !== undefined ? finiteOrZero(serverValue) : finiteOrZero(localValue);

  const wpm = pick(r?.adjusted_wpm, local.wpm);
  const rawWpm = pick(r?.raw_wpm, local.rawWpm);
  const accuracy = clampPercent(pick(r?.accuracy, local.accuracy));
  const consistency = clampPercent(pick(r?.consistency, local.consistency));
  const elapsedMs = safeCount(pick(r?.elapsed_ms, local.elapsedMs));

  const isPb = result?.is_new_personal_best ?? false;
  const isMatch = result?.personal_best_celebration?.is_match ?? false;
  const saved = Boolean(result) || Boolean(user);

  const animate = !reduced;
  const animatedWpm = useCountUp(Math.round(wpm), 900, animate);
  const animatedAcc = useCountUp(Math.round(accuracy), 800, animate);

  const points = useMemo(() => buildPoints(samples), [samples]);
  const errors = useMemo(() => errorSeconds(samples), [samples]);

  /**
   * Under three seconds of data a line chart is meaningless: a single point has
   * no slope and two points produce a straight diagonal. The spec asks for
   * points only in that case, so the curve is dropped and dots are drawn.
   */
  const tooShortForCurve = points.length < 3;

  const testTypeParts = testType ? describeTestType(testType) : null;

  /**
   * Persist locally so Statistics can show tests the server never received.
   *
   * The ref makes this a genuine once-per-mount write. The effect used to
   * depend on the derived figures, which change while the count-up animation
   * runs, so a single result could be written to localStorage several times.
   */
  const localSavedRef = useRef(false);
  useEffect(() => {
    if (result) return; // already stored server-side
    if (localSavedRef.current) return;
    localSavedRef.current = true;

    saveLocalResult({
      wpm,
      rawWpm,
      accuracy,
      consistency,
      mode: testType?.mode ?? "time",
      durationSeconds: testType?.durationSeconds ?? null,
      wordCount: testType?.wordCount ?? null,
      punctuation: testType?.punctuation ?? false,
      numbers: testType?.numbers ?? false,
      elapsedMs,
      createdAt: new Date().toISOString(),
    });
  }, [result, wpm, rawWpm, accuracy, consistency, testType, elapsedMs]);

  const shareText = `TypeMaster — ${Math.round(wpm)} wpm at ${Math.round(
    accuracy,
  )}% accuracy${
    testType ? ` (${describeTestTypeInline(testType)})` : ""
  }`;

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "TypeMaster", text: shareText });
        return;
      }
      await navigator.clipboard.writeText(
        `${shareText}\n${window.location.origin}/`,
      );
      setShareNote("Copied to clipboard");
    } catch {
      // User dismissed the share sheet.
    }
  };

  /* ── Animation timing ──────────────────────────────────────── */
  // The chart draws first, then error markers land over its timeline.
  const CHART_MS = 1200;
  const ERROR_MS = reduced ? 0 : 1500;

  return (
    <motion.div
      className="results"
      initial={reduced ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
    >
      <div className="results-layout">
        {/* ── Left column ── */}
        <aside className="results-side">
          <div className="results-hero">
            <div className="results-hero-item">
              <span className="results-hero-label">wpm</span>
              <span className="results-hero-value">{Math.round(animatedWpm)}</span>
            </div>
            <div className="results-hero-item">
              <span className="results-hero-label">acc</span>
              <span className="results-hero-value">
                {Math.round(animatedAcc)}%
              </span>
            </div>
          </div>

          {testTypeParts && (
            <div className="results-testtype">
              <div className="results-testtype-mode">
                {testTypeParts.mode}
                {testTypeParts.detail ? ` ${testTypeParts.detail}` : ""}
              </div>
              <div className="results-testtype-lang">{testTypeParts.language}</div>
              {testTypeParts.modifiers.length > 0 && (
                <div className="results-testtype-mods">
                  {testTypeParts.modifiers.join(" · ")}
                </div>
              )}
            </div>
          )}

          {isPb && (
            <motion.div
              className="results-pb"
              initial={reduced ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                delay: reduced ? 0 : 0.4,
                duration: 0.3,
              }}
            >
              <Award size={14} aria-hidden="true" />
              {isMatch ? "Matched personal best" : "New personal best"}
            </motion.div>
          )}
        </aside>

        {/* ── Main column ── */}
        <div className="results-main">
          {points.length > 0 ? (
            <div className="results-chart-wrap">
              <div className="results-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={points}
                    margin={{ top: 10, right: 44, bottom: 4, left: 4 }}
                  >
                    <CartesianGrid
                      stroke={chart.grid}
                      strokeDasharray="2 6"
                      vertical={false}
                    />

                    {/* Left axis: words per minute. */}
                    <YAxis
                      yAxisId="wpm"
                      orientation="left"
                      stroke={chart.axis}
                      tick={{ fontSize: 11, fill: chart.axis }}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                      label={{
                        value: "Words per Minute",
                        angle: -90,
                        position: "insideLeft",
                        style: { fill: chart.axis, fontSize: 11 },
                      }}
                    />

                    {/* Right axis: error counts. */}
                    <YAxis
                      yAxisId="errors"
                      orientation="right"
                      stroke={chart.error}
                      tick={{ fontSize: 11, fill: chart.error }}
                      tickLine={false}
                      axisLine={false}
                      width={34}
                      allowDecimals={false}
                      domain={[0, "auto"]}
                      label={{
                        value: "Errors",
                        angle: 90,
                        position: "insideRight",
                        style: { fill: chart.error, fontSize: 11 },
                      }}
                    />

                    <XAxis
                      xAxisId="seconds"
                      dataKey="time"
                      type="number"
                      domain={[1, Math.max(2, points.length)]}
                      allowDecimals={false}
                      stroke={chart.axis}
                      tick={{ fontSize: 11, fill: chart.axis }}
                      tickLine={false}
                      axisLine={false}
                      label={{
                        value: "seconds",
                        position: "insideBottom",
                        offset: -2,
                        style: { fill: chart.axis, fontSize: 11 },
                      }}
                    />

                    <Tooltip
                      content={<ResultsTooltip />}
                      cursor={{ stroke: chart.axis, strokeWidth: 1 }}
                    />

                    {/*
                      Every Line must repeat `xAxisId="seconds"`.

                      The XAxis above declares that id, and Recharts keys its
                      axis map by id. A Line left at the default of `0` looked
                      up an axis that does not exist and threw
                      "Specifying a(n) xAxisId requires a corresponding
                      xAxisId on the targeted graphical component Line",
                      which replaced the entire results screen.
                    */}
                    {/* Raw WPM: the grey reference line. */}
                    <Line
                      yAxisId="wpm"
                      xAxisId="seconds"
                      type="monotone"
                      dataKey="rawWpm"
                      name="raw"
                      stroke={chart.muted}
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={animate}
                      animationDuration={CHART_MS}
                    />

                    {/* Smoothed trend. */}
                    <Line
                      yAxisId="wpm"
                      xAxisId="seconds"
                      type="monotone"
                      dataKey="trend"
                      name="trend"
                      stroke={chart.accent}
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      isAnimationActive={animate}
                      animationDuration={CHART_MS}
                    />

                    {/* Primary WPM line with dots. */}
                    <Line
                      yAxisId="wpm"
                      xAxisId="seconds"
                      type="monotone"
                      dataKey="wpm"
                      name="wpm"
                      stroke={chart.accent}
                      strokeWidth={2}
                      dot={
                        tooShortForCurve
                          ? { r: 3, fill: chart.accent, strokeWidth: 0 }
                          : false
                      }
                      activeDot={{ r: 4, fill: chart.accent }}
                      isAnimationActive={animate}
                      animationDuration={CHART_MS}
                    />

                    {/* Error markers: one "x" per error count, on the right axis. */}
                    {[1, 2, 3, 4].map((n) => (
                      <Line
                        key={`err${n}`}
                        yAxisId="errors"
                        xAxisId="seconds"
                        type="linear"
                        dataKey={n === 4 ? "err4plus" : `err${n}`}
                        name="errors"
                        stroke="none"
                        legendType="none"
                        dot={{
                          r: 4,
                          fill: "transparent",
                          stroke: chart.error,
                          strokeWidth: 2,
                        }}
                        activeDot={false}
                        isAnimationActive={animate}
                        animationBegin={ERROR_MS}
                        animationDuration={200}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Legend, doubling as the count of error seconds. */}
              <div className="results-chart-legend">
                <span>
                  <i
                    className="results-chart-line"
                    style={{ background: chart.accent }}
                  />
                  wpm
                </span>
                <span>
                  <i
                    className="results-chart-line"
                    style={{ background: chart.muted }}
                  />
                  raw
                </span>
                <span>
                  <i
                    className="results-chart-line"
                    style={{
                      backgroundImage:
                        "repeating-linear-gradient(90deg, currentColor 0 4px, transparent 4px 8px)",
                    }}
                  />
                  trend
                </span>
                {errors.length > 0 && (
                  <span style={{ color: chart.error }}>
                    ✕ {errors.length} second{errors.length === 1 ? "" : "s"} with
                    errors
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="results-chart-empty">
              This test was too short to chart.
            </div>
          )}

          {/* ── Save state ── */}
          <p className="results-save">
            {saved ? (
              result ? (
                "Result saved to your account"
              ) : (
                "Result saved to this browser"
              )
            ) : (
              <>
                <Link to="/login">Sign in</Link> to save your result
              </>
            )}
          </p>
        </div>
      </div>

      <WordsHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        text={text}
        engine={engine}
      />

      {/* ── Action row ── */}
      <div className="results-actions">
        <Button variant="primary" onClick={onNextTest} title="Next test">
          <Zap size={16} aria-hidden="true" />
          <span className="sr-only">Next test</span>
        </Button>
        <Button variant="secondary" onClick={onRestartTest} title="Restart test">
          <RotateCcw size={16} aria-hidden="true" />
          <span className="sr-only">Restart test</span>
        </Button>
        <Button
          variant="secondary"
          onClick={() => setHistoryOpen(true)}
          title="Show words history"
        >
          <WordsIcon />
          <span className="sr-only">Show words history</span>
        </Button>
        <Button variant="secondary" onClick={share} title="Share result">
          <Share2 size={16} aria-hidden="true" />
          <span className="sr-only">Share result</span>
        </Button>
        {shareNote && <span className="results-share-note">{shareNote}</span>}
      </div>

      </motion.div>
  );
}

/** Words icon with an error dot, to echo the chart's error markers. */
function WordsIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7V4h16v3" />
      <path d="M9 20h6" />
      <path d="M12 4v16" />
    </svg>
  );
}

interface TooltipPayloadItem {
  payload?: ChartPoint;
}

function ResultsTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="results-tooltip">
      <div className="results-tooltip-row">
        <span>second</span>
        <b>{point.time}</b>
      </div>
      <div className="results-tooltip-row">
        <span>wpm</span>
        <b>{point.wpm}</b>
      </div>
      <div className="results-tooltip-row">
        <span>raw</span>
        <b>{point.rawWpm}</b>
      </div>
      <div className="results-tooltip-row">
        <span>errors</span>
        <b>{point.errors}</b>
      </div>
    </div>
  );
}
