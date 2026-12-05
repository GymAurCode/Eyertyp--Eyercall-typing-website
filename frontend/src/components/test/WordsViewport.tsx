import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { TypingEngine } from "../../engine/typingEngine";
import type { KeyEventLike } from "../../layouts";
import { fontStack, urduFontStack } from "../../lib/fonts";
import { computeLineStarts, computeVisibleTop, lineForPos } from "../../lib/lineLayout";
import type {
  CaretStyle,
  CursorBlinkSpeed,
  CursorColorMode,
} from "../../lib/types";

export interface WordsViewportProps {
  engine: TypingEngine;
  /** The viewport only accepts keys while true. */
  active: boolean;
  onChar: (char: string) => void;
  onBackspace: () => void;
  onDeleteWord: () => void;
  /** Fires whenever the viewport loses focus. */
  onFocusChange?: (focused: boolean) => void;

  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  lineHeight: number;
  caretStyle: CaretStyle;
  smoothCaret: boolean;
  cursorBlink?: boolean;
  cursorBlinkSpeed?: CursorBlinkSpeed;
  cursorColorMode?: CursorColorMode;
  cursorColor?: string;
  blindMode: boolean;
  /** Accessible description, e.g. "15 second test". */
  ariaLabel?: string;

  /**
   * Writing direction. Set from the active layout, not hardcoded: Urdu is RTL,
   * English is LTR, and a custom-text test in either script should follow the
   * layout the user is typing with.
   */
  direction?: "ltr" | "rtl";
  /**
   * Resolves a keystroke to the character to insert.
   *
   * Supplied by the caller so this component stays layout-agnostic. When
   * omitted, `event.key` is used, which is the correct behaviour for English
   * and for any test where the OS keyboard already matches the text.
   */
  resolveKey?: (event: KeyEventLike) => string | null;
  /** True while Shift is physically held, so the on-screen keyboard can flip. */
  onShiftChange?: (held: boolean) => void;
  /**
   * How many lines the viewport shows at once.
   *
   * Two is right for the typing test, which is about a steady rhythm over a long
   * text. A game with short per-phase passages wants more of the passage on
   * screen at once, because there is no scrolling rhythm to protect: when the
   * words on the screen are the words being asked for, a three-line box would
   * hide a third of them.
   */
  visibleLines?: number;
}

/** The default clamp. Two lines, unless a caller asks for more. */
export const DEFAULT_VISIBLE_LINES = 2;

const BLOCK_CARET_EM = 0.6;

interface TypingLineProps {
  text: string;
  start: number;
  end: number;
}

/**
 * A single rendered line. Memoised on its character range, so a keystroke never
 * re-renders the word list — React only re-renders when the line breaks move.
 */
const TypingLine = memo(function TypingLine({ text, start, end }: TypingLineProps) {
  const words: React.ReactNode[] = [];
  let wordChars: React.ReactNode[] = [];

  for (let i = start; i < end; i++) {
    wordChars.push(
      <span key={i} data-char={i} className="tchar">
        {text[i]}
      </span>,
    );
    if (text[i] === " " || i === end - 1) {
      // `dir="rtl"` on the word, not on the character: Urdu letters must stay in
      // one shaping run. The character spans are `display: inline` (see
      // `.tchar` in test.css) precisely so the shaper can see across them.
      words.push(
        <span key={`w${start + words.length}`} className="word">
          {wordChars}
        </span>,
      );
      wordChars = [];
    }
  }

  return <div className="words-line">{words}</div>;
});

/**
 * The two-line typing surface.
 *
 * Performance: React renders the character spans once per layout pass (text or
 * container width change). On each keystroke we mutate `className` on the two
 * spans that changed and reposition the caret, so typing never re-renders the
 * word list.
 */
