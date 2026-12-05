/**
 * Client-side typing engine.
 *
 * Mirrors the server's deterministic keystroke replay (see
 * backend/app/services/replay.py) so live metrics equal authoritative
 * metrics. Two error models are supported:
 *
 * - stopOnError = true  (strict): a wrong character blocks the cursor until it
 *   is corrected or backspaced. Errors occupy their position.
 * - stopOnError = false (permissive): the cursor always advances; every wrong
 *   keypress counts as an error.
 *
 * The engine stores the full keystroke log so the server can replay it.
 * Rendering performance is handled by subscribers + requestAnimationFrame
 * throttling; this class itself is pure and O(1) per keystroke.
 */

export type KeyKind = "c" | "b";

export interface EngineEvent {
  k: string;
  t: KeyKind;
  ms: number;
}

export interface EngineMetrics {
  rawWpm: number;
  adjustedWpm: number;
  accuracy: number;
  consistency: number;
  correct: number;
  incorrect: number;
  extra: number;
  errors: number;
  backspaces: number;
  missed: number;
  typedKeystrokes: number;
  /** Word total for this test (from the session), not the number typed. */
  totalWords: number;
  /** Words actually finished so far — the numerator of "x / y words". */
  completedWords: number;
  pos: number;
  combo: number;
  bestCombo: number;
}

export interface EngineSnapshot extends EngineMetrics {
  started: boolean;
  finished: boolean;
  elapsedMs: number;
  lastEventAt: number;
}

type Listener = () => void;

export class TypingEngine {
  readonly text: string;
  readonly stopOnError: boolean;

  private _pos = 0;
  private _correct = 0;
  private _incorrect = 0;
  private _extra = 0;
  private _backspaces = 0;
  private _errors = 0;
  private _wrong: Set<number> = new Set();
  private _started = false;
  private _finished = false;
  private _startedAt = 0;
  private _events: EngineEvent[] = [];
  private _listeners: Set<Listener> = new Set();
  private _wordCount: number | null = null;
  private _combo = 0;
  private _bestCombo = 0;

  constructor(text: string, options: { stopOnError?: boolean; wordCount?: number } = {}) {
    this.text = text;
    this.stopOnError = options.stopOnError ?? false;
    this._wordCount = options.wordCount ?? null;
  }

