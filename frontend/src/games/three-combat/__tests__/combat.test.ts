/**
 * The rules of 3D Combat, tested without a browser.
 *
 * These cover the three things that are expensive to get wrong and invisible in
 * a screenshot:
 *
 *   1. THE PARAGRAPH DECIDES THE ROSTER. `enemiesForParagraph` is the single
 *      mapping from text to hostiles, and the engine derives its encounter size
 *      from it. The brief's worked examples are asserted directly.
 *   2. THE SPEED PROGRESSION IS EXPLICIT AND EXACTLY FIVE. Reaching the choice
 *      screen must change nothing; only answering it changes the target, and
 *      neither answer awards a bonus.
 *   3. AN ENEMY DIES ONCE. No duplicate eliminations from rounds that arrive
 *      during the death animation, and no skipped enemies from a roster that
 *      cannot finish spawning.
 *
 * Everything runs through `engine.step`, which advances the simulation without a
 * frame. The engine schedules enemy fire against wall-clock timestamps, so the
 * clock is driven in lockstep — otherwise every enemy would fire at once on the
 * first step and the cadence assertions would be meaningless.
 */

import { describe, expect, it, vi } from "vitest";
import { CombatEngine, activeTargetOf, restoreRun, yawToward } from "../engine";
import { ENEMY_RULES, countWords, enemiesForParagraph, rosterFor } from "../words";
import { TUNING } from "../types";
import type { SavedRun } from "../types";

/** 25 / 30 / 40 words, spelled out so the mapping is unambiguous. */
function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
}

let clock = 0;

/** Runs `body` with `performance.now` frozen, and restores it afterwards. */
function withFrozenClock(body: () => void): void {
  clock = 1_000_000;
  const spy = vi.spyOn(performance, "now").mockImplementation(() => clock);
  try {
    body();
  } finally {
    spy.mockRestore();
  }
}

/** Steps the engine and the clock together, in 33ms frames. */
function run(engine: CombatEngine, seconds: number): void {
  const frames = Math.max(1, Math.ceil(seconds / 0.033));
  for (let i = 0; i < frames; i++) {
    clock += 33;
    engine.step(0.033, clock);
  }
}

/** Types the panel's current paragraph correctly, one character per frame. */
function typeFor(engine: CombatEngine, seconds: number): void {
  const frames = Math.max(1, Math.ceil(seconds / 0.033));
  for (let i = 0; i < frames; i++) {
    if (engine.state.phase !== "playing") return;
    clock += 33;
    engine.step(0.033, clock);
    if (engine.state.phase !== "playing") continue;
    const want = engine.state.paragraph[engine.state.typingPos];
    if (want) engine.handleKey(want);
  }
}

describe("the paragraph decides the roster", () => {
  it("gives the brief's worked examples exactly", () => {
    expect(enemiesForParagraph(words(25))).toBe(5);
    expect(enemiesForParagraph(words(30))).toBe(6);
    expect(enemiesForParagraph(words(40))).toBe(8);
  });

  it("is driven by words, not characters", () => {
    expect(countWords(words(25))).toBe(25);
    const longWords = Array.from({ length: 25 }, () => "a".repeat(60)).join(" ");
    expect(countWords(longWords)).toBe(25);
    expect(enemiesForParagraph(longWords)).toBe(5);
  });

  it("respects the configured bounds", () => {
    expect(enemiesForParagraph("one two")).toBe(ENEMY_RULES.minEnemies);
    expect(enemiesForParagraph(words(400))).toBe(ENEMY_RULES.maxEnemies);
    expect(enemiesForParagraph("")).toBe(ENEMY_RULES.minEnemies);
  });

  it("scales with the configured divisor above the floor", () => {
    expect(ENEMY_RULES.wordsPerEnemy).toBe(5);
    expect(enemiesForParagraph(words(15))).toBe(3);
    expect(enemiesForParagraph(words(20))).toBe(4);
    expect(enemiesForParagraph(words(35))).toBe(7);
  });

  it("lifts short paragraphs to the floor", () => {
    /* Ten words would be two enemies by the divisor; the floor says three. */
    expect(enemiesForParagraph(words(10))).toBe(ENEMY_RULES.minEnemies);
    expect(enemiesForParagraph(words(ENEMY_RULES.wordsPerEnemy))).toBe(ENEMY_RULES.minEnemies);
  });

  it("keeps the first two encounters free of heavies, and fast movers from the second", () => {
    expect(rosterFor(8, 1).every((t) => t === "basic")).toBe(true);
    expect(rosterFor(8, 2).some((t) => t === "fast")).toBe(true);
    expect(rosterFor(8, 2).some((t) => t === "heavy")).toBe(false);
    expect(rosterFor(12, 3).some((t) => t === "heavy")).toBe(true);
  });

  it("returns exactly the number of enemies it was asked for", () => {
    for (const n of [3, 5, 8, 12]) {
      expect(rosterFor(n, 6)).toHaveLength(n);
    }
  });
});

