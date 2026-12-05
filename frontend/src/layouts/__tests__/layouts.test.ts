import { beforeEach, describe, expect, it } from "vitest";
import {
  KeyboardLayout,
  LAYOUTS,
  getLayout,
  isArabicScript,
  normalizeLoose,
  resetLayoutCache,
} from "../index";
import { fingerForCode, shiftForHand } from "../fingers";
import type { LayoutDefinition, LayoutKey } from "../types";

const ascii = { urduDigits: false };
const urdu = { urduDigits: true };

beforeEach(() => resetLayoutCache());

function chars(layout: KeyboardLayout): string[] {
  return layout.characters;
}

/**
 * These tests are structural: they check that a layout is *well formed*, not
 * that it is correct. Correctness of a specific mapping is a human check
 * against a real keyboard, which is why the standard layout marks every key
 * `unverified`.
 */

describe("layout registry", () => {
  it("registers at least the two Urdu layouts", () => {
    expect(LAYOUTS.map((l) => l.id)).toEqual(
      expect.arrayContaining(["urdu-standard", "urdu-phonetic"]),
    );
  });

  it("gives every layout a unique id and a label", () => {
    const ids = LAYOUTS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of LAYOUTS) expect(l.label.length).toBeGreaterThan(0);
  });

  it("is RTL and Arabic-script for every Urdu layout", () => {
    for (const l of LAYOUTS) {
      expect({ id: l.id, dir: l.direction, script: l.script }).toEqual({
        id: l.id,
        dir: "rtl",
        script: "arabic",
      });
    }
  });

  it("returns the requested layout and falls back for an unknown id", () => {
    expect(getLayout("urdu-standard", ascii).id).toBe("urdu-standard");
    // Must not throw.
    expect(getLayout("does-not-exist", ascii).id).toBeTruthy();
  });

  it("caches instances, so switching back is free", () => {
    const a = getLayout("urdu-phonetic", ascii);
    const b = getLayout("urdu-phonetic", ascii);
    expect(a).toBe(b);
  });

  it("builds a separate instance per digit mode", () => {
    const a = getLayout("urdu-phonetic", ascii);
    const b = getLayout("urdu-phonetic", urdu);
    expect(a).not.toBe(b);
  });
});

describe("layout well-formedness", () => {
  const cases: [string, LayoutDefinition][] = LAYOUTS.map((l) => [l.id, l]);

  for (const [id, definition] of cases) {
    describe(id, () => {
      const layout = new KeyboardLayout(definition, ascii);

      it("has no duplicate codes within the layout", () => {
        const all = definition.rows.flat().map((k) => k.code);
        expect(new Set(all).size).toBe(all.length);
      });

      it("does not duplicate output outside declared aliases", () => {
        const seen = new Map<string, string>();
        const dupes: string[] = [];

        for (const key of definition.rows.flat()) {
          if (key.modifier) continue;
          for (const char of [key.normal, key.shift]) {
            if (!char) continue;
            const first = seen.get(char);
            const intentionalAlias =
              definition.aliases?.includes(key.code) ||
              (first !== undefined && definition.aliases?.includes(first));
            if (first) {
              if (!intentionalAlias) {
                dupes.push(`${char} on ${first} and ${key.code}`);
              }
            } else {
              seen.set(char, key.code);
            }
          }
        }

        expect(dupes).toEqual([]);
      });

      it("never puts a bare combining mark on its own key", () => {
        // Urdu letters join; an orphan mark renders floating above the line and
        // can never be typed meaningfully.
        const orphans = definition.rows
          .flat()
          .flatMap((k) => [k.normal, k.shift])
          .filter((c): c is string => Boolean(c))
          .filter((c) => /^[ً-ْٰ]$/.test(c));

        expect(orphans).toEqual([]);
      });

      it("gives every key a finger and a hand", () => {
        for (const key of definition.rows.flat()) {
          expect({ code: key.code, finger: Boolean(key.finger) }).toEqual({
            code: key.code,
            finger: true,
          });
          expect(["left", "right"]).toContain(key.hand);
        }
      });

      it("has a space bar", () => {
        expect(layout.key("Space")).toBeTruthy();
      });

      it("can type every Urdu letter of the alphabet", () => {
        // 28 bare consonants + the hamza family. If a layout cannot produce one
        // of these, the user can never type a word containing it.
        const required = Array.from(
          "ابتپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنںوہھیےءئؤ",
        );
        const available = new Set(chars(layout));

        const missing = required.filter((c) => !available.has(c));
        // Reported rather than asserted, so the failure message is actionable.
        expect(missing).toEqual([]);
      });

      it("resolves every key it defines back to itself", () => {
        for (const key of definition.rows.flat()) {
          if (definition.aliases?.includes(key.code)) {
            for (const [char, shifted] of [
              [key.normal, false],
              [key.shift, true],
            ] as const) {
              if (!char) continue;
              expect(
                layout.resolve({
                  code: key.code,
                  key: char,
                  shiftKey: shifted,
                }).char,
              ).toBe(char);
            }
            continue;
          }

          for (const [char, shifted] of [
            [key.normal, false],
            [key.shift, true],
          ] as const) {
            if (!char || key.modifier) continue;
            const found = layout.findKeyForChar(char);
            expect({ char, found: found?.key.code }).toEqual({
              char,
              found: key.code,
            });
            expect(found?.needsShift).toBe(shifted);
          }
        }
      });
    });
  }
});

