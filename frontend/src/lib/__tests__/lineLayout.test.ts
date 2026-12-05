import { describe, expect, it } from "vitest";
import {
  computeLineStartsFromWidths,
  computeVisibleTop,
  lineForPos,
} from "../lineLayout";

describe("computeLineStartsFromWidths", () => {
  it("keeps everything on one line when it fits", () => {
    const words = ["the", "quick", "brown"];
    const starts = computeLineStartsFromWidths(words, [100, 100, 100], 20, 400);
    expect(starts).toEqual([0]);
  });

  it("breaks lines greedily when width is exceeded", () => {
    const words = ["the", "quick", "brown", "fox", "jumps"];
    // each word 100px + 20px space; each line fits 2 "word+space" tokens (240 > 220 -> break)
    const starts = computeLineStartsFromWidths(words, [100, 100, 100, 100, 100], 20, 220);
    // line0 = [0,4) "the " ; line1 = [4,10) "quick " ; line2 = [10,16) "brown " ; line3 = [16,20) "fox " ; line4 = [20,25) "jumps"
    expect(starts).toEqual([0, 4, 10, 16]);
  });

  it("never produces empty lines for long words", () => {
    const words = ["supercalifragilistic", "x"];
    const starts = computeLineStartsFromWidths(words, [5000, 100], 20, 300);
    expect(starts).toEqual([0, 21]);
  });
});

describe("lineForPos", () => {
  const starts = [0, 4, 10, 16, 19];
  it("maps positions to their line", () => {
    expect(lineForPos(starts, 0)).toBe(0);
    expect(lineForPos(starts, 3)).toBe(0);
    expect(lineForPos(starts, 4)).toBe(1);
    expect(lineForPos(starts, 9)).toBe(1);
    expect(lineForPos(starts, 10)).toBe(2);
    expect(lineForPos(starts, 18)).toBe(3);
    expect(lineForPos(starts, 24)).toBe(4);
  });
});

describe("computeVisibleTop (3-line viewport)", () => {
  const starts = [0, 4, 10, 16, 19, 25, 30, 36]; // 8 lines
  it("does not scroll while the cursor is on the first lines", () => {
    expect(computeVisibleTop(starts, 0, 3)).toBe(0);
    expect(computeVisibleTop(starts, 9, 3)).toBe(0);
  });
  it("centers the cursor line when possible", () => {
    // line index 2 (pos 10) -> top = 2 - 1 = 1
    expect(computeVisibleTop(starts, 10, 3)).toBe(1);
    // line index 3 (pos 16) -> top = 3 - 1 = 2
    expect(computeVisibleTop(starts, 16, 3)).toBe(2);
  });
  it("pins to the bottom so the last line never leaves the viewport", () => {
    const lastPos = starts[7]; // 36, line 7
    expect(computeVisibleTop(starts, lastPos, 3)).toBe(5);
    expect(computeVisibleTop(starts, 100, 3)).toBe(5);
  });
  it("returns 0 when there are 3 or fewer lines", () => {
    expect(computeVisibleTop([0, 4, 10], 10, 3)).toBe(0);
    expect(computeVisibleTop([0], 0, 3)).toBe(0);
  });
});