  subscribe(listener: Listener): () => void {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this._listeners) l();
  }

  get started(): boolean {
    return this._started;
  }

  get finished(): boolean {
    return this._finished;
  }

  get events(): EngineEvent[] {
    return this._events;
  }

  get elapsedMs(): number {
    return this.elapsedMsAt(performance.now());
  }

  /**
   * Elapsed time with an injectable clock.
   *
   * The engine is driven by `performance.now()` in the browser, but the
   * timestamp is a parameter everywhere it matters so the metrics stay
   * deterministic and testable.
   */
  elapsedMsAt(now: number): number {
    if (!this._started) return 0;
    // Once finished the clock must stop at the last recorded keystroke, so a
    // pause between finishing and rendering cannot inflate WPM.
    if (this._finished) return this._lastMs();
    return Math.max(0, now - this._startedAt);
  }

  private _lastMs(): number {
    return this._events.length ? this._events[this._events.length - 1].ms : 0;
  }

  /** Returns true if this keystroke started the timer. */
  handleKey(key: string, kind: KeyKind, now = performance.now()): void {
    if (this._finished) return;

    if (!this._started) {
      // The timer starts on the first valid (printable) keystroke.
      if (kind === "b") return;
      this._started = true;
      this._startedAt = now;
    }

    const ms = Math.max(0, Math.round(now - this._startedAt));
    const event: EngineEvent = { k: key, t: kind, ms };
    this._events.push(event);

    if (kind === "b") {
      if (this.stopOnError) {
        if (this._pos < this.text.length && this._wrong.has(this._pos)) {
          this._wrong.delete(this._pos);
          this._incorrect -= 1;
          this._backspaces += 1;
        } else if (this._pos > 0) {
          this._pos -= 1;
          this._wrong.delete(this._pos);
          this._backspaces += 1;
        } else {
          this._events.pop();
        }
      } else {
        if (this._pos > 0) {
          this._pos -= 1;
          this._wrong.delete(this._pos);
          this._backspaces += 1;
        } else {
          this._events.pop();
        }
      }
    } else {
      const char = this._normalizeKey(key);
      if (this._pos >= this.text.length) {
        this._extra += 1;
        this._combo = 0;
      } else if (char === this.text[this._pos]) {
        this._correct += 1;
        this._wrong.delete(this._pos);
        this._pos += 1;
        this._combo += 1;
        if (this._combo > this._bestCombo) this._bestCombo = this._combo;
      } else if (this.stopOnError) {
        if (!this._wrong.has(this._pos)) {
          this._wrong.add(this._pos);
          this._errors += 1;
          this._incorrect += 1;
        }
        this._combo = 0;
      } else {
        this._errors += 1;
        this._incorrect += 1;
        this._wrong.add(this._pos);
        this._pos += 1;
        this._combo = 0;
      }
    }

    if (this._events.length > 0 && this._events[this._events.length - 1].t !== "b") {
      if (this.text.length > 0 && this._pos >= this.text.length) {
        this._finished = true;
      }
    }

    this.emit();
  }

  private _normalizeKey(key: string): string {
    return key.length === 1 ? key : key[0] ?? "";
  }

  /** Character states used for rendering: "correct" | "incorrect" | "pending" */
  charState(index: number): "correct" | "incorrect" | "pending" | "current" {
    if (this._wrong.has(index)) return "incorrect";
    if (index < this._pos) return "correct";
    if (index === this._pos) return "current";
    return "pending";
  }

  /** Positions currently holding a wrong character. */
  wrongIndices(): ReadonlySet<number> {
    return this._wrong;
  }

  get extraChars(): string[] {
    return [];
  }

  finish(): void {
    if (this._finished) return;
    this._finished = true;
    this.emit();
  }

  /**
   * Consistency (0-100) across 5-second chunks, mirroring the server's
   * `compute_consistency` so live values match the final saved result.
   * Replayed from the keystroke log rather than tracked incrementally.
   */
  consistency(elapsedMs?: number): number {
    const total = elapsedMs ?? this.elapsedMs;
    if (total <= 0 || this._events.length === 0) return 100;

    const CHUNK = 5000;
    const counts = new Map<number, number>();
    let pos = 0;
    const wrong = new Set<number>();
    const len = this.text.length;

    for (const ev of this._events) {
      const bucket = Math.floor(ev.ms / CHUNK);
      if (ev.t === "b") {
        if (this.stopOnError && wrong.has(pos)) {
          wrong.delete(pos);
        } else if (pos > 0) {
          pos -= 1;
        }
        continue;
      }
      const char = ev.k.length === 1 ? ev.k : ev.k[0] ?? "";
      if (pos >= len) {
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
        continue;
      }
      if (char === this.text[pos]) {
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
        pos += 1;
      } else if (this.stopOnError) {
        if (!wrong.has(pos)) {
          wrong.add(pos);
          counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
        }
      } else {
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
        pos += 1;
      }
    }

    const speeds = Array.from(counts.values())
      .filter((c) => c > 0)
      .map((c) => c / 5 / (CHUNK / 60000));
    if (speeds.length < 2) return 100;

    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    if (mean <= 0) return 100;
    const variance =
      speeds.reduce((acc, s) => acc + (s - mean) ** 2, 0) / (speeds.length - 1);
    const sd = Math.sqrt(variance);
    return round(Math.max(0, Math.min(100, (1 - sd / mean) * 100)));
  }

  metrics(elapsedMs?: number): EngineMetrics {
    const minutes = Math.max(elapsedMs ?? this.elapsedMs, 1) / 60000;
    const keystrokes = this._correct + this._incorrect + this._extra;
    const rawWpm = keystrokes / 5 / minutes;
    const adjustedWpm = this._correct / 5 / minutes;
    const denom = this._correct + this._incorrect;
    const accuracy = denom > 0 ? (this._correct / denom) * 100 : 0;

    const completedWords = this._countWords(this.text, this._pos);

    return {
      rawWpm: round(rawWpm),
      adjustedWpm: round(adjustedWpm),
      accuracy: round(accuracy),
      consistency: this.consistency(),
      correct: this._correct,
      incorrect: this._incorrect,
      extra: this._extra,
      errors: this._errors,
      backspaces: this._backspaces,
      missed: Math.max(0, this.text.length - this._pos),
      typedKeystrokes: keystrokes,
      totalWords: this._wordCount ?? completedWords,
      completedWords,
      pos: this._pos,
      combo: this._combo,
      bestCombo: this._bestCombo,
    };
  }

  private _countWords(text: string, pos: number): number {
    if (pos >= text.length) return text.split(" ").length;
    let words = 0;
    for (let i = 0; i < pos; i++) {
      if (text[i] === " ") words++;
    }
    if (words === 0 && pos > 0) words = 1;
    return words;
  }

  snapshot(now = performance.now()): EngineSnapshot {
    const elapsedMs = this.elapsedMsAt(now);
    return {
      ...this.metrics(elapsedMs),
      started: this._started,
      finished: this._finished,
      elapsedMs,
      lastEventAt: this._lastMs(),
    };
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