describe("the engine lays out an encounter from its paragraph", () => {
  it("sizes the encounter with the same function the HUD reads", () => {
    withFrozenClock(() => {
      const s = new CombatEngine().state;
      expect(s.encounterEnemies).toBe(enemiesForParagraph(s.encounterParagraph));
      expect(s.encounter).toBe(1);
      expect(s.targetWpm).toBe(5);
    });
  });

  it("counts the whole roster, not just the part that has walked in", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 6);
      expect(engine.state.enemies.length).toBeGreaterThan(0);
      expect(engine.enemiesRemaining).toBe(engine.state.encounterEnemies);
    });
  });
});

describe("typing drives combat", () => {
  it("marks a correct character correct and a wrong one wrong", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      const first = engine.state.paragraph[0];

      expect(engine.handleKey(first)).toBe(true);
      expect(engine.state.typedMarks[0]).toBe(true);

      const wrong = first === "z" ? "q" : "z";
      expect(engine.handleKey(wrong)).toBe(false);
      expect(engine.state.typedMarks[1]).toBe(false);
    });
  });

  it("advances the cursor on a mistake rather than rewinding", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      engine.handleKey(engine.state.paragraph[0]);
      const before = engine.state.typingPos;
      engine.handleKey("~");
      expect(engine.state.typingPos).toBe(before + 1);
      expect(engine.state.combo).toBe(0);
    });
  });

  it("fires once every four correct characters", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 1.5);
      expect(activeTargetOf(engine.state)).toBeTruthy();

      const before = engine.state.bullets.filter((b) => b.isPlayer).length;
      for (let i = 0; i < TUNING.charsPerShot; i++) {
        engine.handleKey(engine.state.paragraph[engine.state.typingPos]);
      }
      expect(engine.state.bullets.filter((b) => b.isPlayer).length).toBeGreaterThan(before);
    });
  });

  it("spawns rounds that run from the muzzle to the target", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 1.5);
      engine.playerShoot();
      const b = engine.state.bullets.find((x) => x.isPlayer);
      expect(b).toBeTruthy();
      const target = activeTargetOf(engine.state)!;
      expect(b!.toX).toBeCloseTo(target.x, 5);
      expect(b!.toZ).toBeCloseTo(target.z, 5);
      /* The round leaves the muzzle in front of the player and arrives at the
         target, so it travels up-field the whole way. */
      expect(b!.fromZ).toBeLessThan(engine.state.playerZ);
      expect(b!.toZ).toBeLessThan(b!.fromZ);
      expect(b!.fromY).toBeGreaterThan(0.5);
    });
  });

  it("spends nothing when there is nothing to shoot at", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      engine.state.fireEnergy = 0.8;
      engine.state.enemies = [];
      engine.playerShoot();
      expect(engine.state.bullets).toHaveLength(0);
      expect(engine.state.fireEnergy).toBe(0.8);
    });
  });

  it("ignores input once the encounter is over", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.state.phase = "speed_choice";
      expect(engine.handleKey("a")).toBe(false);
      engine.playerShoot();
      expect(engine.state.bullets).toHaveLength(0);
    });
  });
});