describe("resolve: driven by event.code", () => {
  const layout = getLayout("urdu-phonetic", ascii);

  it("ignores the OS keyboard language entirely", () => {
    // Same physical key, same result — whether the OS reports an English or an
    // Arabic character for it.
    const english = layout.resolve({ code: "KeyB", key: "b", shiftKey: false });
    const arabic = layout.resolve({ code: "KeyB", key: "ب", shiftKey: false });

    expect(english.char).toBe("ب");
    expect(arabic.char).toBe("ب");
  });

  it("produces the base letter without Shift", () => {
    expect(layout.resolve({ code: "KeyB", key: "b", shiftKey: false }).char).toBe("ب");
    expect(layout.resolve({ code: "KeyT", key: "t", shiftKey: false }).char).toBe("ت");
  });

  it("produces the shifted letter with Shift", () => {
    const shifted = layout.resolve({ code: "KeyT", key: "T", shiftKey: true });
    expect(shifted.char).toBe("ٹ");
    expect(shifted.needsShift).toBe(true);
  });

  it.each([
    ["KeyA", false, "ا"],
    ["KeyB", false, "ب"],
    ["KeyP", false, "پ"],
    ["KeyT", false, "ت"],
    ["KeyJ", false, "ج"],
    ["KeyD", false, "د"],
    ["KeyR", false, "ر"],
    ["KeyZ", false, "ز"],
    ["KeyM", false, "م"],
    ["KeyN", false, "ن"],
    ["KeyL", false, "ل"],
    ["KeyG", false, "گ"],
    ["KeyF", false, "ف"],
    ["KeyQ", false, "ق"],
    ["KeyH", false, "ہ"],
    ["KeyK", false, "ک"],
    ["KeyS", false, "س"],
    ["KeyY", false, "ی"],
    ["KeyV", false, "و"],
    ["KeyW", false, "و"],
    ["KeyT", true, "ٹ"],
    ["KeyD", true, "ڈ"],
    ["KeyR", true, "ڑ"],
    ["KeyS", true, "ص"],
    ["KeyZ", true, "ض"],
    ["KeyH", true, "ح"],
    ["KeyK", true, "خ"],
    ["KeyG", true, "غ"],
    ["KeyX", true, "ژ"],
    ["KeyC", false, "چ"],
    ["KeyE", true, "ے"],
  ] as const)("maps %s with shift=%s to %s", (code, shiftKey, expected) => {
    expect(layout.resolve({ code, key: "", shiftKey }).char).toBe(expected);
  });

  it("uses the phonetic mapping when a mobile keyboard omits event.code", () => {
    expect(
      layout.resolve({
        code: "Unidentified",
        key: "a",
        shiftKey: false,
      }).char,
    ).toBe("ا");
    expect(
      layout.resolve({
        code: "Unidentified",
        key: "T",
        shiftKey: true,
      }).char,
    ).toBe("ٹ");
  });

  it("reports the finger and hand for the key", () => {
    const res = layout.resolve({ code: "KeyF", key: "f", shiftKey: false });
    expect({ finger: res.finger, hand: res.hand }).toEqual({
      finger: "Left Index",
      hand: "left",
    });
  });

  it("inserts a space", () => {
    expect(layout.resolve({ code: "Space", key: " ", shiftKey: false }).char).toBe(" ");
  });

  it("maps Urdu punctuation keys", () => {
    expect(layout.resolve({ code: "Comma", key: ",", shiftKey: false }).char).toBe("،");
    expect(layout.resolve({ code: "Period", key: ".", shiftKey: false }).char).toBe("۔");
    expect(layout.resolve({ code: "Slash", key: "/", shiftKey: false }).char).toBe("؟");
  });

  it("accepts a real Urdu character from an Urdu OS keyboard", () => {
    // Someone typing on a physical Urdu keyboard produces Arabic characters
    // that no single key on our layout emits (e.g. a combined sequence).
    const res = layout.resolve({ code: "Unidentified", key: "غ", shiftKey: false });
    expect(res.char).toBe("غ");
    expect(res.source).toBe("os");
  });

  it("explains an OS-supplied character it cannot place", () => {
    const res = layout.resolve({ code: "Unidentified", key: "غ", shiftKey: false });
    expect(res.hint).toContain("OS keyboard");
  });

  it("reports unknown for a dead key with no character", () => {
    const res = layout.resolve({ code: "F13", key: "Unidentified", shiftKey: false });
    expect(res.source).toBe("unknown");
    expect(res.char).toBe("");
  });

  it("maps a Latin key through the phonetic layout when event.code is missing", () => {
    const res = layout.resolve({ code: "Unidentified", key: "z", shiftKey: false });
    expect({ char: res.char, source: res.source }).toEqual({
      char: "ز",
      source: "layout",
    });
  });
});

