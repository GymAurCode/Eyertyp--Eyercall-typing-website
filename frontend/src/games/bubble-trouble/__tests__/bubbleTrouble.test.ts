/**
 * The rules of Typing Bubble Trouble, tested without a browser.
 *
 * These cover the things that are easy to break and invisible in a screenshot:
 *
 *   1. THE TUTORIAL HAS FOUR CARDS, and the fifth press starts the game.
 *   2. THE FIRST LETTER PICKS THE TARGET, and the rest of the word fires the
 *      chain, which pops the bubble.
 *   3. A POPPED BUBBLE SPLITS IN TWO, one size down, and the smallest one
 *      does not split at all.
 *   4. A WRONG KEY COSTS 15 POINTS, and the score never goes below zero.
 *   5. THE THREE LIVES, THE COLLISIONS AND THE LEVELS.
 *   6. THE PRACTICE TURNS INTO THE REAL GAME AT 1,000 POINTS.
 *   7. PAUSE, RESUME, GAME OVER AND RESTART.
 *   8. A TARGET WHOSE BUBBLE HAS LEFT THE FIELD IS NOT A TARGET ANY MORE.
 *
 * Everything runs on the engine alone — no canvas, no DOM — which is the
 * point of having split the rules out of the renderer in the first place.
 */

import { describe, expect, it } from "vitest";
import {
  BubbleTroubleEngine,
  FLOOR,
  PLAY_HEIGHT,
  PLAY_WIDTH,
  PRACTICE_LIMIT,
  WRONG_KEY_PENALTY,
} from "../engine";
import { TUTORIAL } from "../words";
import { BUBBLE_COLORS, BUBBLE_SIZES } from "../types";
import type { Bubble } from "../types";

/**
 * A letter the game will not accept.
 *
 * It must not start any bubble on the field, and it must not be the next
 * letter of the bubble that is being typed — otherwise the game would take it
 * as correct.
 */
function wrongLetter(engine: BubbleTroubleEngine): string {
  const starts = new Set(engine.bubbles.map((b) => b.word[0]));
  const expected = engine.target ? engine.target.word[engine.target.typed] : "";
  const letter = "abcdefghijklmnopqrstuvwxyz"
    .split("")
    .find((l) => !starts.has(l) && l !== expected);
  if (!letter) throw new Error("every letter is in use");
  return letter;
}

/** A game that is already past the menu and the tutorial. */
function started(): BubbleTroubleEngine {
  const engine = new BubbleTroubleEngine();
  engine.advance(); // menu → tutorial, card 1
  engine.advance(); // card 2
  engine.advance(); // card 3
  engine.advance(); // card 4
  engine.advance(); // → play
  return engine;
}

/**
 * Type a bubble's word and let the chain land.
 *
 * The chain, not the keystroke, is what pops the bubble — so the test waits
 * for the chain to finish, exactly as the game does.
 *
 * The bubble is stopped from drifting sideways first. The chain flies straight
 * up from where the bubble was, and a bubble that slides out from under it is
 * missed — which is the game's own behaviour, but it is not what these tests
 * are about.
 */
function popBubble(engine: BubbleTroubleEngine, bubble: Bubble): void {
  bubble.vx = 0;

  const word = bubble.word;
  engine.handleKey(word[0]);
  for (let i = 1; i < word.length; i++) engine.handleKey(word[i]);

  let guard = 0;
  while (engine.rope && guard++ < 2000) engine.update();
}

/** Run the game on for a number of frames. */
function frames(engine: BubbleTroubleEngine, count: number): void {
  for (let i = 0; i < count; i++) engine.update();
}

/** Drop a bubble straight onto the player. */
function collide(engine: BubbleTroubleEngine): void {
  const bubble = engine.bubbles[0];
  if (!bubble) return;
  bubble.x = engine.player.x;
  bubble.y = FLOOR - bubble.r;
  engine.update();
}

/* ── The tutorial ────────────────────────────────────────────────── */

describe("the tutorial", () => {
  it("has four cards", () => {
    expect(TUTORIAL).toHaveLength(4);
    expect(TUTORIAL.every(([title, body]) => title && body)).toBe(true);
  });

  it("walks through all four cards and then starts the game", () => {
    const engine = new BubbleTroubleEngine();
    expect(engine.phase).toBe("menu");

    engine.advance();
    expect(engine.phase).toBe("tutorial");
    expect(engine.tutorialStep).toBe(0);

    engine.advance();
    expect(engine.tutorialStep).toBe(1);
    engine.advance();
    expect(engine.tutorialStep).toBe(2);
    engine.advance();
    expect(engine.tutorialStep).toBe(3);

    engine.advance();
    expect(engine.phase).toBe("play");
    expect(engine.score).toBe(0);
    expect(engine.lives).toBe(3);
    expect(engine.level).toBe(1);
  });

  it("does not start the game early", () => {
    const engine = new BubbleTroubleEngine();
    engine.advance();
    engine.advance();
    expect(engine.phase).toBe("tutorial");
    expect(engine.bubbles).toHaveLength(0);
  });
});