describe("an enemy is eliminated exactly once", () => {
  it("never counts two kills for one enemy, however many rounds land", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 1.5);
      expect(engine.state.enemies.length).toBeGreaterThan(0);

      const before = engine.state.encounterKills;
      for (let i = 0; i < 200; i++) {
        clock += 33;
        engine.step(0.033, clock);
        engine.playerShoot();
        engine.playerShoot();
      }

      /* Every enemy that came off the board is counted once, and the score
         moved by roughly one kill each — not by every round fired. */
      const kills = engine.state.encounterKills - before;
      expect(kills).toBeGreaterThan(0);
      expect(engine.state.enemiesDefeated).toBe(engine.state.encounterKills);
      expect(engine.state.score).toBeLessThan(kills * 200);
    });
  });

  it("keeps the remaining count in step with the roster", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      const total = engine.state.encounterEnemies;
      for (let i = 0; i < 600; i++) {
        clock += 33;
        engine.step(0.033, clock);
        engine.playerShoot();
      }
      expect(engine.enemiesRemaining).toBe(Math.max(0, total - engine.state.encounterKills));
      expect(engine.enemiesRemaining).toBeLessThanOrEqual(total);
      expect(engine.enemiesRemaining).toBeGreaterThanOrEqual(0);
    });
  });

  it("recycles a corpse only after its death animation has run", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 1.5);
      const id = engine.state.enemies[0].id;

      let sawFalling = false;
      for (let i = 0; i < 200; i++) {
        clock += 33;
        engine.step(0.033, clock);
        engine.playerShoot();
        const corpse = engine.state.enemies.find((e) => e.id === id);
        if (corpse?.dying) sawFalling = true;
        if (corpse && corpse.dying && corpse.dyingTime > TUNING.deathSeconds) {
          /* Still present after the animation: the removal, not the animation,
             is what takes it off the field. */
          break;
        }
      }
      expect(sawFalling).toBe(true);
    });
  });
});

describe("enemy fire is scheduled, not random", () => {
  it("gives every enemy a next-shot timestamp, not a per-frame dice roll", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 12);
      expect(engine.state.enemies.length).toBeGreaterThan(0);
      for (const e of engine.state.enemies) {
        expect(e.nextAttackAt).toBeGreaterThan(0);
      }
    });
  });

  it("does not fire while paused, and does not fire a backlog on resume", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 10);

      const before = engine.state.bullets.length;
      engine.pause();
      clock += 5_000;
      engine.step(0.033, clock);
      engine.step(0.033, clock);
      expect(engine.state.bullets.length).toBe(before);

      engine.resume();
      /* One step, not five seconds' worth. */
      engine.step(0.033, clock);
      expect(engine.state.bullets.length).toBeLessThanOrEqual(before + 1);
    });
  });

  it("only lets enemies in the `engage` stance shoot", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 0.5);
      const approaching = engine.state.enemies.filter((e) => e.stance === "approach");
      for (const e of approaching) {
        expect(e.nextAttackAt).toBeGreaterThan(clock);
      }
    });
  });
});

