import type { EnemyRuntime } from "./types";
import type { GameEngine } from "./GameEngine";

const LETTER = /^[A-Z]$/;

/*
 * Target locking and keystroke routing.
 *
 * The first letter of a word is the unique lock gesture: the spawner enforces
 * distinct initial letters among live enemies, so pressing that letter can
 * only mean one target. Once locked the player stays on that target until the
 * current word is finished or the target dies; every subsequent letter is
 * graded against that word.
 *
 * Typing is handled synchronously on keydown, never inside the render loop, so
 * it keeps working during recoil, dodges, reloads and camera shake.
 */
export class TypingSystem {
  lockedId: number | null = null;
  wrongChar = "";
  wrongAt = -99;

  constructor(private engine: GameEngine) {}

  get locked(): EnemyRuntime | null {
    if (this.lockedId === null) return null;
    const enemy = this.engine.enemyById(this.lockedId);
    if (!enemy || !isTypable(enemy)) {
      this.lockedId = null;
      return null;
    }
    return enemy;
  }

  type(raw: string): void {
    const char = raw.toUpperCase();
    if (!LETTER.test(char)) return;
    const engine = this.engine;
    if (!engine.acceptsTyping()) return;

    let enemy = this.locked;
    if (!enemy) {
      enemy = this.pick(char);
      if (!enemy) {
        engine.registerKeystroke(false);
        this.wrongChar = char;
        this.wrongAt = engine.time;
        engine.onMissedKeystroke();
        return;
      }
      this.lockedId = enemy.id;
      enemy.typed = 0;
      engine.onLocked(enemy);
    }

    const expected = enemy.word[enemy.typed];
    if (char === expected) {
      engine.registerKeystroke(true);
      enemy.typed += 1;
      engine.onTyped(enemy);
      if (enemy.typed >= enemy.word.length) {
        engine.onWordComplete(enemy);
      }
    } else {
      engine.registerKeystroke(false);
      this.wrongChar = char;
      this.wrongAt = engine.time;
      engine.onWrongKeystroke();
    }
  }

  /** Backspace rewinds one letter, then releases the lock at the start. */
  backspace(): void {
    if (!this.engine.acceptsTyping()) return;
    const enemy = this.locked;
    if (!enemy) return;
    if (enemy.typed > 0) {
      enemy.typed -= 1;
      this.engine.onTyped(enemy);
    } else {
      this.unlock();
    }
  }

  unlock(): void {
    if (this.lockedId === null) return;
    this.lockedId = null;
    this.engine.onUnlocked();
  }

  /** The freshest wrong character, if it happened recently enough to show. */
  recentWrong(): string {
    return this.engine.time - this.wrongAt < 0.9 ? this.wrongChar : "";
  }

  private pick(char: string): EnemyRuntime | null {
    const engine = this.engine;
    let best: EnemyRuntime | null = null;
    let bestScore = Infinity;
    for (const enemy of engine.enemies) {
      if (!isTypable(enemy)) continue;
      if (enemy.state === "entering" && enemy.entrance < 0.55) continue;
      if (enemy.word[0] !== char) continue;
      const distance = Math.hypot(enemy.x - engine.player.x, enemy.z - engine.player.z);
      const urgency = 1 - clamp01(enemy.timer / Math.max(0.001, enemy.timerTotal));
      const score = distance * 0.02 - urgency * 2.6 + (enemy.isBoss ? -0.4 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    return best;
  }
}

export function isTypable(enemy: EnemyRuntime): boolean {
  return (
    !enemy.killed &&
    enemy.hp > 0 &&
    enemy.state !== "dying" &&
    enemy.state !== "dead" &&
    enemy.word.length > 0
  );
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