export default function WordsViewport({
  engine,
  active,
  onChar,
  onBackspace,
  onDeleteWord,
  onFocusChange,
  fontSize,
  fontFamily,
  fontWeight,
  lineHeight,
  caretStyle,
  smoothCaret,
  cursorBlink = true,
  cursorBlinkSpeed = "normal",
  cursorColorMode = "theme",
  cursorColor = "#43C0B1",
  blindMode,
  ariaLabel,
  direction = "ltr",
  resolveKey,
  onShiftChange,
  visibleLines = DEFAULT_VISIBLE_LINES,
}: WordsViewportProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<HTMLTextAreaElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLDivElement>(null);

  const charElsRef = useRef(new Map<number, HTMLElement>());
  const lastStateRef = useRef(new Map<number, string>());
  const posRef = useRef(0);
  const topLineRef = useRef(0);
  const startsRef = useRef<number[]>([0]);

  const [starts, setStarts] = useState<number[]>([0]);
  const [focused, setFocused] = useState(false);

  startsRef.current = starts;

  const isRtl = direction === "rtl";

  /**
   * Urdu needs far more line height than Latin: Nastaliq descends steeply and
   * stacks letters vertically, so the Latin ratio clips the next line's
   * diacritics. Naskh needs less but still more than 1.2.
   */
  const lineHeightPx = Math.round(
    fontSize * (isRtl ? Math.max(lineHeight, 2.2) : lineHeight),
  );
  /*
   * The stack the canvas measures with.
   *
   * It has to be the same font the CSS renders with, or the line breaks are
   * measured against one font and drawn in another. The stylesheet switches the
   * viewport to the Urdu families in a right-to-left race, so the measurement
   * has to switch with it.
   */
  const fontStackCss = useMemo(() => {
    const base = fontStack(fontFamily);
    if (!isRtl) return base;
    const urdu = urduFontStack();
    return urdu ? `${urdu}, ${base}` : base;
  }, [fontFamily, isRtl]);
  const fontCss = `${fontWeight} ${fontSize}px ${fontStackCss}`;

  /** Moves the caret and scrolls the content so the caret line is visible. */
  const positionCaret = useCallback(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    const caret = viewport && content ? caretRef.current : null;
    if (!viewport || !content || !caret) return;

    const pos = posRef.current;
    const lineStarts = startsRef.current;
    const currentLine = lineForPos(lineStarts, pos);

    // Two lines are visible: the caret sits on the lower row and the line
    // above it gives context. When the caret crosses a boundary the window
    // shifts up by exactly one line, so the finished line scrolls away.
    const top = computeVisibleTop(lineStarts, pos, visibleLines);
    const shifted = top !== topLineRef.current;
    topLineRef.current = top;

    const caretEl = charElsRef.current.get(pos);
    let offsetX = 0;
    // Horizontal always comes from the real box: in RTL the caret's position
    // inside the line cannot be derived from the character index, because
    // `offsetLeft` is still measured from the left edge of the offset parent
    // and would put the caret at the wrong end of the word.
    let offsetY = (currentLine - top) * lineHeightPx;
    if (caretEl) {
      const caretRect = caretEl.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      offsetX = caretRect.left - contentRect.left;

      // Vertical comes from the measured box only in RTL, where lines are
      // `height: auto` and Nastaliq's tall descenders make each line a
      // different height — so `lineIndex * lineHeight` would drift further off
      // on every line. LTR keeps the arithmetic, which is exact and does not
      // depend on layout having settled.
      if (isRtl) offsetY = caretRect.top - contentRect.top;
    }

    // Suppress the transition for the scrolling frame, restore it next frame:
    // the scroll animates, but intra-line movement stays immediate.
    content.classList.toggle("no-anim", shifted);
    content.style.transform = `translate3d(0, ${-top * lineHeightPx}px, 0)`;
    caret.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;

    if (shifted) {
      requestAnimationFrame(() => content.classList.remove("no-anim"));
    }
  }, [lineHeightPx, isRtl, visibleLines]);

  const positionCaretRef = useRef(positionCaret);
  positionCaretRef.current = positionCaret;

  /* ── Per-keystroke painting ───────────────────────────────── */

  const paintChars = useCallback(() => {
    const els = charElsRef.current;
    const last = lastStateRef.current;

    for (const [idx, el] of els) {
      const next = engine.charState(idx);
      if (last.get(idx) === next) continue;
      el.className = `tchar ${next}`;
      last.set(idx, next);
    }
  }, [engine]);

  const paintCharsRef = useRef(paintChars);
  paintCharsRef.current = paintChars;

  /** Rebuilds line breaks and the char index after a layout change. */
  const relayout = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    setStarts(computeLineStarts(engine.text, viewport.clientWidth, fontCss));

    const map = new Map<number, HTMLElement>();
    viewport.querySelectorAll<HTMLElement>("[data-char]").forEach((el) => {
      const idx = Number.parseInt(el.dataset.char ?? "-1", 10);
      if (idx >= 0) map.set(idx, el);
    });
    charElsRef.current = map;
    lastStateRef.current.clear();

    /*
     * Repaint the characters, because the re-layout may have replaced the
     * elements.
     *
     * The line breaks are keyed by their starting index, so a re-split creates
     * new spans — and a new span has no state class on it. The state cache has
     * just been cleared, so the next keystroke would repaint them, but until
     * then the typed characters would *look* untyped: the whole passage would
     * go grey in the middle of a run, and a resize would take the colour out
     * of everything already typed.
     *
     * Repainting here is one pass over the characters, and it happens on a
     * layout change rather than on a keystroke.
     */
    paintCharsRef.current();

    positionCaretRef.current();
  }, [engine, fontCss]);

  const relayoutRef = useRef(relayout);
  relayoutRef.current = relayout;

  useLayoutEffect(() => {
    relayoutRef.current();
  }, [engine, fontCss, isRtl]);

  useLayoutEffect(() => {
    positionCaretRef.current();
  }, [starts]);

  // Character widths change with the container width and with webfont load, so
  // both invalidate the line breaks.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => relayoutRef.current());
    };

    const ro = new ResizeObserver(schedule);
    ro.observe(viewport);
    document.fonts?.addEventListener("loadingdone", schedule);

    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  /* ── Per-keystroke painting ───────────────────────────────── */

  useEffect(() => {
    posRef.current = engine.snapshot().pos;

    return engine.subscribe(() => {
      posRef.current = engine.snapshot().pos;
      paintCharsRef.current();
      positionCaretRef.current();
    });
  }, [engine]);

  /* ── Focus ────────────────────────────────────────────────── */

  const handleFocus = useCallback(() => {
    setFocused(true);
    onFocusChange?.(true);
  }, [onFocusChange]);

  const handleBlur = useCallback(() => {
    setFocused(false);
    onFocusChange?.(false);
  }, [onFocusChange]);

  const focusTypingArea = useCallback(() => {
    if (
      active &&
      resolveKey &&
      window.matchMedia?.("(pointer: coarse)").matches
    ) {
      mobileInputRef.current?.focus({ preventScroll: true });
    } else {
      viewportRef.current?.focus();
    }
  }, [active, resolveKey]);

  useEffect(() => {
    if (active) viewportRef.current?.focus();
  }, [active, engine]);

  useEffect(() => {
    if (!resolveKey) return;

    const input = mobileInputRef.current;
    if (!input) return;

    const handleBeforeInput = (event: InputEvent) => {
      if (!active) {
        event.preventDefault();
        return;
      }

      if (event.inputType === "deleteContentBackward") {
        event.preventDefault();
        onBackspace();
      } else if (event.inputType === "deleteWordBackward") {
        event.preventDefault();
        onDeleteWord();
      } else if (
        event.inputType === "insertLineBreak" ||
        event.inputType === "insertParagraph" ||
        event.isComposing
      ) {
        event.preventDefault();
      }
    };

    input.addEventListener("beforeinput", handleBeforeInput);
    return () => input.removeEventListener("beforeinput", handleBeforeInput);
  }, [active, onBackspace, onDeleteWord, resolveKey]);

  const caretWidthEm =
    caretStyle === "line"
      ? 2 / fontSize
      : caretStyle === "thin-line"
        ? 1 / fontSize
        : caretStyle === "thick-line"
          ? 4 / fontSize
          : BLOCK_CARET_EM;

  const blink = cursorBlink;
  const blinkDuration =
    cursorBlinkSpeed === "slow" ? "1.45s" : cursorBlinkSpeed === "fast" ? "0.62s" : "1s";
  const resolvedCursorColor =
    cursorColorMode === "custom" ? cursorColor : "var(--cursor)";

  return (
    <div className="relative">
      <div
        ref={viewportRef}
        /*
         * Not focusable while it is inactive.
         *
         * "The viewport only accepts keys while true" is about the keyboard; this
         * is about the tab order. A typing region the player cannot type into —
         * a race that has not started, a test that is over — should not be a
         * tab stop, or the keyboard lands somewhere that silently does nothing.
         */
        tabIndex={active ? 0 : -1}
        aria-disabled={active ? undefined : true}
        role="application"
        dir={direction}
        aria-label={ariaLabel ?? "Typing area"}
        className="words-viewport"
        data-caret={caretStyle}
        data-smooth={String(smoothCaret)}
        data-blind={String(blindMode)}
        data-blink={String(blink)}
        data-blink-speed={cursorBlinkSpeed}
        data-cursor-color={cursorColorMode}
        data-dir={direction}
        style={{
          // The clamp is set inline as well as in CSS: it is a hard guarantee
          // about the component, not a styling preference, and the tests assert
          // it directly.
          height: lineHeightPx * visibleLines,
          ["--typing-line-height" as string]: `${lineHeightPx}px`,
          ["--font-size" as string]: `${fontSize}px`,
          ["--font-family" as string]: fontStackCss,
          ["--font-weight" as string]: String(fontWeight),
          ["--cursor-color" as string]: resolvedCursorColor,
          ["--cursor-blink-duration" as string]: blinkDuration,
        }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={focusTypingArea}
        onKeyDown={(e) => {
          if (!active) return;

          // Shift state is reported even for keys we ignore, so the on-screen
          // keyboard can flip its layer the moment Shift goes down.
          onShiftChange?.(e.shiftKey);

          if (e.key === "Backspace") {
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) onDeleteWord();
            else onBackspace();
            return;
          }

          if (e.ctrlKey || e.metaKey || e.altKey) return;

          if (resolveKey) {
            const resolved = resolveKey(e);
            // `null` means the key is not part of this layout and is left
            // alone; an empty string means it is buffered as the start of a
            // multi-key combination and must not reach the engine yet.
            if (resolved === null) return;
            e.preventDefault();
            for (const char of Array.from(resolved)) onChar(char);
            return;
          }

          if (e.key === " ") e.preventDefault();
          if (e.key.length !== 1) return;

          onChar(e.key);
        }}
        onKeyUp={(e) => onShiftChange?.(e.shiftKey)}
      >
        {resolveKey && (
          <textarea
            ref={mobileInputRef}
            className="words-mobile-input"
            aria-label="Urdu typing input"
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            data-typing-bridge="true"
            inputMode="text"
            spellCheck={false}
            tabIndex={-1}
            onInput={(event) => {
              const data = event.currentTarget.value;
              event.currentTarget.value = "";
              if (!active || !data) return;

              for (const key of Array.from(data)) {
                const resolved = resolveKey({
                  code: "Unidentified",
                  key,
                  shiftKey: key !== key.toLowerCase(),
                });
                if (resolved === null) continue;
                for (const char of Array.from(resolved)) onChar(char);
              }
            }}
          />
        )}
        <div ref={contentRef} className="words-content">
          {starts.map((start, i) => {
            const end = i + 1 < starts.length ? starts[i + 1] : engine.text.length;
            return <TypingLine key={start} text={engine.text} start={start} end={end} />;
          })}
        </div>

        <div
          ref={caretRef}
          className="words-caret"
          aria-hidden="true"
          style={{ width: `${caretWidthEm}em`, transform: "translate3d(0, 0, 0)" }}
        />
      </div>

      {active && !focused && (
        <div
          className="words-overlay"
          onClick={focusTypingArea}
          role="presentation"
        >
          <span className="words-overlay-title">
            {engine.started ? "Click here to resume" : "Click here or start typing"}
          </span>
          <span className="words-overlay-hint">
            {engine.started
              ? "the test is paused until you return"
              : "the test begins with your first keypress"}
          </span>
        </div>
      )}
    </div>
  );
}