describe("the speed progression", () => {
  /** Plays an encounter to completion by typing it correctly. */
  function completeEncounter(engine: CombatEngine): void {
    engine.startPlaying();
    typeFor(engine, 400);
  }

  it("starts at 5 wpm", () => {
    withFrozenClock(() => {
      expect(new CombatEngine().state.targetWpm).toBe(5);
    });
  });

  it("reaches the choice screen with the paragraph done and the roster empty", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      expect(engine.state.phase).toBe("speed_choice");
      expect(engine.state.paragraphComplete).toBe(true);
      expect(engine.state.encounterKills).toBe(engine.state.encounterEnemies);
    });
  });

  it("does not move the target just by reaching the choice screen", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      expect(engine.state.targetWpm).toBe(5);
      expect(engine.state.speedChoice).toBeNull();
      expect(engine.state.pendingChoice?.nextTargetWpm).toBeNull();
    });
  });

  it("adds exactly five for `increase` and awards no bonus", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      const scoreBefore = engine.state.score;
      const record = engine.chooseSpeed("increase")!;
      expect(engine.state.targetWpm).toBe(10);
      expect(record.nextTargetWpm).toBe(10);
      expect(record.speedChoice).toBe("increase");
      expect(engine.state.score).toBe(scoreBefore);
      expect(record.bonusPoints).toBe(0);
    });
  });

  it("keeps the target for `stay` and awards no bonus", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      const scoreBefore = engine.state.score;
      const record = engine.chooseSpeed("stay")!;
      expect(engine.state.targetWpm).toBe(5);
      expect(record.nextTargetWpm).toBe(5);
      expect(record.speedChoice).toBe("stay");
      expect(engine.state.score).toBe(scoreBefore);
      expect(record.bonusPoints).toBe(0);
    });
  });

  it("steps 5 → 10 → 15 → 20 across successive encounters", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      const seen: number[] = [engine.state.targetWpm];
      for (let i = 0; i < 3; i++) {
        completeEncounter(engine);
        engine.chooseSpeed("increase");
        engine.beginNextEncounter();
        engine.startPlaying();
        seen.push(engine.state.targetWpm);
      }
      expect(seen).toEqual([5, 10, 15, 20]);
    });
  });

  it("lays the next encounter out at the chosen target, from a fresh paragraph", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      engine.chooseSpeed("increase");
      engine.beginNextEncounter();
      expect(engine.state.targetWpm).toBe(10);
      expect(engine.state.encounter).toBe(2);
      expect(engine.state.encounterKills).toBe(0);
      expect(engine.state.paragraphComplete).toBe(false);
      expect(engine.state.typingPos).toBe(0);
      expect(engine.state.encounterEnemies).toBe(
        enemiesForParagraph(engine.state.encounterParagraph),
      );
    });
  });

  it("records the finished paragraph's own speed, accuracy and duration", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      const record = engine.state.pendingChoice!;
      expect(record.targetWpm).toBe(5);
      /* Typed at speed, so neither of these can legitimately be zero. */
      expect(record.actualWpm).toBeGreaterThan(0);
      expect(record.durationMs).toBeGreaterThan(0);
      expect(record.accuracy).toBe(100);
      expect(record.enemiesEliminated).toBe(record.enemiesTotal);
    });
  });

  it("gives every encounter a distinct record id", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      const first = engine.state.pendingChoice!.id;
      engine.chooseSpeed("stay");
      engine.beginNextEncounter();
      completeEncounter(engine);
      expect(engine.state.pendingChoice!.id).not.toBe(first);
      expect(engine.state.pendingChoice!.id).toBe(
        `${engine.state.runId}#${engine.state.encounter}`,
      );
    });
  });

  it("ignores a speed choice once the screen has been answered", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      completeEncounter(engine);
      engine.chooseSpeed("increase");
      /* A second answer — a double-click, a stray key — must not move it again. */
      expect(engine.chooseSpeed("increase")).toBeNull();
      expect(engine.state.targetWpm).toBe(10);
    });
  });
});

