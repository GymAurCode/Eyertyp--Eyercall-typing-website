import type { Enemy, GameState, SavedRun } from "./types";
import { INITIAL_STATE } from "./types";
import { getWordForDifficulty } from "./words";
import { playDefeat, playDamage, playGameOver } from "./sounds";

let nextId = 0;
function uid(): string {
  return String(++nextId);
}

const BATTLEFIELD_START = 92;
const DANGER_ZONE = 12;
const MAX_ENEMIES = 6;

export type GameEvent =
  | { type: "tick"; state: GameState }
  | { type: "enemy_defeated"; enemy: Enemy; state: GameState }
  | { type: "damage"; state: GameState }
  | { type: "gameover"; state: GameState };

export class StickRushEngine {
  state: GameState;
  listeners: Set<(ev: GameEvent) => void> = new Set();
  private rafId = 0;
  private lastTime = 0;
  private savedPersonalBest = 0;

  constructor(savedRun?: SavedRun, personalBest = 0) {
    this.savedPersonalBest = personalBest;
    if (savedRun) {
      this.state = this.restoreFromSave(savedRun);
    } else {
      this.state = { ...INITIAL_STATE, personalBest };
    }
  }

  private restoreFromSave(save: SavedRun): GameState {
    return {
      ...INITIAL_STATE,
      phase: "playing",
      score: save.score,
      health: 3,
      combo: save.combo,
      bestCombo: save.bestCombo,
      enemiesDefeated: save.enemiesDefeated,
      typedPos: 0,
      typedErrors: save.typedErrors,
      typedCorrect: save.typedCorrect,
      totalKeystrokes: save.totalKeystrokes,
      startTime: performance.now() - save.elapsedMs,
      elapsedMs: save.elapsedMs,
      difficulty: save.difficulty,
      spawnTimer: 0,
      spawnInterval: Math.max(800, 3000 - save.difficulty * 2000),
      enemies: save.enemies.map((e) => ({
        id: uid(),
        word: e.word,
        progress: e.progress,
        speed: e.speed,
        lane: e.lane,
        alive: true,
        defeating: false,
        defeatTime: 0,
      })),
      activeEnemyId: null,
      personalBest: this.savedPersonalBest,
      savedRun: null,
    };
  }

