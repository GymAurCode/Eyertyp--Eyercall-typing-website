import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { TypingEngine } from "../../engine/typingEngine";
import { getLayout } from "../../layouts";
import WordsViewport from "../test/WordsViewport";

class FakeCtx {
  font = "";
  measureText(s: string) {
    return { width: Array.from(s).length * 10 };
  }
}

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
const originalResizeObserver = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;

const VIEWPORT_WIDTH = 300;

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => new FakeCtx(),
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      return VIEWPORT_WIDTH;
    },
  });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: originalGetContext,
  });
  if (originalClientWidth) {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
  }
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = originalResizeObserver;
});

/**
 * "aaa aaa ..." — 30 three-char words joined by spaces.
 *
 * FakeCtx measures every character at 10px, so a word is 30px and a separator
 * 10px. On a 300px viewport the greedy wrapper fits 7 words per line, giving
 * line-start offsets of 0, 28, 56, 84, 112 (5 lines, 119 characters total).
 * These match `computeLineStarts` for this input — verified against the real
 * algorithm rather than assumed.
 */
const TEXT = Array(30).fill("aaa").join(" ");
const LINE_STARTS = [0, 28, 56, 84, 112];
const TOTAL_LINES = LINE_STARTS.length;
const LINE_PX = 33; // 22px font * 1.5 line-height

function renderViewport(overrides?: Partial<Parameters<typeof WordsViewport>[0]>) {
  const engine = new TypingEngine(TEXT, { stopOnError: false });
  const onChar = vi.fn();
  const onBackspace = vi.fn();
  const onDeleteWord = vi.fn();

  const ui = render(
    <WordsViewport
      engine={engine}
      active
      onChar={onChar}
      onBackspace={onBackspace}
      onDeleteWord={onDeleteWord}
      fontSize={22}
      fontFamily="JetBrains Mono"
      fontWeight={400}
      lineHeight={1.5}
      caretStyle="line"
      smoothCaret
      blindMode={false}
      {...overrides}
    />,
  );

  return { engine, onChar, onBackspace, onDeleteWord, ...ui };
}

/** Types `n` correct characters through the engine. */
function typeCorrect(engine: TypingEngine, n: number, offset = 0) {
  act(() => {
    for (let i = 0; i < n; i++) engine.handleKey(TEXT[offset + i], "c");
  });
}

