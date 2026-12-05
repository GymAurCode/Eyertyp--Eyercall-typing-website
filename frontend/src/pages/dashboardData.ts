import type { ActivityPoint, StatsPoint } from "../lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface HeatmapDay {
  date: string;
  tests: number;
  timeMs: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapWeek {
  monthLabel: string | null;
  days: Array<HeatmapDay | null>;
}

export interface MonthlyChartPoint {
  date: string;
  day: number;
  tests: number;
  wpm: number | null;
  accuracy: number | null;
}

function utcDayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

function dateKey(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

function monthAbbreviation(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function activityLevel(tests: number): HeatmapDay["level"] {
  if (tests <= 0) return 0;
  if (tests === 1) return 1;
  if (tests <= 3) return 2;
  if (tests <= 6) return 3;
  return 4;
}

export function buildHeatmapWeeks(
  activity: ActivityPoint[],
  today = new Date().toISOString().slice(0, 10),
): HeatmapWeek[] {
  const endDay = utcDayNumber(today);
  const startDay = endDay - 364;
  const mondayOffset = (new Date(startDay * DAY_MS).getUTCDay() + 6) % 7;
  const gridStart = startDay - mondayOffset;
  const weekCount = Math.ceil((endDay - gridStart + 1) / 7);
  const activityByDate = new Map(activity.map((point) => [point.date, point]));
  let previousMonth = "";

  return Array.from({ length: weekCount }, (_, weekIndex) => {
    const weekStart = gridStart + weekIndex * 7;
    const weekMonth = dateKey(weekStart).slice(0, 7);
    const monthLabel =
      weekIndex === 0 || weekMonth !== previousMonth
        ? monthAbbreviation(weekMonth)
        : null;
    previousMonth = weekMonth;

    const days = Array.from({ length: 7 }, (_, dayIndex) => {
      const currentDay = weekStart + dayIndex;
      if (currentDay < startDay || currentDay > endDay) return null;

      const key = dateKey(currentDay);
      const point = activityByDate.get(key);
      const tests = point?.tests ?? 0;
      return {
        date: key,
        tests,
        timeMs: point?.time_ms ?? 0,
        level: activityLevel(tests),
      };
    });

    return { monthLabel, days };
  });
}

export function summarizeActivity(activity: ActivityPoint[]) {
  const activeDates = [...new Set(
    activity.filter((point) => point.tests > 0).map((point) => point.date),
  )].sort();
  let longestStreak = 0;
  let runningStreak = 0;
  let previousDay: number | null = null;

  for (const date of activeDates) {
    const currentDay = utcDayNumber(date);
    runningStreak =
      previousDay !== null && currentDay === previousDay + 1
        ? runningStreak + 1
        : 1;
    longestStreak = Math.max(longestStreak, runningStreak);
    previousDay = currentDay;
  }

  return {
    activeDays: activeDates.length,
    totalTests: activity.reduce((total, point) => total + point.tests, 0),
    longestStreak,
  };
}

export function getMonthKeys(points: StatsPoint[]): string[] {
  return [...new Set(points.map((point) => point.date.slice(0, 7)))]
    .sort()
    .reverse();
}

export function buildMonthlyChartData(
  month: string,
  wpmSeries: StatsPoint[],
  accuracySeries: StatsPoint[],
  activity: ActivityPoint[],
): MonthlyChartPoint[] {
  const accuracyByDate = new Map(
    accuracySeries.map((point) => [point.date, point.accuracy]),
  );
  const activityByDate = new Map(
    activity.map((point) => [point.date, point]),
  );

  return wpmSeries
    .filter((point) => point.date.startsWith(`${month}-`))
    .map((point) => {
      const activityPoint = activityByDate.get(point.date);
      const tests = activityPoint?.tests ?? 0;
      return {
        date: point.date,
        day: Number(point.date.slice(-2)),
        tests,
        wpm: tests > 0 ? point.wpm : null,
        accuracy:
          tests > 0 ? accuracyByDate.get(point.date) ?? null : null,
      };
    });
}

export function formatDateKey(
  date: string,
  options: Intl.DateTimeFormatOptions,
): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    ...options,
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatTypingDuration(timeMs: number): string {
  const totalMs = Math.max(0, Math.floor(timeMs));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = ((totalMs % 60_000) / 1000)
    .toFixed(3)
    .replace(/\.?0+$/, "");
  const parts: string[] = [];

  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (Number(seconds) > 0 || parts.length === 0) parts.push(`${seconds}s`);
  return parts.join(" ");
}
