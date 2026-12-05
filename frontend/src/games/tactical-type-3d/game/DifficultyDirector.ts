/*
 * Adaptive pressure.
 *
 * The director does not look at WPM on its own. A fast player who misses every
 * third key or eats every sniper round is not "good", so skill is a blend of
 * final keystroke accuracy, reaction time to a fresh word, health retained
 * through the current wave and how cleanly recent waves were closed.
 *
 * The dials it turns are small and always telegraphed by visible countdowns:
 * word timers, enemy trigger discipline, and how tightly spawns are staggered.
 */
export class DifficultyDirector {
  private accuracy = 0.9;
  private reaction = 0.5;
  private health = 1;
  private pressure = 0.45;
  private cleanWaves = 0;

  get skill(): number {
    return clamp01(
      this.accuracy * 0.34 +
        this.reaction * 0.3 +
        this.health * 0.19 +
        this.pressure * 0.17,
    );
  }

  /** Multiplier applied to each new countdown. 1.1 easy → 0.84 hard. */
  get timerScale(): number {
    return 1.1 - this.skill * 0.26;
  }

  /** Added to an archetype's base accuracy. Small, readable adjustments. */
  get accuracyBonus(): number {
    return (this.skill - 0.5) * 0.07;
  }

  /** Scales the delay between squad members in a wave. */
  get spawnPace(): number {
    return 1.12 - this.skill * 0.24;
  }

  recordKeystroke(correct: boolean): void {
    this.accuracy += ((correct ? 1 : 0) - this.accuracy) * (correct ? 0.02 : 0.11);
  }

  recordReaction(seconds: number): void {
    const score = clamp01((6.5 - seconds) / 5.2);
    this.reaction += (score - this.reaction) * 0.22;
  }

  recordHitTaken(fraction: number): void {
    this.health = clamp01(this.health - fraction * 1.3);
  }

  recordWave(hpRatio: number, damageTaken: number): void {
    this.health = clamp01(hpRatio);
    const clean = damageTaken < 12 ? 1 : damageTaken < 30 ? 0.6 : 0.25;
    this.cleanWaves = Math.min(6, this.cleanWaves + (clean > 0.7 ? 1 : 0));
    this.pressure += (clean - this.pressure) * 0.25;
    if (damageTaken === 0) this.pressure = clamp01(this.pressure + 0.08);
    this.health = clamp01(this.health + this.cleanWaves * 0.01);
  }

  recordCombo(combo: number): void {
    const score = clamp01(combo / 18);
    this.pressure += (score - this.pressure) * 0.08;
  }

  reset(): void {
    this.accuracy = 0.9;
    this.reaction = 0.5;
    this.health = 1;
    this.pressure = 0.45;
    this.cleanWaves = 0;
  }
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
