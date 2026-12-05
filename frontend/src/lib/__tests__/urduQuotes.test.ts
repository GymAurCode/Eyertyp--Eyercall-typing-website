import { describe, expect, it } from "vitest";
import { isUrduText, normalizeUrdu, urduLength } from "../urduText";
import {
  URDU_QUOTES,
  URDU_QUOTES_BY_LENGTH,
  pickUrduQuote,
} from "../urduQuotes";

/**
 * Length bands per the spec: short < 100, medium 100–300, long > 300.
 * The band must be derivable from the text, never trusted from the source list.
 */
function expectedBand(text: string): "short" | "medium" | "long" {
  if (text.length < 100) return "short";
  if (text.length <= 300) return "medium";
  return "long";
}

describe("Urdu quote bank", () => {
  it("has at least 10 quotes in each length band", () => {
    for (const band of ["short", "medium", "long"] as const) {
      expect(URDU_QUOTES_BY_LENGTH[band].length).toBeGreaterThanOrEqual(10);
    }
  });

  it("files every quote under the band its length implies", () => {
    for (const [band, quotes] of Object.entries(URDU_QUOTES_BY_LENGTH)) {
      for (const q of quotes) {
        expect({ band, actual: expectedBand(q.text) }).toEqual({
          band,
          actual: band,
        });
      }
    }
  });

  it("places short quotes under 100 characters", () => {
    for (const q of URDU_QUOTES_BY_LENGTH.short) {
      expect(q.text.length).toBeLessThan(100);
    }
  });

  it("places medium quotes between 100 and 300 characters", () => {
    for (const q of URDU_QUOTES_BY_LENGTH.medium) {
      expect(q.text.length).toBeGreaterThanOrEqual(100);
      expect(q.text.length).toBeLessThanOrEqual(300);
    }
  });

  it("places long quotes over 300 characters", () => {
    for (const q of URDU_QUOTES_BY_LENGTH.long) {
      expect(q.text.length).toBeGreaterThan(300);
    }
  });

  it("gives every quote an author", () => {
    for (const q of URDU_QUOTES) {
      expect(q.author.trim().length).toBeGreaterThan(0);
    }
  });

  it("has no duplicate texts", () => {
    expect(new Set(URDU_QUOTES.map((q) => q.text)).size).toBe(URDU_QUOTES.length);
  });

  it("contains only Urdu text", () => {
    for (const q of URDU_QUOTES) {
      expect({ text: q.text.slice(0, 20), ok: isUrduText(q.text) }).toEqual({
        text: q.text.slice(0, 20),
        ok: true,
      });
    }
  });

  it("contains no newlines, which are untypeable with Space as separator", () => {
    for (const q of URDU_QUOTES) expect(q.text).not.toContain("\n");
  });

  it("carries no optional diacritics", () => {
    for (const q of URDU_QUOTES) {
      expect(normalizeUrdu(q.text)).toBe(q.text);
    }
  });

  it("has quotes long enough to be worth typing", () => {
    for (const q of URDU_QUOTES) {
      expect(urduLength(q.text)).toBeGreaterThan(10);
    }
  });

  it("uses the combined bank when asking for 'all'", () => {
    expect(URDU_QUOTES.length).toBe(
      URDU_QUOTES_BY_LENGTH.short.length +
        URDU_QUOTES_BY_LENGTH.medium.length +
        URDU_QUOTES_BY_LENGTH.long.length,
    );
  });
});

describe("pickUrduQuote", () => {
  it("returns a quote from the requested band", () => {
    for (const band of ["short", "medium", "long"] as const) {
      expect(expectedBand(pickUrduQuote(band).text)).toBe(band);
    }
  });

  it("returns a quote from any band for 'all'", () => {
    expect(["short", "medium", "long"]).toContain(
      expectedBand(pickUrduQuote("all").text),
    );
  });

  it("defaults to 'all'", () => {
    expect(pickUrduQuote()).toBeTruthy();
  });

  it("actually varies across draws", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(pickUrduQuote("short").text);
    expect(seen.size).toBeGreaterThan(1);
  });

  it("never returns undefined across many draws", () => {
    for (let i = 0; i < 300; i++) {
      expect(pickUrduQuote("long")).toBeDefined();
      expect(pickUrduQuote("medium")).toBeDefined();
    }
  });
});
