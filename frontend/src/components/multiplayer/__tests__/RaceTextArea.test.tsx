import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TypingEngine } from "../../../engine/typingEngine";
import RaceTextArea from "../RaceTextArea";

const originalClientHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "clientHeight",
);
const originalOffsetHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetHeight",
);
const originalOffsetTop = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetTop",
);

afterEach(() => {
  for (const [key, descriptor] of [
    ["clientHeight", originalClientHeight],
    ["offsetHeight", originalOffsetHeight],
    ["offsetTop", originalOffsetTop],
  ] as const) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, key);
  }
});

describe("RaceTextArea wrap layout", () => {
  it("keeps text still within a line and scrolls only on the local line transition", () => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get() {
        return this.classList?.contains("mp-text-viewport") ? 160 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get() {
        return this.classList?.contains("mp-text-scroll--wrap") ? 400 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetTop", {
      configurable: true,
      get() {
        const index = Number(this.dataset?.char);
        return Number.isNaN(index) ? 0 : Math.floor(index / 4) * 40;
      },
    });

    const text = "abcdefghijklmnop";
    const engine = new TypingEngine(text);
    const { container } = render(
      <RaceTextArea
        engine={engine}
        locked={false}
        onChar={(char) => engine.handleKey(char, "c")}
        onBackspace={() => engine.handleKey("", "b")}
        onDeleteWord={() => engine.handleKey("", "b")}
        language="en"
        cursors={[{ playerId: "other", position: 12, color: "#fff" }]}
        fontSize={20}
        lineHeight={2}
        fontFamily="monospace"
        layout="wrap"
      />,
    );

    const viewport = container.querySelector(".mp-text-viewport") as HTMLElement;
    const scrollTo = vi.fn(({ top }: ScrollToOptions) => {
      viewport.scrollTop = Number(top);
    });
    Object.defineProperty(viewport, "scrollTo", { configurable: true, value: scrollTo });

    expect(container.querySelector(".mp-text-area")).toHaveAttribute("data-layout", "wrap");

    act(() => {
      for (const key of "abc") fireEvent.keyDown(viewport, { key });
    });
    expect(scrollTo).not.toHaveBeenCalled();

    act(() => fireEvent.keyDown(viewport, { key: "d" }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: 40, behavior: "smooth" });

    act(() => fireEvent.keyDown(viewport, { key: "e" }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});
