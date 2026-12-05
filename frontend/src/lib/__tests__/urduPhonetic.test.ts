import { describe, expect, it } from "vitest";
import {
  URDU_PHONETIC_MAPPING,
  UrduPhoneticTransliterator,
  keyForToken,
  phoneticNextKey,
  phoneticNextToken,
  sequenceForExpected,
  shortestSequenceFor,
  tokenForEvent,
} from "../urduPhonetic";

describe("Urdu phonetic mapping", () => {
  it("maps the home row and its shift layer", () => {
    expect(URDU_PHONETIC_MAPPING.a).toBe("ا");
    expect(URDU_PHONETIC_MAPPING.s).toBe("س");
    expect(URDU_PHONETIC_MAPPING.S).toBe("ص");
    expect(URDU_PHONETIC_MAPPING.h).toBe("ہ");
    expect(URDU_PHONETIC_MAPPING.H).toBe("ح");
  });

  it("maps multi-character combinations", () => {
    expect(URDU_PHONETIC_MAPPING.sh).toBe("ش");
    expect(URDU_PHONETIC_MAPPING.ch).toBe("چ");
    expect(URDU_PHONETIC_MAPPING.kh).toBe("خ");
    expect(URDU_PHONETIC_MAPPING.gh).toBe("غ");
    expect(URDU_PHONETIC_MAPPING.ph).toBe("پھ");
    expect(URDU_PHONETIC_MAPPING.aa).toBe("آ");
  });

  it("maps punctuation and Urdu digits", () => {
    expect(URDU_PHONETIC_MAPPING[","]).toBe("،");
    expect(URDU_PHONETIC_MAPPING["."]).toBe("۔");
    expect(URDU_PHONETIC_MAPPING["?"]).toBe("؟");
    expect(URDU_PHONETIC_MAPPING["1"]).toBe("۱");
  });
});

describe("UrduPhoneticTransliterator", () => {
  it("emits a single character immediately when the text expects it", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("a", "ا")).toBe("ا");
    expect(t.hasPending).toBe(false);
  });

  it("waits for the second key of a combination", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("s", "ش")).toBe("");
    expect(t.pending).toBe("s");
    expect(t.push("h", "ش")).toBe("ش");
    expect(t.hasPending).toBe(false);
  });

  it("does not swallow a real h when the text wants س + ہ", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("s", "سہ")).toBe("س");
    expect(t.push("h", "ہ")).toBe("ہ");
  });

  it("resolves overlapping combinations against the expected text", () => {
    const t = new UrduPhoneticTransliterator();
    // ش wants "sh"; چ wants "ch". The same first key must be resolved by
    // context, not by a timer.
    expect(t.push("c", "چ")).toBe("");
    expect(t.push("h", "چ")).toBe("چ");
  });

  it("emits the aspirated letter, not its folded comparison form", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("p", "پھول")).toBe("");
    expect(t.push("h", "پھول")).toBe("پھ");
    expect(Array.from("پھ")).toEqual(["پ", "ھ"]);
  });

  it("matches the heh variant the expected text actually uses", () => {
    const t = new UrduPhoneticTransliterator();
    // Offline text is folded to ہ; the server keeps ھ. The emitted character
    // must follow the text so the strict typing engine agrees.
    expect(t.push("p", "پہول")).toBe("");
    expect(t.push("h", "پہول")).toBe("پہ");
  });

  it("flushes a pending key on space and punctuation", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("s", "ش")).toBe("");
    expect(t.push(" ", "")).toBe("س ");
    expect(t.hasPending).toBe(false);
  });

  it("backspace removes the pending key before the caret moves", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("s", "ش")).toBe("");
    expect(t.backspace()).toBe(true);
    expect(t.pending).toBe("");
    expect(t.backspace()).toBe(false);
  });

  it("accepts a character from a real Urdu keyboard without losing pending input", () => {
    const t = new UrduPhoneticTransliterator();
    expect(t.push("s", "ش")).toBe("");
    expect(t.push("ک", "")).toBe("سک");
  });

  it("resets between tests", () => {
    const t = new UrduPhoneticTransliterator();
    t.push("s", "ش");
    t.reset();
    expect(t.hasPending).toBe(false);
  });
});

describe("phonetic key helpers", () => {
  it("finds the sequence and first physical key for a character", () => {
    expect(sequenceForExpected("ش")).toBe("sh");
    expect(sequenceForExpected("س")).toBe("s");
    expect(shortestSequenceFor("ش")).toBe("x");
    expect(shortestSequenceFor("ی")).toBe("y");
    expect(shortestSequenceFor("پھ")).toBe("ph");
    expect(phoneticNextKey("ش")).toEqual({ code: "KeyX", needsShift: false });
    expect(phoneticNextKey("ص")).toEqual({ code: "KeyS", needsShift: true });
  });

  it("advances the hint through a buffered combination", () => {
    expect(phoneticNextToken("پھول", undefined, "p")).toBe("h");
    expect(phoneticNextKey("پھول", undefined, "p")).toEqual({
      code: "KeyH",
      needsShift: false,
    });
    expect(phoneticNextToken("شام", undefined, "s")).toBe("h");
    expect(phoneticNextToken("آم", undefined, "a")).toBe("a");
  });

  it("maps physical key events independently of the OS keyboard", () => {
    expect(tokenForEvent({ code: "KeyS", key: "س", shiftKey: false })).toBe("s");
    expect(tokenForEvent({ code: "KeyS", key: "س", shiftKey: true })).toBe("S");
    expect(tokenForEvent({ code: "Space", key: " ", shiftKey: false })).toBe(" ");
    expect(tokenForEvent({ code: "Comma", key: "،", shiftKey: false })).toBe(",");
  });

  it("round-trips tokens through their physical key", () => {
    expect(keyForToken("s")).toEqual({ code: "KeyS", needsShift: false });
    expect(keyForToken("S")).toEqual({ code: "KeyS", needsShift: true });
    expect(keyForToken(",")).toEqual({ code: "Comma", needsShift: false });
  });
});
