import { describe, expect, it } from "vitest";
import {
  QUOTES,
  QUOTES_BY_LENGTH,
  pickQuote,
  type Quote,
} from "../quotes";

/**
 * The quote selector offers short / medium / long bands. If a band were empty
 * the toolbar would render options that always pick from the wrong pool, so the
 * counts and the length classification are both pinned here.
 */

/** Length bands, per the spec. */
function expectedBand(q: Quote): "short" | "medium" | "long" {
  if (q.text.length < 100) return "short";
  if (q.text.length <= 300) return "medium";
  return "long";
}

describe("quote bank", () => {
  it("has at least 10 quotes in each length band", () => {
    for (const band of ["short", "medium", "long"] as const) {
      expect({ band, count: QUOTES_BY_LENGTH[band].length }).toEqual({
        band,
        count: expect.any(Number),
      });
      expect(QUOTES_BY_LENGTH[band].length).toBeGreaterThanOrEqual(10);
    }
  });

  it("classifies every quote into the band it is filed under", () => {
    for (const [band, quotes] of Object.entries(QUOTES_BY_LENGTH)) {
      for (const q of quotes) {
        expect({ band, actual: expectedBand(q), length: q.length }).toEqual({
          band,
          actual: band,
          length: q.length,
        });
        // The stored label must agree with the text, not just the grouping.
        expect(q.length).toBe(band);
      }
    }
  });

  it("places short quotes under 100 characters", () => {
    for (const q of QUOTES_BY_LENGTH.short) {
      expect(q.text.length).toBeLessThan(100);
    }
  });

  it("places medium quotes between 100 and 300 characters", () => {
    for (const q of QUOTES_BY_LENGTH.medium) {
      expect(q.text.length).toBeGreaterThanOrEqual(100);
      expect(q.text.length).toBeLessThanOrEqual(300);
    }
  });

  it("places long quotes over 300 characters", () => {
    for (const q of QUOTES_BY_LENGTH.long) {
      expect(q.text.length).toBeGreaterThan(300);
    }
  });

  it("gives every quote an author", () => {
    for (const q of QUOTES) {
      expect(q.author).toBeTruthy();
      expect(q.author.trim().length).toBeGreaterThan(0);
    }
  });

  it("has no duplicate texts within the whole bank", () => {
    const texts = QUOTES.map((q) => q.text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("contains the full bank when asking for 'all'", () => {
    expect(QUOTES.length).toBe(
      QUOTES_BY_LENGTH.short.length +
        QUOTES_BY_LENGTH.medium.length +
        QUOTES_BY_LENGTH.long.length,
    );
  });
});

describe("pickQuote", () => {
  it("returns a quote from the requested band", () => {
    for (const band of ["short", "medium", "long"] as const) {
      const quote = pickQuote(band);
      expect({ band, actual: quote.length }).toEqual({ band, actual: band });
    }
  });

  it("returns a quote from any band for 'all'", () => {
    const quote = pickQuote("all");
    expect(["short", "medium", "long"]).toContain(quote.length);
  });

  it("defaults to 'all'", () => {
    expect(pickQuote()).toBeTruthy();
  });

  it("never returns undefined across many draws", () => {
    for (let i = 0; i < 200; i++) {
      expect(pickQuote("long")).toBeDefined();
      expect(pickQuote("short")).toBeDefined();
    }
  });

  it("actually varies across draws", () => {
    // Guards against a pool of one or an off-by-one in the random index.
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(pickQuote("short").text);
    expect(seen.size).toBeGreaterThan(1);
  });

  it("always returns text safe to type", () => {
    for (const q of QUOTES) {
      expect(q.text.length).toBeGreaterThan(0);
      // Newlines would be untypeable, since Space is the only separator.
      expect(q.text).not.toContain("\n");
    }
  });
});