  subscribe(fn: (ev: GameEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(ev: GameEvent) {
    for (const fn of this.listeners) fn(ev);
  }

  startCountdown() {
    this.state = { ...this.state, phase: "countdown" };
    this.emit({ type: "tick", state: this.state });
  }

  startPlaying() {
    this.state = {
      ...this.state,
      phase: "playing",
      startTime: performance.now(),
      enemies: [],
      activeEnemyId: null,
      typedPos: 0,
    };
    this.spawnEnemy();
    this.lastTime = performance.now();
    this.emit({ type: "tick", state: this.state });
    this.loop();
  }

  resume() {
    if (this.state.phase !== "paused") return;
    const pauseDuration = performance.now() - this.lastTime;
    this.state = {
      ...this.state,
      phase: "playing",
      startTime: this.state.startTime + pauseDuration,
    };
    this.lastTime = performance.now();
    this.emit({ type: "tick", state: this.state });
    this.loop();
  }

  pause() {
    if (this.state.phase !== "playing") return;
    this.state = { ...this.state, phase: "paused" };
    this.cancelLoop();
    this.emit({ type: "tick", state: this.state });
  }

  destroy() {
    this.cancelLoop();
  }

  private cancelLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private loop = () => {
    if (this.state.phase !== "playing") return;

    const now = performance.now();
    const dt = Math.min(now - this.lastTime, 50);
    this.lastTime = now;
    this.state.elapsedMs = now - this.state.startTime;

    this.updateDifficulty();
    this.spawnTick(dt);
    this.moveEnemies(dt);
    this.checkCollisions();

    this.emit({ type: "tick", state: this.state });
    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateDifficulty() {
    const seconds = this.state.elapsedMs / 1000;
    this.state.difficulty = Math.min(1, seconds / 180);
    this.state.spawnInterval = Math.max(900, 3000 - this.state.difficulty * 1800);
  }

  private spawnTick(dt: number) {
    this.state.spawnTimer += dt;
    if (this.state.spawnTimer >= this.state.spawnInterval && this.state.enemies.filter(e => e.alive).length < MAX_ENEMIES) {
      this.spawnEnemy();
      this.state.spawnTimer = 0;
    }
  }

  spawnEnemy() {
    const word = getWordForDifficulty(this.state.difficulty);
    const existingLanes = this.state.enemies.filter(e => e.alive).map(e => e.lane);
    let lane = 0;
    for (let i = 0; i < 6; i++) {
      if (!existingLanes.includes(i)) { lane = i; break; }
    }

    const baseSpeed = 0.006 + this.state.difficulty * 0.012;
    const speedVariance = (Math.random() - 0.5) * 0.003;
    const speed = baseSpeed + speedVariance;

    const enemy: Enemy = {
      id: uid(),
      word,
      progress: 0,
      speed,
      lane,
      alive: true,
      defeating: false,
      defeatTime: 0,
    };

    this.state.enemies = [...this.state.enemies, enemy];

    if (!this.state.activeEnemyId) {
      this.state.activeEnemyId = enemy.id;
      this.state.typedPos = 0;
    }
  }

  private moveEnemies(dt: number) {
    for (const enemy of this.state.enemies) {
      if (!enemy.alive || enemy.defeating) continue;
      enemy.progress += enemy.speed * dt;
    }
  }

  private checkCollisions() {
    let damaged = false;
    for (const enemy of this.state.enemies) {
      if (!enemy.alive || enemy.defeating) continue;
      if (enemy.progress >= BATTLEFIELD_START - DANGER_ZONE) {
        enemy.alive = false;
        damaged = true;
        this.state.health -= 1;
        if (this.state.activeEnemyId === enemy.id) {
          this.advanceActiveEnemy();
        }
        this.state.combo = 0;
      }
    }

    if (damaged) {
      playDamage();
      this.emit({ type: "damage", state: this.state });

      if (this.state.health <= 0) {
        this.state.phase = "gameover";
        this.state.health = 0;
        this.cancelLoop();
        playGameOver();
        if (this.state.score > this.savedPersonalBest) {
          this.state.personalBest = this.state.score;
        }
        this.emit({ type: "gameover", state: this.state });
        return;
      }
    }

    this.state.enemies = this.state.enemies.filter(e => e.alive || e.defeating);
  }

  private advanceActiveEnemy() {
    const alive = this.state.enemies.filter(e => e.alive && !e.defeating);
    if (alive.length > 0) {
      const closest = alive.reduce((a, b) => a.progress > b.progress ? a : b);
      this.state.activeEnemyId = closest.id;
    } else {
      this.state.activeEnemyId = null;
    }
    this.state.typedPos = 0;
  }

  handleKey(key: string): boolean {
    if (this.state.phase !== "playing") return false;

    const activeEnemy = this.state.enemies.find(e => e.id === this.state.activeEnemyId && e.alive && !e.defeating);
    if (!activeEnemy) return false;

    this.state.totalKeystrokes++;

    if (key === "Backspace") {
      if (this.state.typedPos > 0) {
        this.state.typedPos--;
      }
      return true;
    }

    if (key.length !== 1) return false;

    const expectedChar = activeEnemy.word[this.state.typedPos];

    if (key === expectedChar) {
      this.state.typedPos++;
      this.state.typedCorrect++;

      if (this.state.typedPos >= activeEnemy.word.length) {
        this.defeatEnemy(activeEnemy);
      }
      return true;
    } else {
      this.state.typedErrors++;
      return false;
    }
  }

  private defeatEnemy(enemy: Enemy) {
    enemy.defeating = true;
    enemy.defeatTime = performance.now();
    enemy.alive = false;

    const basePoints = enemy.word.length * 10;
    const speedBonus = Math.floor((1 - enemy.progress / BATTLEFIELD_START) * 20);
    const comboMultiplier = 1 + Math.min(this.state.combo, 20) * 0.1;
    const points = Math.floor((basePoints + speedBonus) * comboMultiplier);

    this.state.score += points;
    this.state.combo += 1;
    this.state.enemiesDefeated += 1;

    if (this.state.combo > this.state.bestCombo) {
      this.state.bestCombo = this.state.combo;
    }

    playDefeat();
    this.emit({ type: "enemy_defeated", enemy, state: this.state });
    this.advanceActiveEnemy();
  }

  toSave(): SavedRun {
    const activeEnemy = this.state.enemies.find(e => e.id === this.state.activeEnemyId && e.alive);
    return {
      score: this.state.score,
      health: this.state.health,
      combo: this.state.combo,
      bestCombo: this.state.bestCombo,
      enemiesDefeated: this.state.enemiesDefeated,
      typedPos: this.state.typedPos,
      typedErrors: this.state.typedErrors,
      typedCorrect: this.state.typedCorrect,
      totalKeystrokes: this.state.totalKeystrokes,
      elapsedMs: this.state.elapsedMs,
      difficulty: this.state.difficulty,
      activeWord: activeEnemy?.word ?? "",
      typedChars: "",
      enemies: this.state.enemies
        .filter(e => e.alive && !e.defeating)
        .map(e => ({ word: e.word, progress: e.progress, speed: e.speed, lane: e.lane })),
      savedAt: new Date().toISOString(),
    };
  }

  getWpm(): number {
    const minutes = Math.max(this.state.elapsedMs, 1) / 60000;
    return Math.round(this.state.typedCorrect / 5 / minutes);
  }

  getAccuracy(): number {
    const total = this.state.typedCorrect + this.state.typedErrors;
    return total > 0 ? Math.round((this.state.typedCorrect / total) * 100) : 100;
  }
}