describe("resolve: the standard layout leaves keys unmapped on purpose", () => {
  const layout = getLayout("urdu-standard", ascii);

  it("has no entry for the three undetermined keys", () => {
    for (const code of ["Backquote", "Semicolon", "Backslash"]) {
      expect({ code, key: layout.key(code) ?? null }).toEqual({ code, key: null });
    }
  });

  it("lists those keys as TODOs so they are not forgotten", () => {
    expect(layout.todoKeys.length).toBeGreaterThanOrEqual(3);
  });

  it("still types every mapped character", () => {
    const res = layout.resolve({ code: "KeyA", key: "a", shiftKey: false });
    expect(res.source).toBe("layout");
    expect(res.char.length).toBe(1);
  });

  it("marks unverified mappings so the guide can flag them", () => {
    const definition = LAYOUTS.find((l) => l.id === "urdu-standard");
    const keys = definition?.rows.flat() ?? [];
    const letters = keys.filter(
      (k) => !k.modifier && k.normal && k.code.startsWith("Key"),
    );
    expect(letters.every((k) => k.status === "unverified")).toBe(true);
  });
});

describe("Urdu digits toggle", () => {
  it("switches an ASCII-digits layout to Urdu digits", () => {
    const off = getLayout("urdu-standard", ascii);
    const on = getLayout("urdu-standard", urdu);

    expect(off.resolve({ code: "Digit1", key: "1", shiftKey: false }).char).toBe("1");
    expect(on.resolve({ code: "Digit1", key: "1", shiftKey: false }).char).toBe("۱");
  });

  it("keeps the shifted symbols on the number row", () => {
    const on = getLayout("urdu-standard", urdu);
    expect(on.resolve({ code: "Digit1", key: "!", shiftKey: true }).char).toBe("!");
  });

  it("shows the Urdu digit on the drawn key", () => {
    const on = getLayout("urdu-standard", urdu);
    const one = on.displayRows[0].find((k) => k.code === "Digit1");
    expect(one?.normal).toBe("۱");
  });

  it("leaves the number row alone when off", () => {
    const off = getLayout("urdu-standard", ascii);
    expect(off.displayRows[0].find((k) => k.code === "Digit1")?.normal).toBe("1");
  });

  it("finds a key from either digit spelling", () => {
    const layout = getLayout("urdu-standard", ascii);
    expect(layout.findKeyForChar("7")?.key.code).toBe("Digit7");
    expect(layout.findKeyForChar("۷")?.key.code).toBe("Digit7");
  });

  it("does not double-register digits on a layout that already uses Urdu", () => {
    // The phonetic layout bakes Urdu digits into its data, so the ASCII alias
    // must not register a second entry for the same key.
    const layout = getLayout("urdu-phonetic", ascii);
    const digitKeys = layout.characters.filter((c) => /[0-9۰-۹]/.test(c));
    expect(new Set(digitKeys).size).toBe(digitKeys.length);
  });

  it("does not change a letter when the digit toggle is on", () => {
    const off = getLayout("urdu-standard", ascii);
    const on = getLayout("urdu-standard", urdu);
    expect(off.resolve({ code: "KeyA", key: "a", shiftKey: false }).char).toBe(
      on.resolve({ code: "KeyA", key: "a", shiftKey: false }).char,
    );
  });
});

