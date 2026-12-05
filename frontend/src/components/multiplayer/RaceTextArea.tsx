/**
 * The shared typing text.
 *
 * Two layouts, chosen by the `layout` prop:
 *
 * - `"slide"` (default) — exactly two visible lines. Line breaks are precomputed
 *   with `computeLineStarts` and the content slides horizontally as the caret
 *   crosses a short line. This is the multiplayer typing race's behaviour and is
 *   unchanged.
 * - `"wrap"` — a normal wrapped paragraph in a fixed box, N lines tall. Nothing
 *   moves horizontally: the text stays put and only the caret advances through
 *   it. When the paragraph is longer than the box the viewport scrolls
 *   *vertically*, one line at a time, keeping the caret line and a line of
 *   context above it visible. This is the car race's layout.
 *
 * Both share the same per-keystroke painting (imperative, spans mutated in place)
 * and the same other-players' carets, so the two games cannot drift apart in how
 * a keystroke looks — only in how the text is laid out.
 *
 * Re-rendering 400 character spans through React on every keystroke would be the
 * single most expensive thing on this page, so rendering is imperative here in
 * both modes.
 */

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { TypingEngine } from "../../engine/typingEngine";
import {
  computeLineStarts,
  computeVisibleTop,
  lineForPos,
} from "../../lib/lineLayout";
import type { CursorMark } from "./useRaceTyping";

const VISIBLE_LINES = 2;

/** Default box height in `"wrap"` mode, in lines. */
const WRAP_VISIBLE_LINES = 4;

/** How long a rejected key flashes the character red in `"letter"` mode. */
const FLASH_MS = 320;

export type TextLayout = "slide" | "wrap";

export interface RaceTextAreaProps {
  engine: TypingEngine;
  /** Inert and blurred until the countdown reaches zero. */
  locked: boolean;
  onChar: (char: string) => void;
  onBackspace: () => void;
  onDeleteWord: () => void;
  onFocusChange?: (focused: boolean) => void;
  language: "en" | "ur";
  /** Resolves a keystroke for RTL layouts, where `event.key` is wrong. */
  resolveKey?: (event: React.KeyboardEvent) => string | null;
  /** Other players' carets, when cursors are enabled. */
  cursors: CursorMark[];
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  /** `"slide"` keeps the two-line carousel; `"wrap"` is the fixed paragraph. */
  layout?: TextLayout;
  /** Box height in `"wrap"` mode. Ignored in `"slide"` mode. */
  visibleLines?: number;
  /**
   * The character actually typed at a wrong position, so `"word"` and `"off"`
   * show what was pressed rather than the expected letter.
   *
   * Returns null/undefined for any position that is not currently wrong.
   */
  getTypedChar?: (index: number) => string | null;
  /**
   * Position to flash red because a wrong key was rejected, without being
   * accepted. Used by the `"letter"` rule.
   */
  flashIndex?: number | null;
  /** Disables wheel/touch scrolling inside the box. Defaults to true. */
  lockScroll?: boolean;
  /** Honour `prefers-reduced-motion`, which disables the smooth scroll. */
  reducedMotion?: boolean;
}