/* ── Typing and the chain ────────────────────────────────────────── */

describe("typing", () => {
  it("locks on to the bubble whose word starts with the letter", () => {
    const engine = started();
    const bubble = engine.bubbles[0];

    engine.handleKey(bubble.word[0]);

    expect(engine.target).toBe(bubble);
    expect(bubble.typed).toBe(1);
  });

  it("fires the chain when the word is finished", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    const word = bubble.word;

    engine.handleKey(word[0]);
    for (let i = 1; i < word.length; i++) engine.handleKey(word[i]);

    expect(engine.target).toBeNull();
    expect(engine.rope).not.toBeNull();
    /* The player steps under the bubble it is aiming at. */
    expect(engine.rope?.x).toBeCloseTo(bubble.x, 5);
  });

  it("pops the bubble the chain reaches, and scores for it", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    const expected = BUBBLE_SIZES[bubble.size].pts * engine.level;

    popBubble(engine, bubble);

    expect(engine.rope).toBeNull();
    expect(engine.score).toBe(expected);
  });

  it("splits a popped bubble into two smaller ones", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    expect(bubble.size).toBe(1);

    popBubble(engine, bubble);

    expect(engine.bubbles).toHaveLength(2);
    for (const child of engine.bubbles) {
      expect(child.size).toBe(bubble.size - 1);
      expect(child.word).toHaveLength(BUBBLE_SIZES[child.size].len);
    }
  });

  it("does not split the smallest bubble", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    popBubble(engine, bubble);

    const small = engine.bubbles[0];
    expect(small.size).toBe(0);

    popBubble(engine, small);

    expect(engine.bubbles).toHaveLength(1);
  });

  it("ignores keys that are not letters", () => {
    const engine = started();
    const before = engine.score;

    engine.handleKey("1");
    engine.handleKey(" ");
    engine.handleKey("Shift");
    engine.handleKey("ArrowLeft");

    expect(engine.target).toBeNull();
    expect(engine.score).toBe(before);
  });

  it("ignores letters before the game has started", () => {
    const engine = new BubbleTroubleEngine();
    engine.handleKey("c");
    expect(engine.target).toBeNull();
    expect(engine.phase).toBe("menu");
  });
});

/* ── Wrong keys ──────────────────────────────────────────────────── */

describe("a wrong key", () => {
  it("costs 15 points", () => {
    const engine = started();
    popBubble(engine, engine.bubbles[0]);
    const before = engine.score;
    expect(before).toBeGreaterThan(0);

    engine.handleKey(wrongLetter(engine));

    expect(engine.score).toBe(before - WRONG_KEY_PENALTY);
    expect(engine.flash).toBe(10);
  });

  it("never takes the score below zero", () => {
    const engine = started();
    engine.score = 5;

    engine.handleKey(wrongLetter(engine));

    expect(engine.score).toBe(0);
  });

  it("costs nothing when there is nothing to lose", () => {
    const engine = started();
    expect(engine.score).toBe(0);

    engine.handleKey(wrongLetter(engine));

    expect(engine.score).toBe(0);
    expect(engine.flash).toBe(10);
  });

  it("does not move the target on", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    engine.handleKey(bubble.word[0]);
    expect(engine.target).toBe(bubble);

    engine.handleKey(wrongLetter(engine));

    expect(engine.target).toBe(bubble);
    expect(bubble.typed).toBe(1);
  });
});

/* ── Lives, collisions and levels ────────────────────────────────── */

describe("lives and collisions", () => {
  it("loses a life when a bubble touches the player", () => {
    const engine = started();
    expect(engine.lives).toBe(3);

    collide(engine);

    expect(engine.lives).toBe(2);
    expect(engine.inv).toBeGreaterThan(0);
  });

  it("is invulnerable for a while after a collision", () => {
    const engine = started();
    collide(engine);
    expect(engine.lives).toBe(2);

    /* The next bubble cannot hurt the player yet. */
    collide(engine);
    expect(engine.lives).toBe(2);
  });

  it("ends the game when the last life is gone", () => {
    const engine = started();

    collide(engine);
    expect(engine.phase).toBe("play");

    engine.inv = 0;
    collide(engine);
    expect(engine.lives).toBe(1);
    expect(engine.phase).toBe("play");

    engine.inv = 0;
    collide(engine);
    expect(engine.lives).toBe(0);
    expect(engine.phase).toBe("over");
  });

  it("does not keep playing after the game is over", () => {
    const engine = started();
    engine.inv = 0;
    collide(engine);
    engine.inv = 0;
    collide(engine);
    engine.inv = 0;
    collide(engine);
    expect(engine.phase).toBe("over");

    const score = engine.score;
    const level = engine.level;
    const bubbles = engine.bubbles.length;

    frames(engine, 120);

    expect(engine.score).toBe(score);
    expect(engine.level).toBe(level);
    expect(engine.bubbles).toHaveLength(bubbles);
  });
});

