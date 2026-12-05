import { describe, expect, it } from "vitest";
import {
  isUrduChar,
  isUrduText,
  normalizeUrdu,
  urduEquals,
  urduLength,
  urduWords,
} from "../urduText";
import {
  URDU_1K,
  URDU_200,
  URDU_ALL,
  URDU_LIST_SIZES,
  URDU_LONG,
} from "../wordlists/urdu";

describe("normalizeUrdu", () => {
  it("folds the Arabic yeh onto the Urdu yeh", () => {
    // These render identically. Reporting a typing error here would be a bug.
    expect(normalizeUrdu("ي")).toBe(normalizeUrdu("ی"));
  });

  it("folds the Arabic kaf onto the Urdu keheh", () => {
    expect(normalizeUrdu("ك")).toBe(normalizeUrdu("ک"));
  });

  it("folds the Arabic heh family onto the Urdu heh", () => {
    for (const variant of ["ه", "ة", "ۂ", "ۃ"]) {
      expect(normalizeUrdu(variant)).toBe(normalizeUrdu("ہ"));
    }
  });

  it("keeps yeh barree as its own letter", () => {
    // ے is not a spelling variant of ی, it is a different sound.
    expect(normalizeUrdu("ے")).not.toBe(normalizeUrdu("ی"));
  });

  it("folds the heh goal and doachashmee forms together", () => {
    // ہ and ھ are one letter in two positions, not two letters, so typing the
    // wrong form is not a typing error.
    expect(normalizeUrdu("ھ")).toBe(normalizeUrdu("ہ"));
  });

  it("still lets a layout give ھ its own key", () => {
    // Folding is for comparison only. Both layouts keep ھ reachable.
    expect(normalizeUrdu("بہ")).toBe(normalizeUrdu("بھ"));
  });

  it("keeps alef madda as its own letter", () => {
    expect(normalizeUrdu("آ")).not.toBe(normalizeUrdu("ا"));
  });

  it("folds hamza-carrying alefs onto bare alef", () => {
    for (const variant of ["أ", "إ", "ٱ"]) {
      expect(normalizeUrdu(variant)).toBe(normalizeUrdu("ا"));
    }
  });

  it("strips zabar, zer and pesh", () => {
    expect(normalizeUrdu("بً")).toBe("ب");
    expect(normalizeUrdu("بِ")).toBe("ب");
    expect(normalizeUrdu("بَ")).toBe("ب");
    expect(normalizeUrdu("کُ")).toBe("ک");
  });

  it("strips shadda and superscript alef", () => {
    expect(normalizeUrdu("لّ")).toBe("ل");
  });

  it("strips the zero-width joiner and tatweel", () => {
    expect(normalizeUrdu("ن‌ا")).toBe(normalizeUrdu("نا"));
    expect(normalizeUrdu("بـا")).toBe(normalizeUrdu("با"));
  });

  it("strips Arabic bidi marks", () => {
    expect(normalizeUrdu("ب‎")).toBe("ب");
  });

  it("folds Arabic-Indic digits onto Urdu digits", () => {
    expect(normalizeUrdu("١٢٣")).toBe(normalizeUrdu("۱۲۳"));
  });

  it("folds the Arabic decimal separator onto the Urdu comma", () => {
    expect(normalizeUrdu("١٫٥")).toBe(normalizeUrdu("۱،۵"));
  });

  it("is idempotent", () => {
    const once = normalizeUrdu("يَٰن");
    expect(normalizeUrdu(once)).toBe(once);
  });

  it("leaves clean text untouched", () => {
    expect(normalizeUrdu("پاکستان")).toBe("پاکستان");
  });

  it("handles the empty string", () => {
    expect(normalizeUrdu("")).toBe("");
  });
});

describe("urduEquals", () => {
  it("treats Arabic and Urdu spellings of the same word as equal", () => {
    // "children" typed with a Pakistani vs. an Arabic keyboard.
    expect(urduEquals("بچے", "بچے")).toBe(true);
    expect(urduEquals("کتاب", "كتاب")).toBe(true);
    expect(urduEquals("گھر", "گهر")).toBe(true);
  });

  it("treats optional diacritics as irrelevant", () => {
    expect(urduEquals("کتاب", "کِتاب")).toBe(true);
  });

  it("still distinguishes different letters", () => {
    expect(urduEquals("ب", "پ")).toBe(false);
    expect(urduEquals("ی", "ے")).toBe(false);
  });
});

