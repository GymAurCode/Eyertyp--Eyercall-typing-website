import { GAME } from "./levels";
import type { GameEngine } from "./GameEngine";

export type LevelPhase =
  | "idle"
  | "wave"
  | "cleared"
  | "bossIntro"
  | "boss"
  | "victory"
  | "defeat"
  | "done";

/*
 * Mission pacing: wave → clear → next wave → boss entrance → boss → result.
 *
 * The runner keeps advancing during waves, but stops on the boss's parade
 * ground so the last fight is a standoff with room to strafe. Phase timers run
 * on real time, which means the slow-motion finish cannot stretch a transition
 * into a stall.
 */
export class LevelManager {
  phase: LevelPhase = "idle";
  waveIndex = 0;
  private timer = 0;
  private bossId: number | null = null;
  private waveHpStart = 0;

  constructor(private engine: GameEngine, startWave = 0) {
    this.waveIndex = clampInt(startWave, 0, engine.level.waves.length);
  }

  start(): void {
    const e = this.engine;
    e.waveIndex = this.waveIndex;
    if (this.waveIndex >= e.level.waves.length) {
      this.startBossIntro();
      return;
    }
    this.beginWave(this.waveIndex, this.waveIndex > 0);
  }

  private beginWave(index: number, resumed: boolean): void {
    const e = this.engine;
    const wave = e.level.waves[index];
    this.waveIndex = index;
    this.phase = "wave";
    e.phase = "wave";
    e.waveIndex = index;
    e.currentTier = wave.wordTier;
    this.waveHpStart = e.player.hp;
    e.spawner.queueWave(wave);
    e.store.getState().setWaveBanner({
      title: `WAVE ${String(index + 1).padStart(2, "0")} // ${wave.name}`,
      subtitle: resumed ? `RESUMING // ${wave.objective}` : wave.objective,
      tone: "info",
    });
    e.audio.setMusicIntensity(1);
    e.saveCheckpoint();
    e.syncNow();
  }

  update(_dt: number, _dtReal: number): void {
    const e = this.engine;
    if (e.player.dead && this.phase !== "defeat" && this.phase !== "done") {
      this.onPlayerDeath();
    }

    switch (this.phase) {
      case "wave": {
        if (e.player.dead) return;
        if (e.spawner.pendingCount > 0) return;
        if (this.aliveCount() > 0) return;
        this.completeWave();
        break;
      }
      case "cleared": {
        if (e.realTime < this.timer) return;
        if (this.waveIndex + 1 < e.level.waves.length) {
          this.beginWave(this.waveIndex + 1, false);
        } else {
          this.startBossIntro();
        }
        break;
      }
      case "bossIntro": {
        if (e.realTime < this.timer) return;
        this.startBossFight();
        break;
      }
      case "boss": {
        if (e.player.dead) return;
        const boss = this.boss();
        if (!boss || boss.killed || boss.hp <= 0) {
          this.onBossKilled();
        }
        break;
      }
      case "victory": {
        if (e.realTime < this.timer) return;
        this.phase = "done";
        e.finish(true);
        break;
      }
      case "defeat": {
        if (e.realTime < this.timer) return;
        this.phase = "done";
        e.finish(false);
        break;
      }
      default:
        break;
    }
  }

  private completeWave(): void {
    const e = this.engine;
    this.phase = "cleared";
    this.timer = e.realTime + 2.3;
    const bonus = 320 + this.waveIndex * 180;
    e.addScore(bonus);
    e.heal(GAME.waveHeal);
    e.addReserve(GAME.waveReserve);
    e.refillMag();
    e.audio.waveClear();
    e.difficulty.recordWave(
      e.player.hp / e.player.maxHp,
      Math.max(0, this.waveHpStart - e.player.hp),
    );
    const last = this.waveIndex + 1 >= e.level.waves.length;
    e.store.getState().setWaveBanner({
      title: last ? "FINAL WAVE CLEAR" : "SECTOR CLEAR",
      subtitle: last
        ? "COMMAND ELEMENT INBOUND"
        : `+${bonus} PTS // +${GAME.waveHeal} HP // +${GAME.waveReserve} RDS`,
      tone: "good",
    });
    e.store.getState().notify({
      title: "WAVE CLEARED",
      detail: `+${bonus} points`,
      tone: "good",
    });
    e.syncNow();
  }

  private startBossIntro(): void {
    const e = this.engine;
    const def = e.level.boss;
    this.phase = "bossIntro";
    this.timer = e.realTime + 3.7;
    e.phase = "bossIntro";
    e.waveIndex = e.level.waves.length;
    e.currentTier = def.wordTier;
    e.player.speed = 0;
    e.player.strafeDir = 0;
    e.spawner.clear();
    const boss = e.spawner.spawnBoss(def);
    this.bossId = boss.id;
    e.store.getState().setBossBanner({ name: def.name, callsign: def.callsign });
    e.store.getState().setWaveBanner({
      title: def.intro,
      subtitle: "THREAT LEVEL: EXTREME",
      tone: "crit",
    });
    e.audio.bossIntro();
    e.audio.setMusicIntensity(2);
    e.effects.ring(boss.x, 0.15, boss.z, 7, "#7B7B7B", false);
    e.effects.dust(boss.x, 0.1, boss.z, e.level.theme.dustColor, 30, 3.2);
    e.cameraShake = 0.55;
    e.saveCheckpoint();
    e.syncNow();
  }

  private startBossFight(): void {
    const e = this.engine;
    const boss = this.boss();
    this.phase = "boss";
    e.phase = "boss";
    if (boss) {
      boss.invulnUntil = 0;
      e.spawner.assignWord(boss, e.level.boss.wordTier);
    }
    e.store.getState().setBossBanner(null);
    e.store.getState().setWaveBanner({
      title: e.level.boss.name,
      subtitle: "ELIMINATE THE COMMANDER",
      tone: "crit",
    });
    e.audio.setMusicIntensity(2);
    e.syncNow();
  }

  onBossKilled(): void {
    const e = this.engine;
    if (this.phase === "victory" || this.phase === "done") return;
    this.phase = "victory";
    this.timer = e.realTime + 3.5;
    e.phase = "victory";
    e.player.speed = 0;
    e.enterVictory();
  }

  onPlayerDeath(): void {
    const e = this.engine;
    if (
      this.phase === "defeat" ||
      this.phase === "victory" ||
      this.phase === "done"
    ) {
      return;
    }
    this.phase = "defeat";
    this.timer = e.realTime + 2.9;
    e.phase = "defeat";
    e.player.speed = 0;
    e.spawner.clear();
    e.store.getState().setSlowMo(false);
    e.syncNow();
  }

  private aliveCount(): number {
    let count = 0;
    for (const enemy of this.engine.enemies) {
      if (!enemy.killed && enemy.hp > 0) count += 1;
    }
    return count;
  }

  private boss() {
    if (this.bossId === null) return null;
    for (const enemy of this.engine.enemies) {
      if (enemy.id === this.bossId) return enemy;
    }
    return null;
  }
}

function clampInt(value: number, min: number, max: number): number {
  const v = Math.floor(Number.isFinite(value) ? value : min);
  return v < min ? min : v > max ? max : v;
}