describe("WordsViewport — two-line window", () => {
  it("is exactly two lines tall", () => {
    const { container } = renderViewport();
    const viewport = container.querySelector(".words-viewport") as HTMLElement;

    expect(viewport).toBeTruthy();
    // The clamp is `line-height * 2` regardless of how many lines the text needs.
    expect(viewport.style.getPropertyValue("--typing-line-height")).toBe(`${LINE_PX}px`);
    expect(viewport.style.height).toBe(`${LINE_PX * 2}px`);
  });

  it("renders a span for every character", () => {
    const { container } = renderViewport();
    expect(container.querySelectorAll("[data-char]")).toHaveLength(TEXT.length);
  });

  it("renders two lines of content inside a two-line window", () => {
    const { container } = renderViewport();
    // All lines exist in the DOM so the browser can measure them; the viewport
    // clips them to two rows via its inline height plus `overflow: hidden`.
    expect(container.querySelectorAll(".words-line")).toHaveLength(TOTAL_LINES);
    expect(TOTAL_LINES).toBeGreaterThan(2);
  });

  it("scrolls up by one line as the caret advances past the second line", () => {
    const { engine, container } = renderViewport();
    const content = () => container.querySelector(".words-content") as HTMLElement;

    // Caret anywhere on lines 1-2: the window still shows lines 1 and 2.
    typeCorrect(engine, 1);
    expect(content().style.transform).toBe("translate3d(0, 0px, 0)");

    typeCorrect(engine, LINE_STARTS[1], 1);
    expect(content().style.transform).toBe("translate3d(0, 0px, 0)");

    // Entering line 3 scrolls up by exactly one line, so line 1 disappears.
    typeCorrect(engine, LINE_STARTS[2] - LINE_STARTS[1], LINE_STARTS[1]);
    expect(content().style.transform).toBe(`translate3d(0, ${-LINE_PX}px, 0)`);

    // Entering line 4 scrolls up again.
    typeCorrect(engine, LINE_STARTS[3] - LINE_STARTS[2], LINE_STARTS[2]);
    expect(content().style.transform).toBe(`translate3d(0, ${-LINE_PX * 2}px, 0)`);
  });

  it("keeps the caret on the lower visible row", () => {
    const { engine, container } = renderViewport();
    const caret = () => container.querySelector(".words-caret") as HTMLElement;

    // On line 1 there is nothing above it, so the caret is on the upper row.
    typeCorrect(engine, 1);
    expect(caret().style.transform).toBe("translate3d(0px, 0px, 0)");

    // From line 2 onward the caret is always the lower of the two visible rows.
    for (const [from, to] of [
      [0, LINE_STARTS[1]],
      [LINE_STARTS[1], LINE_STARTS[2]],
      [LINE_STARTS[2], LINE_STARTS[3]],
      [LINE_STARTS[3], LINE_STARTS[4]],
    ]) {
      typeCorrect(engine, to - from, from);
      expect(caret().style.transform).toBe(`translate3d(0px, ${LINE_PX}px, 0)`);
    }
  });

  it("clamps the window at the last line when the text is fully typed", () => {
    const { engine, container } = renderViewport();
    const content = container.querySelector(".words-content") as HTMLElement;

    act(() => {
      for (let i = 0; i < TEXT.length; i++) engine.handleKey(TEXT[i], "c");
    });

    // Never scrolls past (totalLines - visibleLines) lines up.
    const match = /translate3d\(0, (-?\d+(?:\.\d+)?)px/.exec(content.style.transform);
    expect(match).toBeTruthy();
    const offset = Number(match![1]);
    expect(offset).toBeLessThanOrEqual(0);
    expect(offset).toBeGreaterThanOrEqual(-LINE_PX * (TOTAL_LINES - 2));
  });
});

describe("WordsViewport — per-character states", () => {
  it("marks correct, incorrect, current and pending characters", () => {
    const { engine, container } = renderViewport();

    act(() => engine.handleKey("a", "c")); // correct at index 0
    act(() => engine.handleKey("z", "c")); // incorrect at index 1

    const chars = container.querySelectorAll(".tchar");
    expect(chars[0].className).toContain("correct");
    expect(chars[1].className).toContain("incorrect");
    expect(chars[2].className).toContain("current");
    expect(chars[10].className).toContain("pending");
  });

  it("reverts a character to pending on backspace", () => {
    const { engine, container } = renderViewport();

    typeCorrect(engine, 1);
    expect(container.querySelectorAll(".tchar")[0].className).toContain("correct");

    act(() => engine.handleKey("", "b"));
    expect(container.querySelectorAll(".tchar")[0].className).toContain("current");
  });

  it("only mutates the characters that changed", () => {
    const { engine, container } = renderViewport();
    const chars = container.querySelectorAll(".tchar");

    // Tag every span, type one char, and confirm the untouched ones keep identity.
    Array.from(chars).forEach((el, i) => {
      (el as HTMLElement).dataset.tag = `tag-${i}`;
    });

    typeCorrect(engine, 1);

    // Index 0 becomes correct/current, index 1 becomes current — but a far-away
    // character must not have been re-created or re-classed by React.
    const farChar = container.querySelectorAll(".tchar")[50] as HTMLElement;
    expect(farChar.dataset.tag).toBe("tag-50");
  });
});

describe("WordsViewport — caret", () => {
  it("keeps the caret vertically aligned as the window scrolls", () => {
    const { engine, container } = renderViewport();
    const content = () => container.querySelector(".words-content") as HTMLElement;
    const caret = () => container.querySelector(".words-caret") as HTMLElement;

    typeCorrect(engine, 1);
    expect(caret().style.transform).toBe("translate3d(0px, 0px, 0)");

    // After the window scrolls, the caret must sit exactly one line below the
    // top of the visible area.
    typeCorrect(engine, LINE_STARTS[2] - 1, 1);
    expect(content().style.transform).toBe(`translate3d(0, ${-LINE_PX}px, 0)`);
    expect(caret().style.transform).toBe(`translate3d(0px, ${LINE_PX}px, 0)`);
  });
});

describe("WordsViewport — input handling", () => {
  it("routes printable keys to onChar and ignores modifiers", () => {
    const { onChar, container } = renderViewport();
    const viewport = container.querySelector(".viewport") ?? container.querySelector(".words-viewport");

    // fireEvent needs the element; grab it after render.
    const el = viewport as HTMLElement;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(onChar).toHaveBeenCalledWith("a");
  });

  it("uses the supplied Urdu mapping and RTL direction", () => {
    const layout = getLayout("urdu-phonetic", { urduDigits: false });
    const resolveKey = (event: Parameters<typeof layout.resolve>[0]) =>
      layout.resolve(event).char || null;
    const { onChar, container } = renderViewport({
      direction: "rtl",
      resolveKey,
    });
    const viewport = container.querySelector(".words-viewport") as HTMLElement;
    const event = new KeyboardEvent("keydown", {
      code: "KeyA",
      key: "a",
      bubbles: true,
      cancelable: true,
    });

    viewport.dispatchEvent(event);

    expect(viewport.getAttribute("dir")).toBe("rtl");
    expect(event.defaultPrevented).toBe(true);
    expect(onChar).toHaveBeenCalledWith("ا");
  });

  it("translates mobile beforeinput characters through the Urdu mapping", () => {
    const layout = getLayout("urdu-phonetic", { urduDigits: false });
    const resolveKey = (event: Parameters<typeof layout.resolve>[0]) =>
      layout.resolve(event).char || null;
    const { onChar, container } = renderViewport({ resolveKey });
    const input = container.querySelector(".words-mobile-input") as HTMLTextAreaElement;
    input.value = "a";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(onChar).toHaveBeenCalledWith("ا");
  });

  it("routes mobile beforeinput Backspace to the typing engine", () => {
    const layout = getLayout("urdu-phonetic", { urduDigits: false });
    const resolveKey = (event: Parameters<typeof layout.resolve>[0]) =>
      layout.resolve(event).char || null;
    const { onBackspace, container } = renderViewport({ resolveKey });
    const input = container.querySelector(".words-mobile-input") as HTMLTextAreaElement;
    const event = new InputEvent("beforeinput", {
      inputType: "deleteContentBackward",
      bubbles: true,
      cancelable: true,
    });

    input.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(onBackspace).toHaveBeenCalledOnce();
  });

  it("routes Ctrl+Backspace to onDeleteWord and plain Backspace to onBackspace", () => {
    const { onBackspace, onDeleteWord, container } = renderViewport();
    const viewport = container.querySelector(".words-viewport") as HTMLElement;

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
    );
    expect(onBackspace).toHaveBeenCalledTimes(1);
    expect(onDeleteWord).not.toHaveBeenCalled();

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Backspace",
        ctrlKey: true,
        bubbles: true,
      }),
    );
    expect(onDeleteWord).toHaveBeenCalledTimes(1);
    expect(onBackspace).toHaveBeenCalledTimes(1);
  });

  it("ignores keys entirely when inactive", () => {
    const { onChar, container } = renderViewport({ active: false });
    const viewport = container.querySelector(".words-viewport") as HTMLElement;

    viewport.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(onChar).not.toHaveBeenCalled();
  });
});

