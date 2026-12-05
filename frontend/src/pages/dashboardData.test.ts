import { describe, expect, it } from "vitest";
import {
  buildHeatmapWeeks,
  buildMonthlyChartData,
  formatTypingDuration,
  summarizeActivity,
} from "./dashboardData";

describe("dashboard data helpers", () => {
  it("builds a 365-day heatmap from recorded dates without counting padding", () => {
    const activity = [
      { date: "2026-03-14", tests: 2, time_ms: 125000 },
      { date: "2026-03-15", tests: 7, time_ms: 420000 },
    ];

    const weeks = buildHeatmapWeeks(activity, "2026-03-15");
    const days = weeks.flatMap((week) => week.days).filter((day) => day !== null);

    expect(days).toHaveLength(365);
    expect(days[0]?.date).toBe("2025-03-16");
    expect(days[days.length - 1]?.date).toBe("2026-03-15");
    expect(days.find((day) => day?.date === "2026-03-14")).toMatchObject({
      tests: 2,
      timeMs: 125000,
      level: 2,
    });
    expect(days.find((day) => day?.date === "2026-03-15")?.level).toBe(4);
  });

  it("summarizes only active dates and calculates their longest consecutive run", () => {
    expect(
      summarizeActivity([
        { date: "2026-03-11", tests: 1, time_ms: 20000 },
        { date: "2026-03-12", tests: 0, time_ms: 0 },
        { date: "2026-03-13", tests: 1, time_ms: 30000 },
        { date: "2026-03-14", tests: 2, time_ms: 40000 },
        { date: "2026-03-15", tests: 4, time_ms: 50000 },
      ]),
    ).toEqual({
      activeDays: 4,
      totalTests: 8,
      longestStreak: 3,
    });
  });

  it("leaves days without tests as chart gaps instead of inventing zero-WPM points", () => {
    const points = buildMonthlyChartData(
      "2026-03",
      [
        { date: "2026-03-01", wpm: 40, accuracy: 98, tests: 1 },
        { date: "2026-03-02", wpm: 0, accuracy: 0, tests: 0 },
        { date: "2026-03-03", wpm: 52, accuracy: 96, tests: 2 },
      ],
      [
        { date: "2026-03-01", wpm: 0, accuracy: 98, tests: 1 },
        { date: "2026-03-02", wpm: 0, accuracy: 0, tests: 0 },
        { date: "2026-03-03", wpm: 0, accuracy: 96, tests: 2 },
      ],
      [
        { date: "2026-03-01", tests: 1, time_ms: 60000 },
        { date: "2026-03-02", tests: 0, time_ms: 0 },
        { date: "2026-03-03", tests: 2, time_ms: 125000 },
      ],
    );

    expect(points.map((point) => point.wpm)).toEqual([40, null, 52]);
    expect(points.map((point) => point.accuracy)).toEqual([98, null, 96]);
  });

  it("formats typing time with millisecond precision", () => {
    expect(formatTypingDuration(3_723_456)).toBe("1h 2m 3.456s");
    expect(formatTypingDuration(60_000)).toBe("1m");
  });
});