export default function RaceTextArea({
  engine,
  locked,
  onChar,
  onBackspace,
  onDeleteWord,
  onFocusChange,
  language,
  resolveKey,
  cursors,
  fontSize,
  lineHeight,
  fontFamily,
  layout = "slide",
  visibleLines = WRAP_VISIBLE_LINES,
  getTypedChar,
  flashIndex = null,
  lockScroll = true,
  reducedMotion = false,
}: RaceTextAreaProps) {
  const isWrap = layout === "wrap";

  /** Only the slide layout precomputes line breaks; wrap never needs them. */
  const [starts, setStarts] = useState<number[]>(isWrap ? [] : [0]);

  const contentRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const cursorLayerRef = useRef<HTMLDivElement>(null);

  const charElsRef = useRef(new Map<number, HTMLElement>());
  const lastStateRef = useRef(new Map<number, string>());
  // Read inside callbacks that must not be rebuilt on every layout pass.
  const startsRef = useRef(starts);
  startsRef.current = starts;
  // Kept in refs because they are read from `paint`, which must not be rebuilt
  // whenever the caret moves.
  const getTypedCharRef = useRef(getTypedChar);
  getTypedCharRef.current = getTypedChar;
  const flashIndexRef = useRef(flashIndex);
  flashIndexRef.current = flashIndex;

  const isRtl = language === "ur";

  // Nastaliq needs far more leading than Latin or the next line clips.
  const lineHeightPx = Math.round(
    isRtl ? Math.max(lineHeight, 2.2) * fontSize : lineHeight * fontSize,
  );

  const boxLines = isWrap ? Math.max(2, visibleLines) : VISIBLE_LINES;

  const fontCss = useMemo(
    () => `400 ${fontSize}px ${fontFamily}`,
    [fontSize, fontFamily],
  );

  /* ── Layout ─────────────────────────────────────────────── */

  const relayout = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    if (!isWrap) {
      const next = computeLineStarts(engine.text, viewport.clientWidth, fontCss);
      startsRef.current = next;
      setStarts(next);
    } else {
      // The browser owns the line breaks, so there is nothing to precompute.
      startsRef.current = [];
    }

    const map = new Map<number, HTMLElement>();
    viewport.querySelectorAll<HTMLElement>("[data-char]").forEach((el) => {
      const idx = Number.parseInt(el.dataset.char ?? "-1", 10);
      if (idx >= 0) map.set(idx, el);
    });
    charElsRef.current = map;
    // Forces a full repaint, since the cached states are gone.
    lastStateRef.current.clear();
  }, [engine, fontCss, isWrap]);

  const relayoutRef = useRef(relayout);
  relayoutRef.current = relayout;

  useLayoutEffect(() => {
    relayout();
  }, [relayout, isRtl]);

  // Width changes (window resize, webfont load) invalidate the line breaks.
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

  /* ── Per-keystroke painting ─────────────────────────────── */

  const paint = useCallback(() => {
    const els = charElsRef.current;
    const last = lastStateRef.current;
    const typed = getTypedCharRef.current;
    const flash = flashIndexRef.current;

    for (const [idx, el] of els) {
      const next = engine.charState(idx);
      if (last.get(idx) === next) continue;
      last.set(idx, next);
      el.dataset.state = next;

      /*
       * Show the character that was actually pressed, not the expected one.
       * Only in the permissive rules — in `"letter"` mode a wrong key never
       * reaches the text at all, so there is nothing to substitute.
       */
      if (typed && next === "incorrect") {
        const ch = typed(idx);
        if (ch != null && ch !== engine.text[idx]) {
          el.textContent = ch;
        }
      }
    }

    // The rejected-key flash lives outside `charState` because it is transient.
    if (flash != null) {
      const el = charElsRef.current.get(flash);
      if (el) el.dataset.flash = "true";
    }
  }, [engine]);

  const paintFlash = useCallback(() => {
    const prev = flashIndexRef.current;
    if (prev == null) return;
    const el = charElsRef.current.get(prev);
    if (el) delete el.dataset.flash;
  }, []);

  /* ── Movement ───────────────────────────────────────────── */

  /**
   * Keeps the caret line in view.
   *
   * `"slide"` translates the content horizontally and vertically so the caret
   * sits on the lower visible line. `"wrap"` moves the *viewport* vertically
   * instead — the text itself never shifts sideways, which is the whole point of
   * the mode.
   */
  const slide = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;

    const pos = engine.snapshot().pos;

    if (isWrap) {
      const viewport = viewportRef.current;
      if (!viewport) return;

      /*
       * The caret's own `offsetTop` is the line's top, measured against the
       * content block (which is the offset parent in wrap mode). At the very
       * end of the text there is no span for `pos`, so the content height stands
       * in for it.
       */
      const caretEl = charElsRef.current.get(pos);
      const lineTop = caretEl ? caretEl.offsetTop : content.offsetHeight - lineHeightPx;

      const line = Math.max(0, Math.round(lineTop / lineHeightPx));
      const maxTop = Math.max(0, content.offsetHeight - viewport.clientHeight);
      const target = Math.max(0, Math.min(line * lineHeightPx, maxTop));

      /*
       * A smooth scroll on every keystroke would queue animations behind each
       * other and lag a burst of typing, so it is only used when the target
       * actually moves by at least one line — which is exactly the case the
       * requirement describes.
       */
      if (Math.abs(target - viewport.scrollTop) < lineHeightPx) return;
      viewport.scrollTo({
        top: target,
        behavior: reducedMotion ? "auto" : "smooth",
      });
      return;
    }

    const lineStarts = startsRef.current;
    const top = computeVisibleTop(lineStarts, pos, VISIBLE_LINES);

    content.style.transform = `translate3d(0, ${-top * lineHeightPx}px, 0)`;

    /*
     * Nudge horizontally so the caret does not run off the end of a short line.
     * `offsetLeft` is measured from the offset parent's left edge even in RTL,
     * so the direction of the correction is inverted for Urdu.
     */
    const caretEl = charElsRef.current.get(pos);
    if (caretEl) {
      const shift = caretEl.offsetLeft;
      content.style.insetInlineStart = isRtl ? `${shift}px` : `${-shift}px`;
    } else {
      content.style.insetInlineStart = "0px";
    }
  }, [engine, isRtl, isWrap, lineHeightPx, reducedMotion]);

  const paintRef = useRef(paint);
  const slideRef = useRef(slide);
  const paintFlashRef = useRef(paintFlash);
  paintRef.current = paint;
  slideRef.current = slide;
  paintFlashRef.current = paintFlash;

  useEffect(() => {
    slideRef.current();
    paintRef.current();

    return engine.subscribe(() => {
      slideRef.current();
      paintRef.current();
    });
  }, [engine]);

  // Clear the transient flash whenever the rejected position changes.
  useEffect(() => {
    paintFlashRef.current();
    const el = flashIndex == null ? null : charElsRef.current.get(flashIndex);
    if (el) el.dataset.flash = "true";
  }, [flashIndex]);

  /* ── Cursors for other players ──────────────────────────── */

  useEffect(() => {
    const layer = cursorLayerRef.current;
    if (!layer) return;

    /*
     * Reconciled rather than re-created: a cursor element that persists across
     * updates gets a smooth CSS transition, whereas replacing it every batch
     * would restart the animation and visibly stutter.
     */
    const seen = new Set<string>();

    for (const mark of cursors) {
      seen.add(mark.playerId);

      let el = layer.querySelector<HTMLElement>(`[data-cursor="${mark.playerId}"]`);
      if (!el) {
        el = document.createElement("span");
        el.className = "mp-cursor";
        el.dataset.cursor = mark.playerId;
        layer.appendChild(el);
      }

      const charEl = charElsRef.current.get(mark.position);
      if (!charEl) continue;

      if (isWrap) {
        /*
         * In wrap mode the caret layer sits inside the scrolling content, so
         * the browser has already accounted for the scroll: the position is
         * simply the character's own offset within the block.
         */
        el.style.background = mark.color;
        el.style.height = `${lineHeightPx}px`;
        el.style.transform = `translate3d(${charEl.offsetLeft}px, ${charEl.offsetTop}px, 0)`;
        continue;
      }

      const lineStarts = startsRef.current;
      const pos = engine.snapshot().pos;
      const top = computeVisibleTop(lineStarts, pos, VISIBLE_LINES);
      const line = lineForPos(lineStarts, mark.position);

      const x = charEl.offsetLeft;
      const y = (line - top) * lineHeightPx;

      el.style.background = mark.color;
      el.style.height = `${lineHeightPx}px`;
      el.style.transform = `translate3d(${isRtl ? -x : x}px, ${y}px, 0)`;
    }

    // Drop carets belonging to players who left.
    for (const child of Array.from(layer.children)) {
      const id = (child as HTMLElement).dataset.cursor;
      if (id && !seen.has(id)) child.remove();
    }
  }, [cursors, engine, isRtl, isWrap, lineHeightPx]);

  /* ── Scroll lock ────────────────────────────────────────── */

  /*
   * A racer must not be able to scroll away from their own caret: the wheel is
   * the only thing between them and reading the rest of the text before the race
   * starts. Cancelling the event stops the scroll without blocking keystrokes.
   */
  useEffect(() => {
    if (!isWrap || !lockScroll) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const block = (e: Event) => e.preventDefault();
    viewport.addEventListener("wheel", block, { passive: false });
    viewport.addEventListener("touchmove", block, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", block);
      viewport.removeEventListener("touchmove", block);
    };
  }, [isWrap, lockScroll]);

  /* ── Focus ──────────────────────────────────────────────── */

  useEffect(() => {
    if (locked) return;
    viewportRef.current?.focus();
  }, [locked]);

  /* ── Input ──────────────────────────────────────────────── */

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (locked) return;

      if (e.key === "Backspace") {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) onDeleteWord();
        else onBackspace();
        return;
      }

      /*
       * Held-down keys. A key repeat fires on a timer, so an accidental hold
       * would otherwise fire dozens of keystrokes at once — in `"letter"` mode
       * that is an instant, meaningless run of errors.
       */
      if (e.repeat) {
        e.preventDefault();
        return;
      }

      // Modified keys are shortcuts, not typing.
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (resolveKey) {
        /*
         * An unmapped key resolves to null and is swallowed rather than
         * inserted: the engine must never receive a Latin character in an
         * Urdu race.
         */
        const char = resolveKey(e);
        if (char === null) return;
        e.preventDefault();
        onChar(char);
        return;
      }

      if (e.key === " ") e.preventDefault();
      // Shift/Caps produce an uppercase letter or a symbol, both length 1, and
      // both are legitimately typed characters. Anything longer is a named key.
      if (e.key.length !== 1) return;
      onChar(e.key);
    },
    [locked, onBackspace, onChar, onDeleteWord, resolveKey],
  );

  const height = lineHeightPx * boxLines;

  /*
   * Wrap mode hands the height to CSS as a custom property so a media query can
   * cap it on a phone; slide mode needs a hard guarantee of two lines, so it
   * keeps setting the height outright.
   */
  const boxStyle = {
    ...(isWrap ? {} : { height }),
    ["--text-box-height" as string]: `${height}px`,
    ["--typing-line-height" as string]: `${lineHeightPx}px`,
  };

  const contentClass = isWrap ? "mp-text-scroll mp-text-scroll--wrap" : "mp-text-scroll";

  const viewportNode = (
    <div
      ref={viewportRef}
      tabIndex={locked ? -1 : 0}
      role="application"
      aria-label="Race typing area"
      aria-disabled={locked}
      className={isWrap ? "mp-text-viewport" : "absolute inset-0 outline-none"}
      onFocus={() => onFocusChange?.(true)}
      onBlur={() => onFocusChange?.(false)}
      onClick={() => {
        if (!locked) viewportRef.current?.focus();
      }}
      onKeyDown={onKeyDown}
      onPaste={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <div ref={contentRef} className={contentClass} data-dir={isRtl ? "rtl" : "ltr"}>
        {isWrap ? (
          <WrappedText text={engine.text} />
        ) : (
          starts.map((start, i) => {
            const end = i + 1 < starts.length ? starts[i + 1] : engine.text.length;
            return <TextLine key={start} text={engine.text} start={start} end={end} />;
          })
        )}

        {/*
          Other players' carets. In wrap mode this lives inside the content so
          the scroll carries them along; in slide mode it overlays the viewport.
        */}
        <div
          ref={cursorLayerRef}
          className={
            isWrap ? "mp-text-cursor-layer" : "absolute inset-0 pointer-events-none"
          }
          aria-hidden="true"
        />
      </div>
    </div>
  );

  return (
    <div className="mp-text-area" data-locked={locked} data-layout={layout} style={boxStyle}>
      {viewportNode}

      {/* Soft edges, so a line half-cut by the box reads as "more above/below". */}
      {isWrap && (
        <>
          <div className="mp-text-fade mp-text-fade--top" aria-hidden="true" />
          <div className="mp-text-fade mp-text-fade--bottom" aria-hidden="true" />
        </>
      )}

      {locked && <div className="mp-text-locked-note">Wait for the countdown…</div>}
    </div>
  );
}