describe("levels", () => {
  it("starts on level 1 with one bubble", () => {
    const engine = started();
    expect(engine.level).toBe(1);
    expect(engine.bubbles).toHaveLength(1);
  });

  it("goes up a level when the field is cleared", () => {
    const engine = started();
    expect(engine.level).toBe(1);

    /* The bubble on the field, and the two it splits into. */
    popBubble(engine, engine.bubbles[0]);
    expect(engine.bubbles).toHaveLength(2);
    expect(engine.level).toBe(1);

    popBubble(engine, engine.bubbles[0]);
    popBubble(engine, engine.bubbles[0]);

    expect(engine.level).toBe(2);
    expect(engine.bubbles).toHaveLength(1);
    /* Level 2 puts the bigger bubble on the field. */
    expect(engine.bubbles[0].size).toBe(2);
  });
});

/* ── Practice and the real game ─────────────────────────────────── */

describe("practice and the real game", () => {
  it("is slow to begin with", () => {
    const engine = started();
    expect(engine.real).toBe(false);
    expect(engine.speed()).toBe(0.5);
  });

  it("turns into the real game at 1,000 points", () => {
    const engine = started();
    engine.score = PRACTICE_LIMIT - 10;
    expect(engine.real).toBe(false);

    popBubble(engine, engine.bubbles[0]);

    expect(engine.score).toBeGreaterThanOrEqual(PRACTICE_LIMIT);
    expect(engine.real).toBe(true);
    expect(engine.banner).toBeGreaterThan(0);
  });

  it("speeds up once the real game starts", () => {
    const engine = started();
    engine.real = true;
    engine.score = PRACTICE_LIMIT;
    expect(engine.speed()).toBeGreaterThan(0.5);

    engine.score = 9000;
    expect(engine.speed()).toBeCloseTo(0.95, 5);
  });

  it("puts more bubbles on the field in the real game", () => {
    const engine = started();
    engine.real = true;
    engine.score = PRACTICE_LIMIT + 1500;

    engine.spawnLevel();

    /* Two to start with, plus one more for every 1,500 points. */
    expect(engine.bubbles).toHaveLength(3);
  });

  it("never puts more than five bubbles on the field", () => {
    const engine = started();
    engine.real = true;
    engine.score = 100_000;

    engine.spawnLevel();

    expect(engine.bubbles).toHaveLength(5);
  });
});

/* ── Pause, resume, restart ──────────────────────────────────────── */

describe("pause and resume", () => {
  it("freezes the game while paused", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    const y = bubble.y;

    engine.pause();
    expect(engine.phase).toBe("pause");

    frames(engine, 60);

    expect(bubble.y).toBe(y);
  });

  it("resumes where it left off", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    const y = bubble.y;

    engine.pause();
    frames(engine, 60);
    engine.resume();
    frames(engine, 1);

    expect(engine.phase).toBe("play");
    expect(bubble.y).not.toBe(y);
  });

  it("does not pause a game that is not running", () => {
    const engine = new BubbleTroubleEngine();
    engine.pause();
    expect(engine.phase).toBe("menu");
  });
});

describe("restarting", () => {
  it("starts a new game from the game-over screen", () => {
    const engine = started();
    engine.score = 500;
    engine.level = 4;
    engine.lives = 1;
    engine.real = true;
    engine.phase = "over";

    engine.advance();

    expect(engine.phase).toBe("play");
    expect(engine.score).toBe(0);
    expect(engine.lives).toBe(3);
    expect(engine.level).toBe(1);
    expect(engine.real).toBe(false);
    expect(engine.banner).toBe(0);
    expect(engine.floats).toHaveLength(0);
    expect(engine.bubbles).toHaveLength(1);
  });

  it("puts the player back in the middle", () => {
    const engine = started();
    engine.player.x = 12;
    engine.phase = "over";

    engine.advance();

    expect(engine.player.x).toBe(PLAY_WIDTH / 2);
  });

  it("clears the target and the chain", () => {
    const engine = started();
    engine.handleKey(engine.bubbles[0].word[0]);
    engine.phase = "over";

    engine.advance();

    expect(engine.target).toBeNull();
    expect(engine.rope).toBeNull();
  });
});