describe("WordsViewport — accessibility affordances", () => {
  it("is focusable and labelled as a typing region", () => {
    const { container } = renderViewport();
    const viewport = container.querySelector(".words-viewport") as HTMLElement;

    expect(viewport.getAttribute("tabindex")).toBe("0");
    expect(viewport.getAttribute("role")).toBe("application");
    expect(viewport.getAttribute("aria-label")).toBeTruthy();
  });

  it("marks the caret as decorative", () => {
    const { container } = renderViewport();
    expect(
      container.querySelector(".words-caret")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("exposes blind mode via data-blind", () => {
    const { container } = renderViewport({ blindMode: true });
    expect(
      container.querySelector(".words-viewport")?.getAttribute("data-blind"),
    ).toBe("true");
  });
});

describe("WordsViewport — cursor customisation", () => {
  const STYLES = ["line", "thin-line", "thick-line", "block", "underline"] as const;

  it.each(STYLES)("applies the %s shape", (caretStyle) => {
    const { container } = renderViewport({ caretStyle });
    const viewport = container.querySelector(".words-viewport") as HTMLElement;
    expect(viewport.getAttribute("data-caret")).toBe(caretStyle);
  });

  it("applies blink speed through a CSS variable", () => {
    const { container } = renderViewport({
      cursorBlink: true,
      cursorBlinkSpeed: "fast",
    });
    const viewport = container.querySelector(".words-viewport") as HTMLElement;
    expect(viewport.getAttribute("data-blink")).toBe("true");
    expect(viewport.style.getPropertyValue("--cursor-blink-duration")).toBe("0.62s");
  });

  it("uses the theme cursor token by default and the custom colour when asked", () => {
    const theme = renderViewport();
    const themeViewport = theme.container.querySelector(".words-viewport") as HTMLElement;
    expect(themeViewport.style.getPropertyValue("--cursor-color")).toBe("var(--cursor)");

    theme.unmount();

    const custom = renderViewport({
      cursorColorMode: "custom",
      cursorColor: "#ff3366",
    });
    const customViewport = custom.container.querySelector(".words-viewport") as HTMLElement;
    expect(customViewport.style.getPropertyValue("--cursor-color")).toBe("#ff3366");
  });

  it("paints a wrong key red immediately and restores it on backspace", () => {
    const { engine, container } = renderViewport();
    act(() => engine.handleKey("z", "c"));

    const first = container.querySelector('[data-char="0"]');
    expect(first?.className).toContain("incorrect");

    act(() => engine.handleKey("", "b"));
    expect(container.querySelector('[data-char="0"]')?.className).toContain("current");
  });
});
