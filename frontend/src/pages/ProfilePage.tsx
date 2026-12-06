import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
  Cell,
} from "recharts";
import {
  Award,
  User,
  Zap,
  Target,
  TrendingUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Camera,
  Trash2,
  Trophy,
  Activity,
} from "lucide-react";
import { usersApi, statsApi, testApi } from "../api/endpoints";
import { apiAssetUrl } from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { useThemeChart, withAlpha } from "../components/test/useThemeChart";
import {
  ProfilePrestigeAura,
  TitleBadge,
  profilePrestigeClass,
} from "../components/title-visuals";
import type {
  AnalyticsResponse,
  HistoryItem,
  HistoryResponse,
} from "../lib/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtDuration(ms: number): string {
  const s = ms // 1000
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function modeLabel(mode: string, ds: number | null, wc: number | null): string {
  if (mode === "time" && ds != null) return `${ds}s`;
  if (mode === "words" && wc != null) return `${wc}w`;
  return mode;
}

function configLabel(mode: string, ds: number | null, wc: number | null): string {
  if (mode === "time" && ds != null) return `${ds} Seconds`;
  if (mode === "words" && wc != null) return `${wc} Words`;
  return mode;
}

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "wpm_desc", label: "Highest WPM" },
  { value: "wpm_asc", label: "Lowest WPM" },
  { value: "accuracy_desc", label: "Highest Accuracy" },
  { value: "consistency_desc", label: "Highest Consistency" },
];

const HEATMAP_PERIODS = [
  { value: "3months", label: "3 Months" },
  { value: "6months", label: "6 Months" },
  { value: "year", label: "12 Months" },
];

const PAGE_SIZE = 10;

// ---------------------------------------------------------------------------
// Tooltip style for all charts
// ---------------------------------------------------------------------------

const tooltipStyle = {
  background: "var(--card-bg)",
  border: "1px solid var(--card-border)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--main)",
};

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`rounded ${className}`}
      style={{ background: "var(--card-border)", animation: "pulse 2s infinite" }}
    />
  );
}

// ---------------------------------------------------------------------------
// Profile Header
// ---------------------------------------------------------------------------

