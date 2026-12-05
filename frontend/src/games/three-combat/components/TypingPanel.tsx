import { useEffect, useRef } from "react";
import type { GameState } from "../types";

/**
 * The typing panel.
 *
 * One panel, below the 3D stage rather than over it. It carries the whole
 * paragraph, a per-character verdict, a progress bar, and the three numbers
 * that matter — live speed, accuracy, and hostiles remaining — so nothing has
 * to float over the fight to be read.
 *
 * A wrong character is marked red and stays marked. The old build coloured
 * everything before the cursor as "correct" no matter what was typed, which made
 * the one piece of feedback that mattered impossible to act on.
 */
interface TypingPanelProps {
  state: GameState;
  enemiesRemaining: number;
  onKey: (key: string) => void;
}

export function TypingPanel({ state, enemiesRemaining, onKey }: TypingPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.phase === "playing") inputRef.current?.focus();
  }, [state.phase]);

  /* Keep the caret in view without yanking the whole page. */
  useEffect(() => {
    const scroller = scrollerRef.current;
    const cursor = scroller?.querySelector<HTMLElement>(".dc-char-current");
    if (!scroller || !cursor) return;
    const left = cursor.offsetLeft;
    const right = left + cursor.offsetWidth;
    if (left < scroller.scrollLeft + 24 || right > scroller.scrollLeft + scroller.clientWidth - 24) {
      scroller.scrollTo({ left: Math.max(0, left - scroller.clientWidth * 0.35) });
    }
  }, [state.typingPos]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Tab" || e.key === "Escape") return;
    if (e.key === "Backspace") {
      /* The cursor does not rewind: a mistake is a mistake. */
      e.preventDefault();
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      onKey(e.key);
    }
  };

  const progress =
    state.paragraph.length > 0 ? Math.round((state.typingPos / state.paragraph.length) * 100) : 0;
  const finished = state.paragraphComplete;

  return (
    <section className="dc-typing" aria-label="Typing panel">
      <div className="dc-typing-head">
        <div className="dc-typing-head-left">
          <span className="dc-hud-label">
            {finished ? "Paragraph complete — clear the field" : "Paragraph"}
          </span>
          <span className="dc-typing-progress-value">{progress}%</span>
          {/* In the panel's own flow, not floating up over the battlefield. */}
          {state.combo >= 5 && <span className="dc-combo">{state.combo} in a row</span>}
        </div>
        <div className="dc-typing-metrics">
          <Metric label="WPM" value={String(state.liveWpm)} />
          <Metric label="Acc" value={`${state.accuracy}%`} />
          <Metric
            label="Left"
            value={String(enemiesRemaining)}
            tone={enemiesRemaining > 0 ? "warn" : "ok"}
          />
        </div>
      </div>

      <div className="dc-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Paragraph progress">
        <span className="dc-progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="dc-typing-body">
        <div className="dc-typing-text" ref={scrollerRef}>
          {state.paragraph.split("").map((char, i) => {
            let cls = "dc-char";
            if (i === state.typingPos) cls += " dc-char-current";
            else if (state.typedMarks[i] === true) cls += " dc-char-ok";
            else if (state.typedMarks[i] === false) cls += " dc-char-bad";
            return (
              /*
               * `data-char` carries the *real* character. The visible text swaps a
               * space for U+00A0 so the run of spaces collapses instead of
               * wrapping, which means `textContent` is not a faithful copy of
               * what the player has to type — and a test that reads it back
               * would type a no-break space and be marked wrong for it.
               */
              <span key={i} className={cls} data-char={char}>
                {char === " " ? "\u00A0" : char}
              </span>
            );
          })}
        </div>
        <span className="dc-caret" aria-hidden="true" />
      </div>

      <input
        ref={inputRef}
        type="text"
        className="dc-sr-input"
        onKeyDown={handleKeyDown}
        aria-label="Type the paragraph"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <div className="dc-metric" data-tone={tone}>
      <span className="dc-hud-label">{label}</span>
      <span className="dc-metric-value">{value}</span>
    </div>
  );
}