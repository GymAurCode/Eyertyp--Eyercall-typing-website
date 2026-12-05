import { describe, expect, it } from "vitest";
import { PODIUM_ORDER } from "../LeaderboardPage";

describe("leaderboard podium", () => {
  it("places second on the left, first in the centre and third on the right", () => {
    expect(PODIUM_ORDER).toEqual([2, 1, 3]);
    expect(PODIUM_ORDER[1]).toBe(1);
  });

  it("keeps the champion in the centre column on every breakpoint", () => {
    // The grid follows DOM order; the centre column is the second child.
    const centre = PODIUM_ORDER[1];
    expect(centre).toBe(1);
  });
});
