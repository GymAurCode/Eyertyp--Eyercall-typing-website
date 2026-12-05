/**
 * Typing Bubble Trouble — the rules.
 *
 * This is the original game, lifted out of its single HTML document and split
 * into two halves:
 *
 *   - `engine.ts` (this file) owns the *rules*: which bubble is targeted, what
 *     a keystroke does, where the bubbles are, how the score and the lives
 *     move, when the practice turns into the real game.
 *   - `renderer.ts` owns the *picture*.
 *
 * Nothing here touches the DOM, which is what makes the whole rule set
 * testable without a canvas — see `__tests__/bubbleTrouble.test.ts`.
 *
 * The physics, the scoring, the word tables, the timings and the constants are
 * the original's, unchanged. What has been repaired are the things that only
 * misbehave once the game is embedded in a page rather than standing alone:
 *
 *   1. `pop()` used `bubbles.splice(bubbles.indexOf(b), 1)`. `indexOf` returns
 *      -1 for a bubble that is not in the list, and `splice(-1, 1)` removes the
 *      *last* bubble in the array. It now checks first and does nothing.
 *   2. The targeted bubble could be removed from the play area while the
 *      player was still typing it — a chain in flight pops it, and a
 *      collision respawns the level. The target is now cleared whenever the
 *      bubble it points at leaves the field.
 *   3. `update()` kept running its tail after the last life was lost, so the
 *      game could advance a level in the same frame it ended. It stops at the
 *      game-over.
 *   4. Restarting did not clear the transient visual state (the white flash,
 *      the frame counter). It does now.
 */

import {
  BUBBLE_COLORS,
  BUBBLE_SIZES,
  type Bubble,
  type EngineSnapshot,
  type FloatingText,
  type GamePhase,
  type Rope,
} from "./types";
import { TUTORIAL, WORDS } from "./words";

/** The logical play area. The canvas is scaled to fit; this never changes. */
export const PLAY_WIDTH = 900;
export const PLAY_HEIGHT = 520;

/** The ground the bubbles bounce off and the player stands on. */
export const FLOOR = PLAY_HEIGHT - 8;

/** Gravity. */
export const GRAVITY = 0.35;

/** The score at which the slow practice turns into the real game. */
export const PRACTICE_LIMIT = 1000;

/** What a wrong key costs. */
export const WRONG_KEY_PENALTY = 15;

/** How long the chain takes to cross the screen, in frames. */
const ROPE_SPEED = 14;

/** How far the chain starts from the floor. */
const ROPE_START = FLOOR - 40;

/** The ceiling: bubbles bounce off it, and so does the chain. */
const CEILING = 14;

/** The player's hitbox, as a box standing on the floor. */
const PLAYER_HALF_WIDTH = 14;
const PLAYER_HEIGHT = 50;

/** How many frames of invincibility a collision buys. */
const INVINCIBILITY_FRAMES = 100;

/** How long the "REAL GAME START!" banner stays up, in frames. */
const BANNER_FRAMES = 200;

/** How long the white flash of a wrong key lasts, in frames. */
const FLASH_FRAMES = 10;

/** How long a floating number lives, in frames. */
const FLOAT_FRAMES = 50;

export class BubbleTroubleEngine {
  phase: GamePhase = "menu";

  bubbles: Bubble[] = [];
  player = { x: PLAY_WIDTH / 2 };
  rope: Rope | null = null;
  target: Bubble | null = null;

  score = 0;
  lives = 3;
  level = 1;

  /** True once the score has reached `PRACTICE_LIMIT`. */
  real = false;

  /** Frames of invincibility left. */
  inv = 0;
  /** Frames of white flash left. */
  flash = 0;
  /** Frames since the game started; used for the invincibility blink. */
  frame = 0;
  /** Frames of the "REAL GAME START!" banner left. */
  banner = 0;
  /** Score numbers drifting upwards. */
  floats: FloatingText[] = [];

  /** Which tutorial card is showing, 0-based. */
  tutorialStep = 0;

  private listeners = new Set<(s: EngineSnapshot) => void>();
  private lastKey = "";

  /* ── Subscription ──────────────────────────────────────────────── */

