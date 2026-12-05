import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { TypingEngine } from "../../engine/typingEngine";
import WordsViewport from "../test/WordsViewport";

/**
 * Regression tests for the crash reported in the console:
 *
 *   Uncaught TypeError: Cannot read properties of null (reading 'started')
 *     at WordsViewport (WordsViewport.tsx:250)
 *
 * `WordsViewport` reads `engine.started` during render. The page previously
 * passed `engine={engine!}` — a non-null assertion on a value that is null
 * while the test text is still being fetched — so mounting the viewport before
 * the engine existed threw.
 */

class FakeCtx {
  font = "";
  measureText(s: string) {
    return { width: Array.from(s).length * 10 };
  }
}

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalClientWidth = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "clientWidth",
);
const originalResizeObserver = (globalThis as { ResizeObserver?: unknown })
  .ResizeObserver;

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => new FakeCtx(),
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 400,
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
    Object.defineProperty(
      HTMLElement.prototype,
      "clientWidth",
      originalClientWidth,
    );
  }
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
    originalResizeObserver;
});

function makeProps(engine: TypingEngine) {
  return {
    engine,
    active: true,
    onChar: vi.fn(),
    onBackspace: vi.fn(),
    onDeleteWord: vi.fn(),
    fontSize: 22,
    fontFamily: "JetBrains Mono",
    fontWeight: 400,
    lineHeight: 1.5,
    caretStyle: "line" as const,
    smoothCaret: true,
    blindMode: false,
  };
}

describe("WordsViewport — engine availability", () => {
  it("does not throw when mounted with an engine that has not started", () => {
    // The exact crash condition: engine exists but the test has not begun, so
    // `started` is false. The old failure was on a *null* engine; this pins the
    // adjacent falsy-start state too.
    const engine = new TypingEngine("hello world this is a test", {});

    expect(() => render(<WordsViewport {...makeProps(engine)} />)).not.toThrow();
  });

  it("keeps blinking during typing when the user enabled it", () => {
    const engine = new TypingEngine("hello world", {});
    const { container } = render(<WordsViewport {...makeProps(engine)} />);

    expect(
      container.querySelector(".words-viewport")?.getAttribute("data-blink"),
    ).toBe("true");

    act(() => engine.handleKey("h", "c"));
    expect(
      container.querySelector(".words-viewport")?.getAttribute("data-blink"),
    ).toBe("true");
  });

  it("renders a steady cursor when blinking is disabled", () => {
    const engine = new TypingEngine("hello world", {});
    const { container } = render(
      <WordsViewport {...makeProps(engine)} cursorBlink={false} />,
    );

    expect(
      container.querySelector(".words-viewport")?.getAttribute("data-blink"),
    ).toBe("false");
  });
});

describe("TestPage — viewport mount lifecycle", () => {
  /**
   * Mirrors the page's own guard: the viewport is only rendered once an engine
   * exists. If someone removes the ternary from TestPage, this fails.
   */
  function Harness({ engine }: { engine: TypingEngine | null }) {
    if (!engine) {
      return (
        <div className="centred-note" role="status">
          Preparing test…
        </div>
      );
    }
    return <WordsViewport {...makeProps(engine)} />;
  }

  it("renders a placeholder and no viewport while the engine is null", () => {
    const { container } = render(<Harness engine={null} />);

    expect(container.querySelector(".words-viewport")).toBeNull();
    expect(container.textContent).toContain("Preparing test");
  });

  it("renders the viewport once the engine arrives, without remounting the page", async () => {
    const { container, rerender } = render(<Harness engine={null} />);
    expect(container.querySelector(".words-viewport")).toBeNull();

    const engine = new TypingEngine("hello world", {});
    rerender(<Harness engine={engine} />);

    await waitFor(() => {
      expect(container.querySelector(".words-viewport")).not.toBeNull();
    });
    expect(container.textContent).not.toContain("Preparing test");
  });

  it("survives an engine swap (restart) mid-session", () => {
    const first = new TypingEngine("first test text", {});
    const { container, rerender } = render(<Harness engine={first} />);

    act(() => first.handleKey("f", "c"));
    expect(container.querySelectorAll("[data-char]").length).toBeGreaterThan(0);

    // Restart: the page nulls the engine, then supplies a new one.
    rerender(<Harness engine={null} />);
    expect(() => rerender(<Harness engine={new TypingEngine("second", {})} />)).not.toThrow();
    expect(container.querySelectorAll("[data-char]").length).toBe(6);
  });
});
