import { describe, expect, it } from "vitest";
import { LEVELS } from "../levels";
import { buildMap } from "../mapBuilder";

describe("Tactical Type 3D battlefield props", () => {
  it("keeps crate cover sparse across all theatres", () => {
    const crateCount = LEVELS.reduce(
      (total, level) =>
        total +
        buildMap(level).props.filter((prop) => prop.kind === "crate").length,
      0,
    );

    expect(crateCount).toBeLessThan(25);
  });
});