  /**
   * Listen for changes the React layer cares about.
   *
   * The listener is only called when something it can actually see has
   * changed: the canvas is redrawn every frame from the engine's live
   * objects, so re-rendering React on every frame would be waste.
   */
  subscribe(fn: (s: EngineSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  snapshot(): EngineSnapshot {
    return {
      phase: this.phase,
      score: this.score,
      lives: this.lives,
      level: this.level,
      real: this.real,
      tutorialStep: this.tutorialStep,
    };
  }

  private notify(): void {
    const s = this.snapshot();
    const key = `${s.phase}|${s.score}|${s.lives}|${s.level}|${s.real}|${s.tutorialStep}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    for (const fn of this.listeners) fn(s);
  }

  /* ── Flow ───────────────────────────────────────────────────────── */

  /**
   * The overlay's single button: whatever the overlay says, this advances.
   *
   * `menu` → the first tutorial card; each tutorial card → the next one, and
   * the fourth → the game; `pause` → back to play; `over` → a new game.
   */
  advance(): void {
    switch (this.phase) {
      case "menu":
        this.phase = "tutorial";
        this.tutorialStep = 0;
        this.notify();
        return;

      case "tutorial":
        this.tutorialStep += 1;
        if (this.tutorialStep < TUTORIAL.length) {
          this.notify();
          return;
        }
        this.reset();
        return;

      case "pause":
        this.phase = "play";
        this.notify();
        return;

      case "over":
        this.reset();
        return;

      case "play":
        /* Nothing to advance: the overlay is not up. */
        return;
    }
  }

  /** Pause a game in progress. */
  pause(): void {
    if (this.phase !== "play") return;
    this.phase = "pause";
    this.notify();
  }

  /** Resume a paused game. */
  resume(): void {
    if (this.phase !== "pause") return;
    this.phase = "play";
    this.notify();
  }

  /**
   * Start a fresh game.
   *
   * Everything the previous run touched is cleared: the score, the lives, the
   * level, the practice flag, the banner, the floating numbers, the white
   * flash, the invincibility and the player's position.
   */
  reset(): void {
    this.banner = 0;
    this.real = false;
    this.floats = [];
    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.player = { x: PLAY_WIDTH / 2 };
    this.inv = 0;
    this.flash = 0;
    this.frame = 0;
    this.target = null;
    this.rope = null;
    this.spawnLevel();
    this.phase = "play";
    this.notify();
  }

  /* ── Words ──────────────────────────────────────────────────────── */

  /**
   * Pick a word of a given length.
   *
   * Words whose first letter is already on screen are avoided, so two bubbles
   * never compete for the same keypress. When the list runs dry the whole
   * list is used again.
   */
  private pickWord(len: number): string {
    const used = this.bubbles.map((b) => b.word[0]);
    const fresh = WORDS[len].filter((w) => !used.includes(w[0]));
    const pool = fresh.length ? fresh : WORDS[len];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ── The field ──────────────────────────────────────────────────── */

  /** Create a bubble and put it on the field. */
  private mk(
    size: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
    color?: number,
  ): Bubble {
    const spec = BUBBLE_SIZES[size];
    const bubble: Bubble = {
      size,
      r: spec.r,
      x,
      y,
      vx,
      vy,
      word: "",
      typed: 0,
      color: color ?? Math.floor(Math.random() * BUBBLE_COLORS.length),
    };
    bubble.word = this.pickWord(spec.len);
    this.bubbles.push(bubble);
    return bubble;
  }

  /**
   * Lay out a level.
   *
   * The practice runs one bubble at a time. The real game adds one every 1,500
   * points, up to five, and alternates their sizes.
   */
  spawnLevel(): void {
    this.bubbles = [];
    this.target = null;
    this.rope = null;

    const n = !this.real
      ? 1
      : Math.min(
          2 + Math.floor(Math.max(0, this.score - PRACTICE_LIMIT) / 1500),
          5,
        );

    for (let i = 0; i < n; i++) {
      this.mk(
        !this.real ? (this.level > 1 ? 2 : 1) : i % 2 ? 1 : 2,
        80 + i * (740 / n) + Math.random() * 30,
        120,
        (i % 2 ? -1 : 1) * (1.3 + Math.min(this.level, 6) * 0.04),
        0,
      );
    }
  }

  /* ── Typing ─────────────────────────────────────────────────────── */

  /**
   * A letter was typed.
   *
   * With no target, the letter picks the bubble whose word starts with it —
   * the lowest one, so the bubble nearest the player is the one that locks
   * on. With a target, the letter has to be the next letter of that bubble's
   * word. Anything else costs 15 points.
   */
  handleKey(key: string): void {
    if (this.phase !== "play") return;

    const k = key.toLowerCase();
    if (!/^[a-z]$/.test(k)) return;

    /*
     * The target can vanish under the player's fingers: a chain already in
     * flight pops the bubble, and a collision respawns the whole level. A
     * target that is no longer on the field is not a target any more.
     */
    if (this.target && !this.bubbles.includes(this.target)) {
      this.target = null;
    }

    if (!this.target) {
      let best: Bubble | null = null;
      for (const b of this.bubbles) {
        if (b.word[0] === k && (!best || b.y > best.y)) best = b;
      }
      if (best) {
        this.target = best;
        best.typed = 1;
      } else {
        this.miss();
      }
    } else if (k === this.target.word[this.target.typed]) {
      this.target.typed += 1;
    } else {
      this.miss();
    }

    if (this.target && this.target.typed >= this.target.word.length) {
      this.fire(this.target);
      this.target = null;
    }

    this.notify();
  }

  /** A wrong key: a white flash, and 15 points gone. */
  private miss(): void {
    this.flash = FLASH_FRAMES;
    if (this.score > 0) {
      this.score = Math.max(0, this.score - WRONG_KEY_PENALTY);
      this.floats.push({
        x: this.player.x,
        y: FLOOR - 90,
        t: 0,
        s: `-${WRONG_KEY_PENALTY}`,
        c: "#FFFFFF",
      });
    }
  }

  /** The word is finished: throw the chain. */
  private fire(b: Bubble): void {
    this.player.x = b.x;
    this.rope = { x: b.x, top: ROPE_START };
  }

  /**
   * A bubble has been popped.
   *
   * It scores, and — unless it is the smallest — it splits into two smaller
   * ones. Popping the last bubble on the field is what ends a level.
   */
  pop(b: Bubble): void {
    const index = this.bubbles.indexOf(b);
    /* A bubble that is not on the field cannot be popped. */
    if (index === -1) return;
    this.bubbles.splice(index, 1);

    /* The bubble that was being typed is gone; so is the target. */
    if (this.target === b) this.target = null;

    const points = BUBBLE_SIZES[b.size].pts * this.level;
    this.score += points;
    this.floats.push({ x: b.x, y: b.y, t: 0, s: `+${points}`, c: "#DBDBDB" });

    /* A thousand points and the slow practice is over. */
    if (!this.real && this.score >= PRACTICE_LIMIT) {
      this.real = true;
      this.banner = BANNER_FRAMES;
    }

    if (b.size > 0) {
      /*
       * The two halves are never the same colour: a bubble that splits into
       * two of one colour reads as one bubble that got bigger.
       */
      const first = this.mk(b.size - 1, b.x - 6, b.y, -2, -5);
      this.mk(
        b.size - 1,
        b.x + 6,
        b.y,
        2,
        -5,
        (first.color + 1 + Math.floor(Math.random() * (BUBBLE_COLORS.length - 1))) %
          BUBBLE_COLORS.length,
      );
    }

    this.notify();
  }

  /* ── The loop ───────────────────────────────────────────────────── */

  /**
   * How fast the world moves.
   *
   * The practice is deliberately slow. The real game speeds up as the score
   * climbs, up to a little under twice the practice speed.
   */
  speed(): number {
    if (!this.real) return 0.5;
    return (
      0.6 + Math.min(0.35, Math.max(0, this.score - PRACTICE_LIMIT) / 8000)
    );
  }

  /**
   * One frame of the game.
   *
   * Only a game in progress moves. A paused game and a finished game are
   * frozen, which is what makes the pause and the game-over screen mean
   * something.
   */
  update(): void {
    if (this.phase !== "play") return;

    this.frame += 1;
    if (this.banner > 0) this.banner -= 1;
    this.floats = this.floats.filter((f) => f.t++ < FLOAT_FRAMES);
    const dt = this.speed();
    if (this.flash > 0) this.flash -= 1;
    if (this.inv > 0) this.inv -= 1;

    for (const b of this.bubbles) {
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x - b.r < 0) {
        b.x = b.r;
        b.vx = Math.abs(b.vx);
      }
      if (b.x + b.r > PLAY_WIDTH) {
        b.x = PLAY_WIDTH - b.r;
        b.vx = -Math.abs(b.vx);
      }
      if (b.y + b.r > FLOOR) {
        b.y = FLOOR - b.r;
        b.vy = -Math.sqrt(2 * GRAVITY * BUBBLE_SIZES[b.size].h);
      }
      if (b.y - b.r < CEILING) {
        b.y = CEILING + b.r;
        b.vy = Math.abs(b.vy) * 0.5;
      }
    }

    /* The chain climbs. The first bubble it touches is popped. */
    if (this.rope) {
      const rope = this.rope;
      rope.top -= ROPE_SPEED;
      const hit = this.bubbles.find(
        (b) => Math.abs(b.x - rope.x) < b.r && b.y + b.r > rope.top,
      );
      if (hit) {
        this.pop(hit);
        this.rope = null;
      } else if (rope.top < CEILING) {
        this.rope = null;
      }
    }

    /* A bubble that touches the player costs a life. */
    if (!this.inv) {
      for (const b of this.bubbles) {
        const cx = Math.max(
          this.player.x - PLAYER_HALF_WIDTH,
          Math.min(b.x, this.player.x + PLAYER_HALF_WIDTH),
        );
        const cy = Math.max(FLOOR - PLAYER_HEIGHT, Math.min(b.y, FLOOR));
        if ((b.x - cx) ** 2 + (b.y - cy) ** 2 < b.r * b.r) {
          this.lives -= 1;
          this.inv = INVINCIBILITY_FRAMES;
          if (this.lives <= 0) {
            this.phase = "over";
            this.notify();
            return;
          }
          this.spawnLevel();
          break;
        }
      }
    }

    /* An empty field is a finished level. */
    if (this.phase === "play" && !this.bubbles.length) {
      this.level += 1;
      this.spawnLevel();
    }

    this.notify();
  }
}