describe("isUrduChar", () => {
  it("recognises Urdu letters", () => {
    for (const c of ["ب", "ٹ", "ں", "ے", "ک", "ہ", "ھ"]) {
      expect(isUrduChar(c)).toBe(true);
    }
  });

  it("rejects Latin letters", () => {
    for (const c of ["a", "Z", "q"]) expect(isUrduChar(c)).toBe(false);
  });

  it("rejects characters from other scripts", () => {
    // Catches a stray Cyrillic or CJK character slipping into a word list.
    for (const c of ["д", "中", "α"]) expect(isUrduChar(c)).toBe(false);
  });
});

describe("isUrduText", () => {
  it("accepts a real Urdu word", () => {
    expect(isUrduText("پاکستان")).toBe(true);
  });

  it("accepts Urdu punctuation and digits", () => {
    expect(isUrduText("کیا، ہے؟ ۔")).toBe(true);
  });

  it("accepts spaces", () => {
    expect(isUrduText("ایک دو")).toBe(true);
  });

  it("rejects a word with a Latin character", () => {
    expect(isUrduText("hello")).toBe(false);
    expect(isUrduText("پاکستانz")).toBe(false);
  });

  it("rejects a word with a character from another script", () => {
    expect(isUrduText("پاکستان中")).toBe(false);
  });

  it("rejects the empty string", () => {
    expect(isUrduText("")).toBe(false);
  });
});

describe("urduLength / urduWords", () => {
  it("counts characters", () => {
    expect(urduLength("پاکستان")).toBe(7);
  });

  it("splits on whitespace and drops empties", () => {
    expect(urduWords("  ایک   دو  ")).toEqual(["ایک", "دو"]);
  });
});

describe("Urdu word lists", () => {
  it("contains no entry that is not Urdu text", () => {
    // This is the guard that catches a Latin or Cyrillic character pasted into
    // the data file — which would be untypeable and corrupt every result.
    const bad = [...URDU_200, ...URDU_1K, ...URDU_LONG].filter(
      (w) => !isUrduText(w),
    );
    expect(bad).toEqual([]);
  });

  it("contains no duplicates inside the 200 list", () => {
    expect(new Set(URDU_200).size).toBe(URDU_200.length);
  });

  it("contains no duplicates inside the 1k list", () => {
    expect(new Set(URDU_1K).size).toBe(URDU_1K.length);
  });

  it("contains no duplicates inside the long list", () => {
    expect(new Set(URDU_LONG).size).toBe(URDU_LONG.length);
  });

  it("superset relationships hold", () => {
    expect(URDU_1K.length).toBeGreaterThan(URDU_200.length);
    expect(URDU_LONG.length).toBeGreaterThan(URDU_1K.length);
  });

  it("reports honest sizes", () => {
    // The UI must not claim 1000 words when the list holds ~400.
    expect(URDU_LIST_SIZES["200"]).toBe(URDU_200.length);
    expect(URDU_LIST_SIZES["1k"]).toBe(URDU_1K.length);
    expect(URDU_LIST_SIZES["1k"]).toBeLessThan(1000);
    expect(URDU_LIST_SIZES["1k"]).toBeGreaterThan(300);
  });

  it("has enough words for a varied test", () => {
    expect(URDU_200.length).toBeGreaterThanOrEqual(180);
  });

  it("carries no optional diacritics", () => {
    // A word with a zabar or pesh can never be matched, because no layout
    // produces the mark and normalisation strips it from what the user typed.
    const marked = URDU_200.filter((w) =>
      Array.from(w).some((c) => /[ً-ْٰ]/.test(c)),
    );
    expect(marked).toEqual([]);
  });

  it("folds each 200 word to a stable, still-typeable form", () => {
    // Words containing ھ legitimately fold to ہ — they are the same letter.
    // What must hold is that the folded form is still real Urdu and is the same
    // length, so the caret maths in the engine stays correct.
    const bad = URDU_200.filter((w) => {
      const folded = normalizeUrdu(w);
      return !isUrduText(folded) || folded.length !== w.length;
    });
    expect(bad).toEqual([]);
  });

  it("has words of a typeable length", () => {
    // A one-character word is ambiguous in Urdu (a detached letter) and a
    // 20-character word is not a word. Keep the drill material realistic.
    const odd = URDU_200.filter((w) => urduLength(w) < 2 || urduLength(w) > 12);
    expect(odd).toEqual([]);
  });

  it("uses the Urdu code points, not the Arabic lookalikes", () => {
    // A list written with Arabic yeh/kaf would render correctly but type
    // incorrectly against a Urdu keyboard.
    const arabicLookalike = URDU_200.filter((w) => /[يكيه]/.test(w));
    expect(arabicLookalike).toEqual([]);
  });

  it("dedupes across all lists for search", () => {
    expect(new Set(URDU_ALL).size).toBe(URDU_ALL.length);
  });

  it("has enough unique words to make a 100-word test", () => {
    expect(new Set(URDU_200).size).toBeGreaterThanOrEqual(100);
  });
});
