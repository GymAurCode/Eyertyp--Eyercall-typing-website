import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, TrendingUp } from "lucide-react";
import { statsApi } from "../api/endpoints";
import type { StatsHistoryResponse } from "../lib/types";
import { useAuthStore } from "../stores/authStore";
import { useThemeChart } from "../components/test/useThemeChart";
import { readLocalResults, type LocalResult } from "../lib/localResults";
import { Badge } from "../components/ui";
import {
  Card,
  CardHeader,
  ErrorNotice,
  LoadingBlock,
  PageHeader,
  PageShell,
  RequireAuth,
  Segmented,
  Stat,
} from "../components/ui";

const RANGES = [
  { value: 7, label: "7d" },
  { value: 30, label: "30d" },
  { value: 90, label: "90d" },
];

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  if (minutes === 0) return `${seconds}s`;
  if (minutes < 60) return `${minutes}m ${seconds}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "2026-01-05" -> "5 Jan" for compact axis labels. */
function shortDate(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export default function StatsPage() {
  const user = useAuthStore((s) => s.user);
  const chart = useThemeChart();

  const [days, setDays] = useState(30);
  const [data, setData] = useState<StatsHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!user) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    statsApi
      .history(days)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, days, reloadToken]);

  const wpmSeries = useMemo(
    () => (data?.wpm_series ?? []).map((p) => ({ ...p, label: shortDate(p.date) })),
    [data],
  );
  const accuracySeries = useMemo(
    () =>
      (data?.accuracy_series ?? []).map((p) => ({
        ...p,
        label: shortDate(p.date),
      })),
    [data],
  );

  return (
    <RequireAuth isAuthenticated={Boolean(user)} what="your statistics">
      <PageShell>
        <PageHeader
          icon={<BarChart3 size={22} />}
          title="Statistics"
          subtitle="Your speed and accuracy over time."
          actions={
            <Segmented
              ariaLabel="Time range"
              value={days}
              onChange={setDays}
              options={RANGES}
            />
          }
        />

        {error && (
          <ErrorNotice
            message={error}
            onRetry={() => setReloadToken((t) => t + 1)}
          />
        )}

        {loading && (
          <div className="flex flex-col gap-6">
            <LoadingBlock lines={1} height={80} label="Loading summary" />
            <LoadingBlock lines={1} height={280} label="Loading charts" />
          </div>
        )}

        {!loading && !error && data && (
          <div className="flex flex-col gap-6">
            {/* ── Summary ── */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Card padding="sm">
                <Stat
                  label="tests"
                  value={data.summary.total_tests.toLocaleString()}
                />
              </Card>
              <Card padding="sm">
                <Stat
                  label="time typed"
                  value={formatDuration(data.summary.total_time_ms)}
                />
              </Card>
              <Card padding="sm">
                <Stat
                  label="avg wpm"
                  value={String(Math.round(data.summary.avg_wpm))}
                  tone="accent"
                />
              </Card>
              <Card padding="sm">
                <Stat
                  label="best wpm"
                  value={String(Math.round(data.summary.best_wpm))}
                  tone="accent"
                />
              </Card>
            </div>

            {data.summary.total_tests === 0 ? (
              <Card>
                <div className="empty">
                  <span className="empty-icon">
                    <TrendingUp size={20} aria-hidden="true" />
                  </span>
                  <p className="empty-title">No tests in this period</p>
                  <p className="empty-body">
                    Run a test and it will show up here with a full breakdown of
                    your speed and accuracy.
                  </p>
                </div>
              </Card>
            ) : (
              <>
                {/* ── WPM ── */}
                <Card>
                  <CardHeader
                    title="WPM over time"
                    subtitle={`Daily average across the last ${days} days`}
                  />
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={wpmSeries} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
                        <CartesianGrid
                          stroke={chart.grid}
                          strokeDasharray="2 6"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          stroke={chart.axis}
                          tick={{ fontSize: 11, fill: chart.axis }}
                          tickLine={false}
                          axisLine={false}
                          minTickGap={24}
                        />
                        <YAxis
                          stroke={chart.axis}
                          tick={{ fontSize: 11, fill: chart.axis }}
                          tickLine={false}
                          axisLine={false}
                          width={44}
                        />
                        <Tooltip content={<SeriesTooltip unit="wpm" />} />
                        <Line
                          type="monotone"
                          dataKey="wpm"
                          stroke={chart.accent}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 3, fill: chart.accent }}
                          animationDuration={600}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                {/* ── Accuracy ── */}
                <Card>
                  <CardHeader
                    title="Accuracy over time"
                    subtitle="Percentage of correct keystrokes"
                  />
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={accuracySeries} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
                        <CartesianGrid
                          stroke={chart.grid}
                          strokeDasharray="2 6"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          stroke={chart.axis}
                          tick={{ fontSize: 11, fill: chart.axis }}
                          tickLine={false}
                          axisLine={false}
                          minTickGap={24}
                        />
                        <YAxis
                          stroke={chart.axis}
                          domain={[0, 100]}
                          tick={{ fontSize: 11, fill: chart.axis }}
                          tickLine={false}
                          axisLine={false}
                          width={44}
                        />
                        <Tooltip content={<SeriesTooltip unit="%" />} />
                        <Line
                          type="monotone"
                          dataKey="accuracy"
                          stroke={chart.correct}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 3, fill: chart.correct }}
                          animationDuration={600}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </>
            )}

            {/* ── Local results ── */}
      {!loading && !error && <LocalResultsCard days={days} />}

      {/* ── Personal bests ── */}
            {data.personal_bests.length > 0 && (
              <Card padding="none">
                <div className="p-5 pb-0">
                  <CardHeader
                    title="Personal bests"
                    subtitle="Your fastest result in each test mode"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Mode</th>
                        <th scope="col" className="table-num">
                          WPM
                        </th>
                        <th scope="col" className="table-num">
                          Accuracy
                        </th>
                        <th scope="col" className="table-num">
                          Set
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.personal_bests.map((pb) => (
                        <tr
                          key={`${pb.mode}-${pb.duration_seconds ?? ""}-${pb.word_count ?? ""}`}
                        >
                          <td className="font-medium">
                            {pb.mode === "time"
                              ? `Time ${pb.duration_seconds}s`
                              : pb.mode === "words"
                                ? `${pb.word_count} words`
                                : "Quote"}
                          </td>
                          <td className="table-num font-semibold text-[var(--text)]">
                            {Math.round(pb.wpm)}
                          </td>
                          <td className="table-num text-[var(--text-muted)]">
                            {pb.accuracy.toFixed(1)}%
                          </td>
                          <td className="table-num text-xs text-[var(--text-subtle)]">
                            {new Date(pb.updated_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}
      </PageShell>
    </RequireAuth>
  );
}

/**
 * Tests the server never received — custom text, quotes, anything over the
 * backend's 600s / 500 word limits, and every run made while signed out — are
 * stored locally. Shown here alongside the server data so they are not lost.
 */
function LocalResultsCard({ days }: { days: number }) {
  const [results, setResults] = useState<LocalResult[]>([]);

  // Read after the server fetch settles so a just-finished test shows up.
  useEffect(() => {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const recent = readLocalResults().filter(
      (r) => new Date(r.createdAt).getTime() >= cutoff,
    );
    setResults(recent);
  }, [days]);

  if (results.length === 0) return null;

  const best = Math.max(...results.map((r) => r.wpm));
  const avg = Math.round(
    results.reduce((sum, r) => sum + r.wpm, 0) / results.length,
  );

  return (
    <Card padding="none">
      <div className="p-5 pb-0">
        <CardHeader
          title="Saved in this browser"
          subtitle="Tests that could not be sent to your account"
          actions={<Badge tone="neutral">{results.length}</Badge>}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 pb-4 sm:grid-cols-4">
        <Stat label="best" value={String(Math.round(best))} tone="accent" size="sm" />
        <Stat label="average" value={String(avg)} size="sm" />
        <Stat label="total tests" value={String(results.length)} size="sm" />
      </div>

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Mode</th>
              <th scope="col" className="table-num">
                WPM
              </th>
              <th scope="col" className="table-num">
                Acc
              </th>
              <th scope="col" className="table-num">
                Consist.
              </th>
            </tr>
          </thead>
          <tbody>
            {results.slice(0, 20).map((r, i) => (
              <tr key={`${r.createdAt}-${i}`}>
                <td className="whitespace-nowrap text-[var(--text-muted)]">
                  {new Date(r.createdAt).toLocaleString(undefined, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="whitespace-nowrap font-medium">
                  {describeMode(r)}
                </td>
                <td className="table-num font-semibold">
                  {Math.round(r.wpm)}
                </td>
                <td className="table-num text-[var(--text-muted)]">
                  {r.accuracy.toFixed(1)}%
                </td>
                <td className="table-num text-[var(--text-muted)]">
                  {Math.round(r.consistency)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function describeMode(r: LocalResult): string {
  if (r.mode === "time") {
    return r.durationSeconds ? `Time ${r.durationSeconds}s` : "Time ∞";
  }
  if (r.mode === "words") {
    return r.wordCount ? `${r.wordCount} words` : "Words ∞";
  }
  return r.mode === "quote" ? "Quote" : "Custom";
}

interface Point {
  label: string;
  wpm?: number;
  accuracy?: number;
  tests?: number;
}

function SeriesTooltip({
  active,
  payload,
  unit = "",
}: {
  active?: boolean;
  payload?: Array<{ payload?: Point }>;
  unit?: string;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  const rows: Array<[string, string]> = [];
  if (point.wpm !== undefined) rows.push(["wpm", `${point.wpm}${unit}`]);
  if (point.accuracy !== undefined) rows.push(["accuracy", `${point.accuracy}${unit}`]);
  if (point.tests !== undefined) rows.push(["tests", String(point.tests)]);

  return (
    <div className="results-tooltip">
      <div className="results-tooltip-row">
        <span>{point.label}</span>
      </div>
      {rows.map(([label, value]) => (
        <div className="results-tooltip-row" key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}