describe("finger assignment", () => {
  it("gives the two index columns to the index fingers", () => {
    for (const code of ["KeyF", "KeyG", "KeyH", "KeyJ"]) {
      expect(fingerForCode(code).finger).toContain("Index");
    }
  });

  it("gives the pinky columns to the pinkies", () => {
    for (const code of ["KeyA", "KeyQ", "KeyZ", "Semicolon", "Slash"]) {
      expect(fingerForCode(code).finger).toContain("Pinky");
    }
  });

  it("gives Space to a thumb", () => {
    expect(fingerForCode("Space").finger).toBe("Thumb");
  });

  it("matches Shift to the hand of the key being shifted", () => {
    expect(shiftForHand("left")).toBe("ShiftLeft");
    expect(shiftForHand("right")).toBe("ShiftRight");
  });

  it("falls back to a thumb for an unknown code instead of throwing", () => {
    expect(() => fingerForCode("NotAKey")).not.toThrow();
  });
});

describe("findKeyForChar", () => {
  const layout = getLayout("urdu-phonetic", ascii);

  it("finds the key and whether Shift is needed", () => {
    // ب is on `b` in a phonetic layout.
    expect(layout.findKeyForChar("ب")).toMatchObject({
      key: { code: "KeyB" },
      needsShift: false,
    });
    // ٹ is the shifted form of `t`.
    expect(layout.findKeyForChar("ٹ")).toMatchObject({
      key: { code: "KeyT" },
      needsShift: true,
    });
  });

  it("returns null for a character the layout cannot type", () => {
    expect(layout.findKeyForChar("漢")).toBeNull();
  });

  it("finds the space bar", () => {
    expect(layout.findKeyForChar(" ")?.key.code).toBe("Space");
  });
});

describe("hintFor", () => {
  const layout = getLayout("urdu-phonetic", ascii);

  it("says nothing for a character that is on a key", () => {
    expect(layout.hintFor("ب")).toBeNull();
  });

  it("names the layout for an untypeable character", () => {
    expect(layout.hintFor("漢")).toContain("Urdu Phonetic");
  });

  it("suggests an equivalent when only the diacritics differ", () => {
    // گ with a pesh is the same letter to a reader; the list may not carry the
    // mark but the user typed one.
    const hint = layout.hintFor("گَ");
    expect(hint).toContain("گ");
  });
});

describe("normalizeLoose", () => {
  it("strips Urdu diacritics", () => {
    expect(normalizeLoose("گَ")).toBe("گ");
    expect(normalizeLoose("بً")).toBe("ب");
  });

  it("leaves bare letters alone", () => {
    expect(normalizeLoose("ب")).toBe("ب");
  });

  it("is idempotent", () => {
    const once = normalizeLoose("کِ");
    expect(normalizeLoose(once)).toBe(once);
  });
});

describe("script detection", () => {
  it("recognises Urdu characters as Arabic script", () => {
    for (const c of ["ب", "ٹ", "ں", "ے", "ک", "ہ"]) {
      expect(isArabicScript(c)).toBe(true);
    }
  });

  it("does not treat Latin letters as Arabic", () => {
    for (const c of ["b", "T", "Z"]) expect(isArabicScript(c)).toBe(false);
  });
});

describe("LayoutKey invariants", () => {
  it("gives every non-modifier key at least one layer", () => {
    for (const definition of LAYOUTS) {
      const keys: LayoutKey[] = definition.rows.flat();
      for (const key of keys) {
        if (key.modifier) continue;
        expect({ code: key.code, ok: Boolean(key.normal || key.shift) }).toEqual({
          code: key.code,
          ok: true,
        });
      }
    }
  });

  it("keeps Shift off the space bar", () => {
    for (const definition of LAYOUTS) {
      const space = definition.rows.flat().find((k) => k.code === "Space");
      expect(space?.shift).toBeNull();
    }
  });
});