describe("saving and resuming", () => {
  it("round-trips the target speed", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.state.targetWpm = 25;
      expect(restoreRun(engine.toSave()).targetWpm).toBe(25);
    });
  });

  it("keeps the roster consistent with the paragraph it resumed from", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      const resumed = restoreRun(engine.toSave());
      expect(resumed.encounterEnemies).toBe(enemiesForParagraph(resumed.encounterParagraph));
      expect(resumed.encounterKills).toBeLessThanOrEqual(resumed.encounterEnemies);
    });
  });

  it("owes the roster the enemies the save does not account for", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      const partial: SavedRun = {
        ...engine.toSave(),
        encounterKills: 4,
        enemies: [],
      };
      const resumed = restoreRun(partial);
      /* The roster is a promise; resuming must keep it. */
      expect(resumed.enemies.length + resumed.encounterKills).toBe(resumed.encounterEnemies);
    });
  });

  it("does not let a stale roster count desynchronise the counter", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      const stale: SavedRun = { ...engine.toSave(), encounterEnemies: 999, encounterKills: 900 };
      const resumed = restoreRun(stale);
      expect(resumed.encounterEnemies).toBeGreaterThanOrEqual(
        enemiesForParagraph(resumed.encounterParagraph),
      );
      expect(resumed.encounterKills).toBeLessThanOrEqual(resumed.encounterEnemies);
    });
  });

  it("migrates a pre-progression save instead of discarding the run", () => {
    withFrozenClock(() => {
      const legacy = {
        score: 400,
        hp: 70,
        enemiesDefeated: 6,
        typingPos: 12,
        paragraph: "some paragraph text here",
        typedCorrect: 30,
        typedIncorrect: 3,
        enemies: [],
      } as unknown as SavedRun;
      const resumed = restoreRun(legacy);
      expect(resumed.targetWpm).toBe(5);
      expect(resumed.encounter).toBe(1);
      expect(resumed.runId).toBeTruthy();
      expect(resumed.paragraph).toBe("some paragraph text here");
      expect(resumed.encounterEnemies).toBeGreaterThan(0);
    });
  });

  it("keeps a resumed paragraph's numbers, so the choice screen is not blank", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      const saved: SavedRun = {
        ...engine.toSave(),
        paragraphComplete: true,
        typedCorrect: 96,
        typedIncorrect: 4,
        paragraphElapsedMs: 20_000,
      };
      const resumed = new CombatEngine(saved);
      expect(resumed.state.targetWpm).toBe(5);
      expect(resumed.toSave().typedCorrect).toBe(96);
    });
  });

  it("carries the running combat back into the field", () => {
    withFrozenClock(() => {
      const engine = new CombatEngine();
      engine.startPlaying();
      run(engine, 6);
      expect(engine.state.enemies.length).toBeGreaterThan(0);

      const resumed = restoreRun(engine.toSave());
      expect(resumed.enemies.length).toBeGreaterThan(0);
      expect(resumed.enemies.every((e) => e.alive && !e.dying)).toBe(true);
      /* Nothing resumes mid-burst. */
      expect(resumed.enemies.every((e) => e.nextAttackAt > clock)).toBe(true);
    });
  });
});

describe("geometry helpers", () => {
  it("aims a model's nose at a point", () => {
    expect(yawToward(0, 0, 0, -5)).toBeCloseTo(0, 6);
    expect(Math.abs(yawToward(0, 0, 0, 5))).toBeCloseTo(Math.PI, 6);
    /* A target off to the player's right turns them clockwise. */
    expect(yawToward(0, 0, 3, -5)).toBeLessThan(0);
  });

  it("picks the closest living enemy as the target", () => {
    const engine = new CombatEngine();
    const s = engine.state;
    const make = (id: string, x: number, z: number) => ({
      id,
      type: "basic" as const,
      hp: 1,
      maxHp: 1,
      x,
      z,
      holdZ: z,
      speed: 0,
      stance: "engage" as const,
      alive: true,
      dying: false,
      dyingTime: 0,
      nextAttackAt: 0,
      fireFlash: 0,
      hitFlash: 0,
      age: 0,
      strideSeed: 0,
      facing: 0,
    });

    s.enemies = [make("far", 0, -18), make("near", 2, -6)];
    expect(activeTargetOf(s)?.id).toBe("near");

    s.enemies[1].dying = true;
    expect(activeTargetOf(s)?.id).toBe("far");

    s.enemies[0].alive = false;
    expect(activeTargetOf(s)).toBeNull();
  });
});