function ProfileHeader({
  profile,
  avatarUrl,
  onAvatarChange,
}: {
  profile: AnalyticsResponse["profile"];
  avatarUrl: string | null;
  onAvatarChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = () => fileRef.current?.click();

  const upload = async (file: File) => {
    setError(null);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      setError("Use a PNG, JPEG, WebP or GIF image.");
      return;
    }
    if (file.size > 1024 * 1024) {
      setError("Images must be 1 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const updated = await usersApi.uploadAvatar(file);
      onAvatarChange(updated.avatar_url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async () => {
    setError(null);
    setUploading(true);
    try {
      const updated = await usersApi.removeAvatar();
      onAvatarChange(updated.avatar_url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const src = apiAssetUrl(avatarUrl);

  return (
    <div className={`card profile-header ${profilePrestigeClass(profile.title)}`.trim()}>
      <ProfilePrestigeAura title={profile.title} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="profile-avatar">
            <div className="profile-avatar__frame" style={{ background: "var(--gradient)" }}>
              {src ? (
                <img src={src} alt={`${profile.username} profile picture`} className="profile-avatar__img" />
              ) : (
                <User size={19} className="text-white" aria-hidden="true" />
              )}
            </div>
            <button
              type="button"
              className="profile-avatar__edit"
              onClick={pick}
              disabled={uploading}
              aria-label={src ? "Change profile picture" : "Upload profile picture"}
              title={src ? "Change profile picture" : "Upload profile picture"}
            >
              <Camera size={12} aria-hidden="true" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
              }}
            />
          </div>
          <div className="min-w-0">
            <div className="profile-name-row">
              <h1 className="truncate text-lg font-bold leading-tight" style={{ color: "var(--main)" }}>
                {profile.username}
              </h1>
              {profile.title && <TitleBadge title={profile.title} size="xs" />}
            </div>
            {profile.created_at && (
              <p className="text-[11px] leading-tight" style={{ color: "var(--sub)" }}>
                Joined {fmtDate(profile.created_at)}
              </p>
            )}
            <div className="profile-avatar__actions">
              <button type="button" className="profile-avatar__action" onClick={pick} disabled={uploading}>
                {uploading ? "Uploading…" : src ? "Change photo" : "Add photo"}
              </button>
              {src && !uploading && (
                <button type="button" className="profile-avatar__action" onClick={() => void remove()}>
                  <Trash2 size={10} aria-hidden="true" /> Remove
                </button>
              )}
              {error && (
                <span className="profile-avatar__error" role="alert">
                  {error}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="profile-header__stats">
          <div>
            <div className="stat-value text-base" style={{ color: "var(--main)" }}>
              {profile.total_tests.toLocaleString()}
            </div>
            <div className="profile-stat-label">Tests</div>
          </div>
          <div>
            <div className="stat-value text-base" style={{ color: "var(--main)" }}>
              {profile.total_time_formatted}
            </div>
            <div className="profile-stat-label">Time</div>
          </div>
          <div>
            <div className="stat-value text-base gradient-text">
              {Math.round(profile.best_wpm)}
            </div>
            <div className="profile-stat-label">Best WPM</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Personal bests (best result and all-time rank per configuration)
// ---------------------------------------------------------------------------

function configKey(mode: string, seconds: number | null, words: number | null): string {
  return `${mode}|${seconds ?? ""}|${words ?? ""}`;
}

function configSortKey(mode: string, seconds: number | null, words: number | null): number {
  return (mode === "time" ? 0 : 1) * 100000 + (seconds ?? words ?? 0);
}

function PersonalBests({
  ranks,
  bests,
}: {
  ranks: AnalyticsResponse["leaderboard_ranks"];
  bests: AnalyticsResponse["mode_bests"];
}) {
  const rows = useMemo(() => {
    const merged = new Map<
      string,
      {
        mode: string;
        seconds: number | null;
        words: number | null;
        wpm: number | null;
        accuracy: number | null;
        rank: number | null;
        totalPlayers: number;
      }
    >();

    for (const b of bests) {
      merged.set(configKey(b.mode, b.duration_seconds, b.word_count), {
        mode: b.mode,
        seconds: b.duration_seconds,
        words: b.word_count,
        wpm: b.wpm,
        accuracy: b.accuracy,
        rank: null,
        totalPlayers: 0,
      });
    }
    for (const r of ranks) {
      const key = configKey(r.mode, r.duration_seconds, r.word_count);
      const existing = merged.get(key);
      if (existing) {
        existing.rank = r.rank;
        existing.totalPlayers = r.total_players;
      } else {
        merged.set(key, {
          mode: r.mode,
          seconds: r.duration_seconds,
          words: r.word_count,
          wpm: null,
          accuracy: null,
          rank: r.rank,
          totalPlayers: r.total_players,
        });
      }
    }

    return [...merged.values()].sort(
      (x, y) =>
        configSortKey(x.mode, x.seconds, x.words) - configSortKey(y.mode, y.seconds, y.words),
    );
  }, [ranks, bests]);

  if (rows.length === 0) return null;

  return (
    <div className="mb-6">
      <h2 className="text-sm font-semibold uppercase tracking-wider mb-3 flex items-center gap-2" style={{ color: "var(--sub)" }}>
        <Trophy size={14} />
        Personal bests
      </h2>
      <div className="card profile-bests">
        <table className="profile-bests__table">
          <thead>
            <tr>
              <th scope="col">Mode</th>
              <th scope="col" className="text-right">Best WPM</th>
              <th scope="col" className="text-right">Acc</th>
              <th scope="col" className="text-right">All-time rank</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={configKey(row.mode, row.seconds, row.words)}>
                <td>{configLabel(row.mode, row.seconds, row.words)}</td>
                <td className="text-right stat-value" style={{ color: "var(--main)" }}>
                  {row.wpm != null ? Math.round(row.wpm) : "—"}
                </td>
                <td className="text-right">
                  {row.accuracy != null ? `${row.accuracy.toFixed(0)}%` : "—"}
                </td>
                <td className="text-right">
                  {row.rank != null ? (
                    <>
                      #{row.rank.toLocaleString()}
                      {row.totalPlayers > 0 && (
                        <span className="profile-bests__percentile">
                          of {row.totalPlayers.toLocaleString()}
                        </span>
                      )}
                    </>
                  ) : (
                    <span style={{ color: "var(--sub)" }}>Not ranked</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Activity Heatmap
// ---------------------------------------------------------------------------

function ActivityHeatmap({
  heatmap,
  period,
  onPeriodChange,
}: {
  heatmap: AnalyticsResponse["heatmap"];
  period: string;
  onPeriodChange: (p: string) => void;
}) {
  const [hoveredDay, setHoveredDay] = useState<AnalyticsResponse["heatmap"][0] | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const daysToShow = period === "3months" ? 90 : period === "6months" ? 180 : 365;

  const heatmapMap = useMemo(() => {
    const m: Record<string, AnalyticsResponse["heatmap"][0]> = {};
    for (const d of heatmap) m[d.date] = d;
    return m;
  }, [heatmap]);

  const { weeks, dayLabels } = useMemo(() => {
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - daysToShow);
    // Align to start of week (Sunday)
    startDate.setDate(startDate.getDate() - startDate.getDay());

    const weeks: (AnalyticsResponse["heatmap"][0] | null)[][] = [];
    let currentWeek: (AnalyticsResponse["heatmap"][0] | null)[] = [];
    const current = new Date(startDate);

    while (current <= now) {
      const dateStr = current.toISOString().split("T")[0];
      currentWeek.push(heatmapMap[dateStr] ?? { date: dateStr, tests: 0, time_ms: 0, chars: 0, words: 0 });
      if (current.getDay() === 6) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
      current.setDate(current.getDate() + 1);
    }
    if (currentWeek.length > 0) weeks.push(currentWeek);

    return { weeks, dayLabels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
  }, [heatmapMap, daysToShow]);

  const getIntensity = (tests: number): number => {
    if (tests === 0) return 0;
    if (tests <= 2) return 1;
    if (tests <= 5) return 2;
    if (tests <= 10) return 3;
    return 4;
  };

  /*
   * The activity heatmap's five-step ramp.
   *
   * This encodes a second dimension — how many tests in that cell — as opacity, so
   * it needs a ramp rather than a single colour. It used to be a hard-coded purple
   * ramp, which made this the one chart in the application that ignored the theme
   * entirely: a user who switched to a teal accent still had a purple heatmap.
   *
   * `withAlpha` rather than the `--accent-a20`-style tokens, because
   * `getPropertyValue` returns those unresolved (`color-mix(…, transparent)` is a
   * declared value, not a substituted one) and an SVG paint cannot parse it. See
   * `useThemeChart.ts` for the full explanation.
   *
   * Level 0 is the theme's border colour rather than a transparent accent: an empty
   * cell still has to be visible as a cell, and "nothing at all" reads as a gap in
   * the grid rather than as a day with no tests in it.
   */
  const chart = useThemeChart();
  const colors = useMemo(
    () => [
      chart.grid,
      withAlpha(chart.accent, 0.2),
      withAlpha(chart.accent, 0.4),
      withAlpha(chart.accent, 0.65),
      chart.accent,
    ],
    [chart.accent, chart.grid],
  );

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2" style={{ color: "var(--sub)" }}>
          <Activity size={14} />
          Activity
        </h2>
        <div className="flex gap-1">
          {HEATMAP_PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => onPeriodChange(p.value)}
              className={`pill text-[10px] py-1 px-2 ${period === p.value ? "pill-active" : "pill-inactive"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div
        className="card profile-heatmap overflow-hidden relative"
        ref={containerRef}
        style={{ "--heat-cell": weeks.length > 30 ? "10px" : "12px" } as React.CSSProperties}
      >
        <div className="w-full">
          {/* Day labels row */}
          <div className="flex w-full" style={{ paddingLeft: 28 }}>
            {weeks.map((_, wi) => (
              <div key={wi} className="flex-1" />
            ))}
          </div>
          {/* Grid */}
          <div className="flex w-full">
            <div className="flex flex-col justify-between shrink-0" style={{ width: 24, marginRight: 4 }}>
              {dayLabels.map((d, i) => (
                <div key={d} className="text-[9px]" style={{ color: "var(--sub)", height: 11, lineHeight: "11px" }}>
                  {i % 2 === 1 ? d : ""}
                </div>
              ))}
            </div>
            <div className="flex flex-1 gap-[2px]">
              {weeks.map((week, wi) => (
                <div key={wi} className="profile-heatmap__week flex flex-col gap-[2px]">
                  {week.map((day, di) => {
                    if (!day) return <div key={di} className="profile-heatmap__cell" />;
                    const intensity = getIntensity(day.tests);
                    return (
                      <div
                        key={di}
                        className="profile-heatmap__cell rounded-sm cursor-pointer transition-transform hover:scale-110"
                        style={{
                          background: colors[intensity],
                          aspectRatio: "1",
                        }}
                        onMouseEnter={(e) => {
                          if (day) setHoveredDay(day);
                          const rect = e.currentTarget.getBoundingClientRect();
                          const containerRect = containerRef.current?.getBoundingClientRect();
                          if (containerRect) {
                            setTooltipPos({
                              x: rect.left - containerRect.left + rect.width / 2,
                              y: rect.top - containerRect.top - 8,
                            });
                          }
                        }}
                        onMouseLeave={() => setHoveredDay(null)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          {/* Tooltip */}
          {hoveredDay && (
            <div
              className="absolute z-50 pointer-events-none px-3 py-2 rounded-lg text-xs shadow-lg"
              style={{
                ...tooltipStyle,
                left: tooltipPos.x,
                top: tooltipPos.y,
                transform: "translate(-50%, -100%)",
              }}
            >
              <div className="font-semibold">{fmtDate(hoveredDay.date)}</div>
              <div>{hoveredDay.tests} test{hoveredDay.tests !== 1 ? "s" : ""}</div>
              {hoveredDay.tests > 0 && (
                <div>{hoveredDay.words.toLocaleString()} words · {fmtDuration(hoveredDay.time_ms)}</div>
              )}
            </div>
          )}
        </div>
        {/* Legend */}
        <div className="flex items-center gap-2 mt-3 text-[10px]" style={{ color: "var(--sub)" }}>
          <span>Less</span>
          {colors.map((c, i) => (
            <div key={i} className="rounded-sm" style={{ width: 11, height: 11, background: c }} />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Summary Statistics
// ---------------------------------------------------------------------------

function SummaryStats({ summary }: { summary: AnalyticsResponse["summary"] }) {
  // Only the figures the header and the personal-best table do not already
  // show; the dashboard carries the full breakdown.
  const rows: [string, string, boolean][] = [
    ["Avg WPM", String(summary.avg_wpm), false],
    ["Avg Acc", `${summary.avg_accuracy}%`, false],
    ["Best Acc", `${summary.best_accuracy}%`, false],
    ["Consistency", `${summary.avg_consistency}%`, false],
    ["Last 10 WPM", String(summary.last_10_avg_wpm), true],
    ["Errors", String(summary.total_errors), false],
  ];

  return (
    <div className="mb-6">
      <div className="card profile-summary">
        <div className="profile-summary__grid">
          {rows.map(([label, value, accent]) => (
            <div key={label} className="profile-summary__row">
              <span className="profile-summary__label">{label}</span>
              <span
                className="stat-value profile-summary__value"
                style={{ color: accent ? "var(--accent)" : "var(--main)" }}
              >
                {value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------

function WpmTrendChart({ data }: { data: AnalyticsResponse["wpm_trend"] }) {
  /* Resolved, not `var(--x)`: SVG presentation attributes cannot substitute a
     custom property. See the note in `PerformanceDistChart`. */
  const chart = useThemeChart();
  const [testLimit, setTestLimit] = useState(50);
  const chartData = useMemo(() => data.slice(-testLimit), [data, testLimit]);

  return (
    <div className="card mb-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2" style={{ color: "var(--sub)" }}>
          <TrendingUp size={14} />
          WPM Trend
        </h2>
        <div className="flex gap-1">
          {[10, 25, 50, 100].map((n) => (
            <button
              key={n}
              onClick={() => setTestLimit(n)}
              className={`pill text-[10px] py-1 px-2 ${testLimit === n ? "pill-active" : "pill-inactive"}`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis dataKey="index" stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} />
            <YAxis stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} width={35} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(_, payload) => {
                if (payload?.[0]) {
                  return fmtDate(payload[0].payload.date);
                }
                return "";
              }}
              formatter={(value: number, name: string) => [`${value}`, name === "wpm" ? "WPM" : "Raw"]}
            />
            <Line type="monotone" dataKey="wpm" stroke={chart.accent} strokeWidth={2} dot={false} name="wpm" />
            <Line type="monotone" dataKey="raw_wpm" stroke={chart.muted} strokeWidth={1} dot={false} strokeDasharray="4 4" name="raw" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function AccConsistencyChart({ data }: { data: AnalyticsResponse["acc_consistency_trend"] }) {
  const chart = useThemeChart();
  const [testLimit, setTestLimit] = useState(50);
  const chartData = useMemo(() => data.slice(-testLimit), [data, testLimit]);

  return (
    <div className="card mb-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2" style={{ color: "var(--sub)" }}>
          <Target size={14} />
          Accuracy & Consistency
        </h2>
        <div className="flex gap-1">
          {[10, 25, 50, 100].map((n) => (
            <button
              key={n}
              onClick={() => setTestLimit(n)}
              className={`pill text-[10px] py-1 px-2 ${testLimit === n ? "pill-active" : "pill-inactive"}`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis dataKey="index" stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} />
            <YAxis stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} width={35} domain={[0, 100]} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(_, payload) => {
                if (payload?.[0]) return fmtDate(payload[0].payload.date);
                return "";
              }}
            />
            <Line type="monotone" dataKey="accuracy" stroke={chart.correct} strokeWidth={2} dot={false} name="Accuracy" />
            <Line type="monotone" dataKey="consistency" stroke={chart.axis} strokeWidth={2} dot={false} name="Consistency" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-4 mt-2 text-[10px]" style={{ color: "var(--sub)" }}>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full" style={{ background: "var(--correct)" }} />
          Accuracy
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full" style={{ background: "var(--warning)" }} />
          Consistency
        </span>
      </div>
    </div>
  );
}

function PerformanceDistChart({ data }: { data: AnalyticsResponse["distribution"] }) {
  /*
   * Resolved from the theme rather than hard-coded.
   *
   * Recharts passes `fill` and `stroke` as SVG *presentation attributes*, and
   * `var(--x)` is not valid there — a custom property needs a CSS declaration to
   * substitute into, which an attribute does not provide. The sibling charts in
   * this file already resolve their colours through `useThemeChart` for exactly
   * this reason; these two were missed, which is why their `var(--card-border)`
   * strokes and their purple bars were the only off-theme marks on the page.
   */
  const chart = useThemeChart();

  if (data.length === 0) return null;

  return (
    <div className="card mb-6">
      <h2 className="text-sm font-semibold uppercase tracking-wider mb-4 flex items-center gap-2" style={{ color: "var(--sub)" }}>
        <BarChart3 size={14} />
        Performance Distribution
      </h2>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis dataKey="range" stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} />
            <YAxis stroke={chart.axis} tick={{ fontSize: 10, fill: chart.axis }} width={30} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
              {data.map((_, i) => (
                <Cell key={i} fill={withAlpha(chart.accent, 0.3 + (i / data.length) * 0.7)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Test History Table
// ---------------------------------------------------------------------------

function TestHistoryTable({
  data,
  loading,
  page,
  totalPages,
  total,
  sort,
  modeFilter,
  onSortChange,
  onModeFilterChange,
  onPageChange,
}: {
  data: HistoryItem[];
  loading: boolean;
  page: number;
  totalPages: number;
  total: number;
  sort: string;
  modeFilter: string;
  onSortChange: (s: string) => void;
  onModeFilterChange: (m: string) => void;
  onPageChange: (p: number) => void;
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2" style={{ color: "var(--sub)" }}>
          <Calendar size={14} />
          Test History
          <span className="text-[10px] font-normal normal-case">
            {total.toLocaleString()} test{total !== 1 ? "s" : ""}
          </span>
        </h2>
        <div className="flex gap-2 flex-wrap">
          <select
            value={modeFilter}
            onChange={(e) => onModeFilterChange(e.target.value)}
            className="pill pill-inactive text-[11px] py-1 px-2"
            style={{ appearance: "auto" }}
          >
            <option value="">All Modes</option>
            <option value="time">Time</option>
            <option value="words">Words</option>
          </select>
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value)}
            className="pill pill-inactive text-[11px] py-1 px-2"
            style={{ appearance: "auto" }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card profile-history overflow-hidden p-0">
        {/* Header - desktop */}
        <div className="profile-history-grid hidden md:grid gap-2 px-4 py-1.5 text-[10px] uppercase tracking-wider"
          style={{ color: "var(--sub)", borderBottom: "1px solid var(--card-border)" }}
        >
          <div>Mode</div>
          <div className="text-right">WPM</div>
          <div className="text-right">Raw</div>
          <div className="text-right">Acc</div>
          <div className="text-right">Cons</div>
          <div className="text-right">Chars</div>
          <div className="text-right">Date</div>
        </div>

        {loading && (
          <div className="space-y-0 p-2">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="profile-history-row flex items-center gap-3 px-2">
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-3 w-10" />
                <Skeleton className="h-3 w-10" />
                <Skeleton className="h-3 w-12" />
              </div>
            ))}
          </div>
        )}

        {!loading && data.length === 0 && (
          <div className="py-10 text-center text-sm" style={{ color: "var(--sub)" }}>
            No test results found
          </div>
        )}

        {!loading && data.map((r) => (
          <div
            key={r.id}
            className="profile-history-row profile-history-grid grid gap-1 md:gap-2 px-4 items-center transition-colors hover:bg-white/[0.02]"
            style={{ borderBottom: "1px solid var(--card-border)" }}
          >
            {/* Mobile layout */}
            <div className="md:hidden flex items-center justify-between gap-3 text-[11px]">
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--card-border)", color: "var(--sub)" }}>
                  {modeLabel(r.mode, r.duration_seconds, r.word_count)}
                </span>
                <span className="stat-value shrink-0 text-xs" style={{ color: "var(--main)" }}>
                  {r.adjusted_wpm.toFixed(1)}
                </span>
                <span className="shrink-0" style={{ color: "var(--sub)" }}>
                  {r.accuracy.toFixed(0)}%
                </span>
              </div>
              <span className="shrink-0 whitespace-nowrap text-[10px]" style={{ color: "var(--sub)" }}>
                {fmtDate(r.created_at)}
              </span>
            </div>
            {/* Desktop layout */}
            <div className="hidden md:block text-[11px]" style={{ color: "var(--sub)" }}>
              {modeLabel(r.mode, r.duration_seconds, r.word_count)}
            </div>
            <div className="hidden md:block text-right stat-value text-xs" style={{ color: "var(--main)" }}>
              {r.adjusted_wpm.toFixed(1)}
            </div>
            <div className="hidden md:block text-right text-[11px]" style={{ color: "var(--sub)" }}>
              {r.raw_wpm.toFixed(1)}
            </div>
            <div className="hidden md:block text-right text-[11px]" style={{ color: "var(--sub)" }}>
              {r.accuracy.toFixed(1)}%
            </div>
            <div className="hidden md:block text-right text-[11px]" style={{ color: "var(--sub)" }}>
              {r.consistency.toFixed(1)}%
            </div>
            <div className="hidden md:block text-right text-[10px]" style={{ color: "var(--sub)" }}>
              {r.correct_chars}/{r.incorrect_chars}/{r.extra_chars}/{r.missed_chars}
            </div>
            <div className="hidden md:block whitespace-nowrap text-right text-[10px]" style={{ color: "var(--sub)" }}>
              {fmtDate(r.created_at)} · {fmtTime(r.created_at)}
            </div>
          </div>
        ))}
      </div>

      {/* Pagination: ten rows per page. */}
      <div className="profile-history-pager">
        <span style={{ color: "var(--sub)" }}>
          {total === 0
            ? "No tests"
            : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total.toLocaleString()}`}
        </span>
        <div className="profile-history-pager__controls">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1 || loading}
            className="pill pill-inactive text-xs disabled:opacity-30"
          >
            <ChevronLeft size={13} aria-hidden="true" /> Prev
          </button>
          <span className="text-xs" style={{ color: "var(--sub)" }}>
            {Math.min(page, totalPages)} / {Math.max(totalPages, 1)}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages || loading}
            className="pill pill-inactive text-xs disabled:opacity-30"
          >
            Next <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);

  // Analytics data
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Global mode filter for every analytics block below.
  const [modeFilter, setModeFilter] = useState<string>("");
  const [heatmapPeriod, setHeatmapPeriod] = useState("3months");
  // Optimistic copy of the avatar so an upload shows immediately.
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatar_url ?? null);

  // History state
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySort, setHistorySort] = useState("newest");
  const [historyMode, setHistoryMode] = useState("");

  // Fetch analytics
  const fetchAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const params: Record<string, string | number> = { period: heatmapPeriod };
      if (modeFilter) params.mode = modeFilter;
      const res = await statsApi.analytics(params);
      setAnalytics(res);
    } catch (e) {
      setAnalyticsError((e as Error).message);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [heatmapPeriod, modeFilter]);

  // Fetch history
  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await testApi.history({
        page: historyPage,
        page_size: PAGE_SIZE,
        mode: historyMode || undefined,
        sort: historySort,
      });
      setHistory(res);
    } catch {
      /* ignore */
    } finally {
      setHistoryLoading(false);
    }
  }, [historyPage, historySort, historyMode]);

  // Depend on the signed-in id, not the whole user object: refreshing the
  // avatar writes a new user object and must not re-fetch the statistics.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    void fetchAnalytics();
  }, [fetchAnalytics, userId]);
  useEffect(() => {
    if (!userId) return;
    void fetchHistory();
  }, [fetchHistory, userId]);

  // The upload response is authoritative; mirror it everywhere the avatar shows.
  const changeAvatar = useCallback((url: string | null) => {
    setAvatarUrl(url);
    setAnalytics((prev) =>
      prev ? { ...prev, profile: { ...prev.profile, avatar_url: url } } : prev,
    );
    const current = useAuthStore.getState().user;
    if (current) useAuthStore.getState().setUser({ ...current, avatar_url: url });
  }, []);

  useEffect(() => {
    if (analytics) setAvatarUrl(analytics.profile.avatar_url);
  }, [analytics]);

  if (!user) {
    return (
      <div className="px-8 py-16 text-center">
        <p className="mb-4" style={{ color: "var(--sub)" }}>Sign in to view your statistics.</p>
        <Link to="/login" className="pill pill-active no-underline inline-flex">Log in</Link>
      </div>
    );
  }

  return (
    <div className="profile-page px-4 py-6 md:px-8">
      {/* Loading */}
      {analyticsLoading && !analytics && (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-60 w-full" />
        </div>
      )}

      {/* Error */}
      {analyticsError && (
        <div className="card text-center py-12">
          <p className="mb-3 font-semibold" style={{ color: "var(--incorrect)" }}>Unable to load statistics</p>
          <p className="text-sm mb-4" style={{ color: "var(--sub)" }}>{analyticsError}</p>
          <button onClick={() => void fetchAnalytics()} className="pill pill-active">Retry</button>
        </div>
      )}

      {/* Empty state */}
      {!analyticsLoading && !analyticsError && analytics && analytics.profile.total_tests === 0 && (
        <div className="card text-center py-16">
          <Zap size={48} className="mx-auto mb-4" style={{ color: "var(--sub)", opacity: 0.3 }} />
          <p className="text-lg font-semibold mb-2" style={{ color: "var(--main)" }}>No typing data yet</p>
          <p className="text-sm mb-6" style={{ color: "var(--sub)" }}>Complete your first typing test to start building your statistics.</p>
          <Link to="/" className="pill pill-active no-underline">
            <Zap size={14} />
            Start Typing
          </Link>
        </div>
      )}

      {/* Achievements live here, next to the rest of the personal progress. */}
      <Link to="/achievements" className="profile-achievements-link">
        <span className="profile-achievements-link__icon" aria-hidden="true">
          <Award size={18} />
        </span>
        <span className="profile-achievements-link__copy">
          <strong>Achievements</strong>
          <span>Badges and milestones you have unlocked.</span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>

      {/* Dashboard */}
      {!analyticsLoading && !analyticsError && analytics && analytics.profile.total_tests > 0 && (
        <>
          <ProfileHeader
            profile={analytics.profile}
            avatarUrl={avatarUrl}
            onAvatarChange={changeAvatar}
          />
          <PersonalBests
            ranks={analytics.leaderboard_ranks}
            bests={analytics.mode_bests}
          />
          <ActivityHeatmap
            heatmap={analytics.heatmap}
            period={heatmapPeriod}
            onPeriodChange={setHeatmapPeriod}
          />

          {/* One mode switch drives every analytics block: no duplicate period pills,
              because the activity heatmap has its own range control. */}
          <div className="profile-filter-row">
            <span style={{ color: "var(--sub)" }}>Showing</span>
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="pill pill-inactive text-xs"
              style={{ appearance: "auto" }}
              aria-label="Filter statistics by mode"
            >
              <option value="">All modes</option>
              <option value="time">Time</option>
              <option value="words">Words</option>
            </select>
          </div>

          <SummaryStats summary={analytics.summary} />
          <WpmTrendChart data={analytics.wpm_trend} />
          <AccConsistencyChart data={analytics.acc_consistency_trend} />
          <PerformanceDistChart data={analytics.distribution} />

          <TestHistoryTable
            data={history?.items ?? []}
            loading={historyLoading}
            page={historyPage}
            totalPages={history?.pages ?? 1}
            total={history?.total ?? 0}
            sort={historySort}
            modeFilter={historyMode}
            onSortChange={(s) => { setHistorySort(s); setHistoryPage(1); }}
            onModeFilterChange={(m) => { setHistoryMode(m); setHistoryPage(1); }}
            onPageChange={setHistoryPage}
          />
        </>
      )}
    </div>
  );
}