/**
 * The whole text as one wrapped block.
 *
 * Memoised on the text alone, so it renders once per race and never on a
 * keystroke. Characters stay inline inside their word span — Urdu letters have
 * to remain joinable, so nothing here may become an inline-block or carry a
 * margin.
 */
const WrappedText = memo(function WrappedText({ text }: { text: string }) {
  const words: React.ReactNode[] = [];
  let word: React.ReactNode[] = [];

  const flush = (key: string) => {
    if (word.length === 0) return;
    words.push(<span key={key}>{word}</span>);
    word = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    word.push(
      <span key={i} data-char={i} data-state="pending" className="mp-char">
        {text[i]}
      </span>,
    );
    if (text[i] === " ") flush(`w${i}`);
  }
  flush("w-end");

  return <>{words}</>;
});

/**
 * One rendered line.
 *
 * Memoised on its character range, so a keystroke re-renders neither the word
 * list nor the other lines. Only used by the slide layout.
 */
const TextLine = memo(function TextLine({
  text,
  start,
  end,
}: {
  text: string;
  start: number;
  end: number;
}) {
  const chars: React.ReactNode[] = [];
  let word: React.ReactNode[] = [];

  for (let i = start; i < end; i += 1) {
    word.push(
      <span key={i} data-char={i} data-state="pending" className="mp-char">
        {text[i]}
      </span>,
    );
    if (text[i] === " " || i === end - 1) {
      chars.push(<span key={`w${start + chars.length}`}>{word}</span>);
      word = [];
    }
  }

  return <>{chars}</>;
});

export { WRAP_VISIBLE_LINES, FLASH_MS };