/* ── The target that outlives its bubble ─────────────────────────── */

describe("a target whose bubble has gone", () => {
  it("is dropped rather than used", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    engine.handleKey(bubble.word[0]);
    expect(engine.target).toBe(bubble);

    /* The bubble leaves the field — a chain in flight popped it. */
    engine.bubbles.splice(engine.bubbles.indexOf(bubble), 1);

    expect(() => engine.handleKey("q")).not.toThrow();
    expect(engine.target).toBeNull();
  });

  it("does not let a stale target pop a bubble that is not there", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    const word = bubble.word;

    engine.handleKey(word[0]);
    engine.bubbles.splice(engine.bubbles.indexOf(bubble), 1);

    /* The rest of the word arrives after the bubble has gone. */
    for (let i = 1; i < word.length; i++) engine.handleKey(word[i]);

    expect(engine.bubbles).toHaveLength(0);
    expect(engine.rope).toBeNull();
  });

  it("never removes a bubble that was not popped", () => {
    const engine = started();
    engine.real = true;
    engine.score = PRACTICE_LIMIT + 1500;
    engine.spawnLevel();
    expect(engine.bubbles).toHaveLength(3);

    /* The bubble leaves the field without being popped. */
    const gone = engine.bubbles[0];
    engine.bubbles.splice(engine.bubbles.indexOf(gone), 1);
    expect(engine.bubbles).toHaveLength(2);
    const score = engine.score;

    /* Popping it now must not take a bubble that is still on the field. */
    engine.pop(gone);

    expect(engine.bubbles).toHaveLength(2);
    expect(engine.score).toBe(score);
  });

  it("keeps the bubbles that are left when a bubble is popped", () => {
    const engine = started();
    engine.real = true;
    engine.score = PRACTICE_LIMIT + 1500;
    engine.spawnLevel();
    expect(engine.bubbles).toHaveLength(3);

    const popped = engine.bubbles[0];
    engine.pop(popped);

    expect(engine.bubbles).toHaveLength(4);
    expect(engine.bubbles).not.toContain(popped);
  });
});

/* ── The colours ─────────────────────────────────────────────────── */

describe("the colours", () => {
  it("paints every bubble in one of the palette's colours", () => {
    const engine = started();
    for (const bubble of engine.bubbles) {
      expect(bubble.color).toBeGreaterThanOrEqual(0);
      expect(bubble.color).toBeLessThan(BUBBLE_COLORS.length);
    }
  });

  it("gives the two halves of a split different colours", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    popBubble(engine, bubble);

    expect(engine.bubbles).toHaveLength(2);
    expect(engine.bubbles[0].color).not.toBe(engine.bubbles[1].color);
  });

  it("never paints a bubble the target highlight colour", () => {
    /* The target's ring and letters are #DBDBDB; a bubble of that colour
       would make the target ambiguous. */
    for (const color of BUBBLE_COLORS) {
      expect(color.light.toLowerCase()).not.toBe("#DBDBDB".toLowerCase());
      expect(color.dark.toLowerCase()).not.toBe("#DBDBDB".toLowerCase());
    }
  });

  it("keeps the first bubble on the neutral ladder", () => {
    expect(BUBBLE_COLORS[0].light).toBe("#D5D5D5");
    expect(BUBBLE_COLORS[0].dark).toBe("#757575");
  });

  it("offers more than one colour, so the field is not all one", () => {
    expect(BUBBLE_COLORS.length).toBeGreaterThan(2);
    const lights = new Set(BUBBLE_COLORS.map((c) => c.light));
    expect(lights.size).toBe(BUBBLE_COLORS.length);
  });
});

/* ── The shape of the world ──────────────────────────────────────── */

describe("the play area", () => {
  it("is 900 by 520, with the floor just below it", () => {
    expect(PLAY_WIDTH).toBe(900);
    expect(PLAY_HEIGHT).toBe(520);
    expect(FLOOR).toBe(PLAY_HEIGHT - 8);
  });

  it("keeps the bubbles inside the walls", () => {
    const engine = started();
    const bubble = engine.bubbles[0];
    bubble.vx = -40;
    bubble.x = bubble.r + 1;

    frames(engine, 30);

    expect(bubble.x).toBeGreaterThanOrEqual(bubble.r);
    expect(bubble.x).toBeLessThanOrEqual(PLAY_WIDTH - bubble.r);
  });

  it("keeps the bubbles above the floor", () => {
    const engine = started();
    const bubble = engine.bubbles[0];

    frames(engine, 400);

    expect(bubble.y + bubble.r).toBeLessThanOrEqual(FLOOR + 0.001);
  });
});
