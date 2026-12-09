import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Flame,
  Gauge,
  Keyboard,
  Target,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TitleBadge } from "../components/title-visuals";
import { statsApi } from "../api/endpoints";
import { EmptyState, ErrorNotice, PageShell } from "../components/ui";
import { useAuthStore } from "../stores/authStore";
import type { StatsHistoryResponse } from "../lib/types";
import {
  buildHeatmapWeeks,
  buildMonthlyChartData,
  formatDateKey,
  formatTypingDuration,
  getMonthKeys,
  summarizeActivity,
  type HeatmapWeek,
  type MonthlyChartPoint,
} from "./dashboardData";
import "./DashboardPage.css";

type ChartMetric = "wpm" | "accuracy";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CURRENT_MONTH = new Date().toISOString().slice(0, 7);
const CHART_COLORS: Record<ChartMetric, string> = {
  wpm: "var(--accent)",
  accuracy: "var(--correct)",
};

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const [data, setData] = useState<StatsHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [chartMetric, setChartMetric] = useState<ChartMetric>("wpm");

  useEffect(() => {
    if (!user) {
      setLoading(false);
      setData(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    statsApi
      .history(365)
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Failed to load dashboard data.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, reloadToken]);

  const activity = data?.activity ?? [];
  const heatmapWeeks = useMemo(() => buildHeatmapWeeks(activity), [activity]);
  const activitySummary = useMemo(() => summarizeActivity(activity), [activity]);
  const monthOptions = useMemo(
    () => getMonthKeys(data?.wpm_series ?? []),
    [data],
  );
  const activeMonth = monthOptions.includes(selectedMonth)
    ? selectedMonth
    : monthOptions.includes(CURRENT_MONTH)
      ? CURRENT_MONTH
      : monthOptions[0] ?? CURRENT_MONTH;
  const monthlyPoints = useMemo(
    () =>
      buildMonthlyChartData(
        activeMonth,
        data?.wpm_series ?? [],
        data?.accuracy_series ?? [],
        activity,
      ),
    [activeMonth, data, activity],
  );

  if (!user) {
    return (
      <PageShell>
        <EmptyState
          icon={<Activity size={20} aria-hidden="true" />}
          title="Sign in to view your dashboard"
          body="Your typing analytics are based on tests saved to your account."
          action={
            <div className="mt-4 flex items-center justify-center gap-2">
              <Link to="/login" state={{ returnTo: "/dashboard" }} className="btn btn-primary btn-sm">
                Log in
              </Link>
              <Link to="/register" state={{ returnTo: "/dashboard" }} className="btn btn-secondary btn-sm">
                Create an account
              </Link>
            </div>
          }
        />
      </PageShell>
    );
  }

  const summary = data?.summary;
  const stats = summary
    ? [
        {
          label: "Average WPM",
          value: Math.round(summary.avg_wpm).toLocaleString(),
          unit: "WPM",
          detail: "All-time valid-test average",
          tone: "teal",
          Icon: Gauge,
          progress: null,
        },
        {
          label: "Accuracy",
          value: summary.avg_accuracy.toFixed(1),
          unit: "%",
          detail: "Average across valid tests",
          tone: "violet",
          Icon: Target,
          progress: Math.max(0, Math.min(100, summary.avg_accuracy)),
        },
        {
          label: "Daily streak",
          value: data.current_streak.toLocaleString(),
          unit: data.current_streak === 1 ? "day" : "days",
          detail: "Consecutive active days",
          tone: "orange",
          Icon: Flame,
          progress: null,
        },
        {
          label: "Tests completed",
          value: summary.total_tests.toLocaleString(),
          unit: "tests",
          detail: "Saved to your account",
          tone: "blue",
          Icon: Keyboard,
          progress: null,
        },
      ]
    : [];

  return (
    <div className="page dashboard-page">
      <div className="container">
        <div className="dashboard-content">
          <header className="dashboard-welcome">
            <div>
              <p className="dashboard-kicker">YOUR TYPING OVERVIEW</p>
              <h1>
                Welcome back, <span className="inline-flex items-center gap-2 align-middle">
                  <span>{user.username}</span>
                  {user.title && <TitleBadge title={user.title} size="xs" />}
                </span>
              </h1>
              <p className="dashboard-welcome-note">
                Your progress, grounded in every saved test.
              </p>
            </div>
            {summary && (
              <span className="dashboard-period">
                <Activity size={14} aria-hidden="true" />
                Last 365 days
              </span>
            )}
          </header>

          {error && (
            <ErrorNotice
              message={error}
              onRetry={() => setReloadToken((token) => token + 1)}
            />
          )}

          {loading && <DashboardLoading />}

          {!loading && !error && data && (
            <>
              <section className="dashboard-stat-grid" aria-label="Typing statistics">
                {stats.map(({ label, value, unit, detail, tone, Icon, progress }) => (
                  <article
                    className={`dashboard-stat-card dashboard-stat-card--${tone}`}
                    key={label}
                  >
                    <div className="dashboard-stat-top">
                      <span className="dashboard-stat-label">{label}</span>
                      <span className="dashboard-stat-icon" aria-hidden="true">
                        <Icon size={17} strokeWidth={1.8} />
                      </span>
                    </div>
                    <div className="dashboard-stat-value">
                      <strong>{value}</strong>
                      <span>{unit}</span>
                    </div>
                    <p className="dashboard-stat-detail">{detail}</p>
                    {progress !== null && (
                      <div
                        className="dashboard-stat-progress"
                        role="progressbar"
                        aria-label="Average accuracy"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progress}
                      >
                        <span style={{ width: `${progress}%` }} />
                      </div>
                    )}
                  </article>
                ))}
              </section>

              <ActivityHeatmap
                weeks={heatmapWeeks}
                summary={activitySummary}
                hasHistory={data.summary.total_tests > 0}
              />

              <MonthlyProgress
                monthOptions={monthOptions}
                selectedMonth={activeMonth}
                metric={chartMetric}
                points={monthlyPoints}
                onMonthChange={setSelectedMonth}
                onMetricChange={setChartMetric}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DashboardLoading() {
  return (
    <div className="dashboard-loading" role="status" aria-label="Loading typing analytics">
      <div className="dashboard-stat-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="dashboard-skeleton dashboard-stat-skeleton" key={index} />
        ))}
      </div>
      <div className="dashboard-skeleton dashboard-panel-skeleton" />
      <div className="dashboard-skeleton dashboard-panel-skeleton" />
    </div>
  );
}

function ActivityHeatmap({
  weeks,
  summary,
  hasHistory,
}: {
  weeks: HeatmapWeek[];
  summary: ReturnType<typeof summarizeActivity>;
  hasHistory: boolean;
}) {
  return (
    <section className="dashboard-panel" aria-labelledby="dashboard-activity-title">
      <div className="dashboard-section-header">
        <div>
          <p className="dashboard-section-kicker">CONSISTENCY</p>
          <h2 id="dashboard-activity-title">Typing activity</h2>
          <p className="dashboard-section-description">
            A year of saved practice, day by day.
          </p>
        </div>
        <div className="dashboard-activity-summary" aria-label="Yearly activity summary">
          <SummaryMetric label="Active days" value={summary.activeDays} />
          <SummaryMetric label="Tests" value={summary.totalTests} />
          <SummaryMetric label="Longest streak" value={`${summary.longestStreak}d`} />
        </div>
      </div>

      {summary.activeDays === 0 ? (
        <div className="dashboard-empty-state" role="status">
          <span className="dashboard-empty-icon" aria-hidden="true">
            <Activity size={18} />
          </span>
          <div>
            <strong>{hasHistory ? "No activity in this 365-day window" : "No typing history yet"}</strong>
            <p>
              {hasHistory
                ? "Your saved tests are older than the period shown."
                : "Complete a saved typing test and your activity will appear here."}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div
            className="dashboard-heatmap-scroll"
            role="region"
            aria-label="Typing activity for the past 365 days"
            tabIndex={0}
          >
            <div
              className="dashboard-heatmap-grid"
              style={{ gridTemplateColumns: `32px repeat(${weeks.length}, 13px)` }}
            >
              <span aria-hidden="true" />
              {weeks.map((week, index) => (
                <span className="dashboard-heatmap-month" key={`month-${index}`}>
                  {week.monthLabel}
                </span>
              ))}

              <div className="dashboard-weekday-labels" aria-hidden="true">
                {WEEKDAYS.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              {weeks.map((week, weekIndex) => (
                <div className="dashboard-heatmap-week" key={`week-${weekIndex}`}>
                  {week.days.map((day, dayIndex) => {
                    if (!day) {
                      return (
                        <span
                          className="dashboard-heatmap-cell dashboard-heatmap-cell--outside"
                          key={`outside-${dayIndex}`}
                          aria-hidden="true"
                        />
                      );
                    }

                    const dateLabel = formatDateKey(day.date, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    });
                    const testLabel = `${day.tests} ${day.tests === 1 ? "test" : "tests"}`;
                    const tooltip = `${dateLabel} · ${testLabel} · ${formatTypingDuration(day.timeMs)} typing`;
                    return (
                      <button
                        className="dashboard-heatmap-cell"
                        data-level={day.level}
                        key={day.date}
                        type="button"
                        title={tooltip}
                        aria-label={tooltip}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-heatmap-footer">
            <p>Activity level is based on saved tests per day.</p>
            <div className="dashboard-heatmap-legend" aria-label="Activity legend: less to more">
              <span>Less</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span
                  className="dashboard-heatmap-cell"
                  data-level={level}
                  key={level}
                  aria-hidden="true"
                />
              ))}
              <span>More</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="dashboard-summary-metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function MonthlyProgress({
  monthOptions,
  selectedMonth,
  metric,
  points,
  onMonthChange,
  onMetricChange,
}: {
  monthOptions: string[];
  selectedMonth: string;
  metric: ChartMetric;
  points: MonthlyChartPoint[];
  onMonthChange: (month: string) => void;
  onMetricChange: (metric: ChartMetric) => void;
}) {
  const recordedWpm = points.filter(
    (point): point is MonthlyChartPoint & { wpm: number } => point.wpm !== null,
  );
  const firstWpm = recordedWpm[0]?.wpm;
  const latestWpm = recordedWpm[recordedWpm.length - 1]?.wpm;
  const wpmChange =
    firstWpm !== undefined && latestWpm !== undefined
      ? latestWpm - firstWpm
      : null;
  const wpmChangePercent =
    wpmChange !== null && firstWpm !== undefined && firstWpm !== 0
      ? (wpmChange / firstWpm) * 100
      : null;
  const metricHasData = points.some((point) => point[metric] !== null);
  // Round WPM bounds and ticks to multiples of five so the axis stays legible
  // instead of showing recharts' rounded interpolated values.
  const wpmAxis = useMemo(() => {
    const values = points
      .map((point) => point.wpm)
      .filter((value): value is number => value !== null);
    if (values.length === 0) return { domain: [0, 100] as [number, number], ticks: [0, 25, 50, 75, 100] };
    const low = Math.max(0, Math.floor((Math.min(...values) - 5) / 5) * 5);
    const high = Math.ceil((Math.max(...values) + 5) / 5) * 5;
    const span = high - low;
    const step = span <= 40 ? 5 : span <= 90 ? 10 : 20;
    const ticks: number[] = [];
    for (let value = low; value <= high; value += step) ticks.push(value);
    return { domain: [low, high] as [number, number], ticks };
  }, [points]);
  const accuracyTicks = [0, 20, 40, 60, 80, 100];
  const monthLabel = formatDateKey(`${selectedMonth}-01`, {
    month: "long",
    year: "numeric",
  });
  const stroke = CHART_COLORS[metric];

  return (
    <section className="dashboard-panel" aria-labelledby="dashboard-monthly-title">
      <div className="dashboard-monthly-header">
        <div>
          <p className="dashboard-section-kicker">PERFORMANCE</p>
          <h2 id="dashboard-monthly-title">Monthly progress</h2>
          <p className="dashboard-section-description">
            Daily averages from your saved tests.
          </p>
        </div>
        <label className="dashboard-month-select">
          <span className="sr-only">Select month</span>
          <select
            aria-label="Select month"
            value={selectedMonth}
            onChange={(event) => onMonthChange(event.target.value)}
          >
            {(monthOptions.length ? monthOptions : [selectedMonth]).map((month) => (
              <option value={month} key={month}>
                {formatDateKey(`${month}-01`, { month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="dashboard-monthly-toolbar">
        <div className="dashboard-metric-toggle" role="group" aria-label="Monthly chart metric">
          <button
            className={metric === "wpm" ? "is-active" : ""}
            type="button"
            aria-pressed={metric === "wpm"}
            onClick={() => onMetricChange("wpm")}
          >
            WPM
          </button>
          <button
            className={metric === "accuracy" ? "is-active" : ""}
            type="button"
            aria-pressed={metric === "accuracy"}
            onClick={() => onMetricChange("accuracy")}
          >
            Accuracy
          </button>
        </div>

        <div className="dashboard-wpm-comparison">
          {wpmChange === null ? (
            <span className="dashboard-comparison-empty">WPM change appears after a saved test</span>
          ) : (
            <>
              <span className="dashboard-comparison-values">
                First <strong>{firstWpm?.toFixed(1)} WPM</strong>
                <span aria-hidden="true">→</span>
                Latest <strong>{latestWpm?.toFixed(1)} WPM</strong>
              </span>
              <span className={`dashboard-comparison-change${wpmChange < 0 ? " is-down" : ""}`}>
                {wpmChange < 0 ? (
                  <ArrowDownRight size={14} aria-hidden="true" />
                ) : (
                  <ArrowUpRight size={14} aria-hidden="true" />
                )}
                {wpmChange > 0 ? "+" : ""}
                {wpmChange.toFixed(1)} WPM
                {wpmChangePercent !== null && (
                  <span>
                    ({wpmChangePercent > 0 ? "+" : ""}
                    {wpmChangePercent.toFixed(1)}%)
                  </span>
                )}
              </span>
            </>
          )}
        </div>
      </div>

      {metricHasData ? (
        <div className="dashboard-chart" role="img" aria-label={`${metric === "wpm" ? "WPM" : "Accuracy"} trend for ${monthLabel}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 10, right: 12, bottom: 0, left: -18 }}>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 6"
              />
              <XAxis
                dataKey="day"
                interval={Math.max(0, Math.ceil(points.length / 10) - 1)}
                tick={{ fill: "var(--text-subtle)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickMargin={10}
              />
              <YAxis
                width={48}
                domain={metric === "accuracy" ? [0, 100] : wpmAxis.domain}
                ticks={metric === "accuracy" ? accuracyTicks : wpmAxis.ticks}
                tick={{ fill: "var(--text-subtle)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tickFormatter={(value: number) =>
                  metric === "accuracy" ? `${value}%` : String(value)
                }
              />
              <Tooltip
                content={<MonthlyChartTooltip metric={metric} />}
                cursor={{ stroke: "var(--text-muted)", strokeDasharray: "3 4" }}
              />
              {/* Straight segments between the days that have tests, so the line
                  reads like a real trend instead of a smoothed approximation.
                  Days without a saved test are bridged rather than cutting it. */}
              <Line
                type="linear"
                dataKey={metric}
                stroke={stroke}
                strokeWidth={2}
                dot={{ r: 2.5, fill: stroke, strokeWidth: 0 }}
                activeDot={{ r: 4, strokeWidth: 0, fill: stroke }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="dashboard-chart-empty" role="status">
          <span className="dashboard-chart-empty-icon" aria-hidden="true">
            <Activity size={18} />
          </span>
          <strong>No saved tests for {monthLabel}</strong>
          <p>Choose another month or complete a test to start a trend.</p>
        </div>
      )}
    </section>
  );
}

function MonthlyChartTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyChartPoint }>;
  metric: ChartMetric;
}) {
  const point = payload?.[0]?.payload;
  const value = point?.[metric];
  if (!active || !point || value === null || value === undefined) return null;

  const date = formatDateKey(point.date, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <div className="dashboard-chart-tooltip">
      <span>{date}</span>
      <strong>
        {metric === "wpm" ? `${value.toFixed(1)} WPM` : `${value.toFixed(1)}%`}
      </strong>
      <small>
        {point.tests} {point.tests === 1 ? "test" : "tests"}
      </small>
    </div>
  );
}