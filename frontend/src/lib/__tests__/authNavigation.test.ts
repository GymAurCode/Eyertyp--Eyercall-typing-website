import { describe, expect, it } from "vitest";
import { authReturnTo, safeReturnTo } from "../authNavigation";

describe("auth return destinations", () => {
  it("preserves safe in-app paths with query and hash", () => {
    expect(safeReturnTo("/dashboard?tab=stats#recent")).toBe(
      "/dashboard?tab=stats#recent",
    );
  });

  it.each([
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/login",
    "/reset-password/",
    null,
  ])("falls back for unsafe destinations (%s)", (destination) => {
    expect(safeReturnTo(destination)).toBe("/dashboard");
  });

  it("uses the query destination when no router state is available", () => {
    expect(authReturnTo(null, "?returnTo=%2Fdashboard%3Ftab%3Dstats")).toBe(
      "/dashboard?tab=stats",
    );
  });
});
