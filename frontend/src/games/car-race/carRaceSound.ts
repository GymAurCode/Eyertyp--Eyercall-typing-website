/**
 * The race's sound.
 *
 * ## Synthesised, like the rest of the app's games
 *
 * 3D Combat and Stick Rush all build their cues in the browser
 * with `OscillatorNode` and a shaped noise buffer, and the car race follows
 * the same convention: no audio files to ship, no request per cue, and a
 * licence question answered once and for all. It also means the engine can be
 * *pitch-correct* — it rises with the player's speed, which a sample cannot.
 *
 * ## What it makes
 *
 *   - a countdown that rises from 3 to 1, and a distinct GO;
 *   - an engine that runs for the length of the race and tracks the speed;
 *   - a stadium crowd, quiet, underneath everything;
 *   - a cheer, a tyre screech, a finish-line chord, a win and a loss.
 *
 * ## Rules it keeps
 *
 *   - the context is created on the first user gesture, so the browser's
 *     autoplay policy is never fought;
 *   - the engine and the crowd are singletons — starting one twice does not
 *     stack two copies of the same ambience;
 *   - nothing plays after the race ends, and the ambience fades rather than
 *     cuts;
 *   - every method is a no-op when muted, and none of them ever throws.
 */

/** The one-shot cues. */
export type CarRaceCue =
  | "countdown-3"
  | "countdown-2"
  | "countdown-1"
  | "go"
  | "skid"
  | "drift"
  | "finish"
  | "win"
  | "loss"
  | "click"
  | "select";

/** How loud each cue is, relative to the others. */
const CUE_GAIN: Record<CarRaceCue, number> = {
  "countdown-3": 0.26,
  "countdown-2": 0.26,
  "countdown-1": 0.26,
  go: 0.34,
  skid: 0.16,
  drift: 0.3,
  finish: 0.3,
  win: 0.34,
  loss: 0.24,
  click: 0.12,
  select: 0.16,
};

/**
 * The engine's pitch, in hertz, at a given speed.
 *
 * The speed is the car's own speed in world pixels per second — the same
 * figure the animation integrates — so the sound and the movement are the
 * same fact read twice. An idling engine sits near 48 Hz and a car flat out
 * is nearer 200 Hz. The range is deliberately narrow: a wide one sounds like
 * a siren rather than an engine.
 */
function engineHz(pxPerSecond: number): number {
  const speed = Math.max(0, Math.min(1400, pxPerSecond));
  return 48 + (speed / 1400) * 152;
}

class CarRaceSoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** The bus the looping ambience runs on, so it can be faded on its own. */
  private ambience: GainNode | null = null;
  private muted = false;
  /** 0–1. */
  private volume = 0.7;

  /** Two seconds of white noise, reused by every percussive cue. */
  private noise: AudioBuffer | null = null;

  /* ── The engine ────────────────────────────────────────────── */
  private engine: {
    osc: OscillatorNode;
    osc2: OscillatorNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  } | null = null;

  /* ── The grid ────────────────────────────────────────────────
     The cars idling on the start line while the countdown runs. */
  private revving: {
    oscs: OscillatorNode[];
    lfos: OscillatorNode[];
    gain: GainNode;
  } | null = null;

  /* ── The crowd ─────────────────────────────────────────────── */
  private crowd: {
    source: AudioBufferSourceNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  } | null = null;

  /**
   * Creates the graph, lazily, on the first real play.
   *
   * Lazy because an `AudioContext` created before a gesture is born suspended,
   * and every browser logs a warning when it resumes.
   */
  private ensure(): { ctx: AudioContext; master: GainNode } | null {
    if (this.ctx && this.master) return { ctx: this.ctx, master: this.master };

    const Ctor =
      typeof window === "undefined"
        ? null
        : window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;

    if (!Ctor) return null;

    try {
      const ctx = new Ctor();

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);

      const ambience = ctx.createGain();
      ambience.gain.value = 1;
      ambience.connect(master);

      this.ctx = ctx;
      this.master = master;
      this.ambience = ambience;
      this.noise = makeNoise(ctx);
      return { ctx, master };
    } catch {
      /* No audio is a degraded game, not a broken one. */
      return null;
    }
  }

  /**
   * Resumes the context, if the browser suspended it.
   *
   * Called from the first user gesture — the Start Race button — so the first
   * beep is not swallowed by the autoplay policy.
   */
  unlock(): void {
    const graph = this.ensure();
    if (!graph) return;
    if (graph.ctx.state === "suspended") void graph.ctx.resume();
  }

  /** Silence or restore, without tearing the graph down. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.master || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    /* A ramp, not a cut: an abrupt cut mid-cue clicks. */
    this.master.gain.setTargetAtTime(muted ? 0 : this.volume, now, 0.02);
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** The overall level, 0–1. */
  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.muted || !this.master || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.volume, now, 0.02);
  }

  /* ── One-shots ─────────────────────────────────────────────── */

  /** Plays a cue. Never throws. */
  play(cue: CarRaceCue): void {
    if (this.muted) return;

    try {
      const graph = this.ensure();
      if (!graph) return;
      if (graph.ctx.state === "suspended") void graph.ctx.resume();

      const { ctx, master } = graph;
      const volume = CUE_GAIN[cue];

      switch (cue) {
        case "countdown-3":
          this.blip(ctx, master, volume, 440, 0.16);
          break;
        case "countdown-2":
          this.blip(ctx, master, volume, 554, 0.16);
          break;
        case "countdown-1":
          this.blip(ctx, master, volume, 659, 0.16);
          break;
        case "go":
          /* Two tones, so GO cannot be mistaken for the last number. */
          this.blip(ctx, master, volume, 880, 0.34, 0);
          this.blip(ctx, master, volume * 0.8, 1320, 0.34, 0.02);
          break;
        case "skid":
          /* Tyre scrub: a band of noise that slides down. */
          this.sweep(ctx, master, volume, 1800, 420, 0.38, "bandpass");
          break;
        case "drift":
          /*
           * The finish-line drift.
           *
           * A longer, lower slide than a typing mistake, with a second band
           * under it — a car crossing the line on the brakes, not a finger
           * landing on the wrong key.
           */
          this.sweep(ctx, master, volume, 2600, 320, 0.62, "bandpass");
          this.sweep(ctx, master, volume * 0.55, 900, 180, 0.7, "lowpass");
          break;
        case "finish":
          this.chord(ctx, master, volume, [523, 659, 784], 0.5);
          this.sweep(ctx, master, volume * 0.5, 2400, 600, 0.5, "bandpass");
          break;
        case "win":
          this.chord(ctx, master, volume, [523, 659, 784, 1047], 0.75);
          break;
        case "loss":
          this.chord(ctx, master, volume, [392, 330, 262], 0.7);
          break;
        case "click":
          this.blip(ctx, master, volume, 1200, 0.035);
          break;
        case "select":
          this.blip(ctx, master, volume, 760, 0.07);
          this.blip(ctx, master, volume * 0.6, 1140, 0.09, 0.05);
          break;
      }
    } catch {
      /* Silence is a degraded game, not a broken one. */
    }
  }

  /* ── The engine ────────────────────────────────────────────── */

  /* ── The grid ──────────────────────────────────────────────────
     The engines idling while the cars wait on the start line.

     It is built the way a grid sounds: several engines, each a little out of
     tune with the others, each wandering a little in pitch, all of them
     pulsing together at a few hertz. The pulse is the "vroom-vroom"; the
     detuning is what stops it sounding like one synth.

     It is a single set of nodes for the whole grid, so the countdown cannot
     stack copies of it however many times it is asked to start.
     */
  startRevving(): void {
    if (this.muted) return;
    const graph = this.ensure();
    if (!graph) return;
    if (this.revving) return;

    try {
      const { ctx } = graph;
      const out = this.ambience;
      if (!out) return;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 620;
      filter.Q.value = 0.8;

      /* Three engines, a little out of tune with each other. */
      const bases = [50, 53.5, 57];
      const oscs: OscillatorNode[] = [];
      const lfos: OscillatorNode[] = [];

      bases.forEach((base, i) => {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = base;

        /* Each engine wanders a little, at its own rate. */
        const wander = ctx.createOscillator();
        wander.type = "sine";
        wander.frequency.value = 0.7 + i * 0.45;
        const wanderDepth = ctx.createGain();
        wanderDepth.gain.value = 5 + i * 2;
        wander.connect(wanderDepth).connect(osc.frequency);

        osc.connect(filter);
        osc.start();
        wander.start();
        oscs.push(osc);
        lfos.push(wander);
      });

      filter.connect(gain).connect(out);

      /* The pulse: the idle that makes an engine sound like an engine. */
      const pulse = ctx.createOscillator();
      pulse.type = "sine";
      pulse.frequency.value = 6.4;
      const pulseDepth = ctx.createGain();
      pulseDepth.gain.value = 0.028;
      pulse.connect(pulseDepth).connect(gain.gain);
      pulse.start();
      lfos.push(pulse);

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.35);

      this.revving = { oscs, lfos, gain };
    } catch {
      this.revving = null;
    }
  }

  /** Fades the grid away. */
  stopRevving(): void {
    const revving = this.revving;
    if (!revving || !this.ctx) return;
    this.revving = null;
    try {
      const now = this.ctx.currentTime;
      revving.gain.gain.cancelScheduledValues(now);
      revving.gain.gain.setValueAtTime(revving.gain.gain.value, now);
      revving.gain.gain.linearRampToValueAtTime(0.0001, now + 0.28);
      for (const osc of [...revving.oscs, ...revving.lfos]) {
        osc.stop(now + 0.35);
      }
    } catch {
      /* Already stopped. */
    }
  }

  /**
   * Starts the engine.
   *
   * A no-op when it is already running, so a second call cannot stack two
   * copies of the same ambience.
   */
  startEngine(): void {
    if (this.muted) return;
    const graph = this.ensure();
    if (!graph) return;
    if (this.engine) return;

    try {
      const { ctx } = graph;
      const out = this.ambience;
      if (!out) return;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 620;
      filter.Q.value = 0.7;

      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = engineHz(0);

      const osc2 = ctx.createOscillator();
      osc2.type = "square";
      osc2.frequency.value = engineHz(0) * 2;

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.35;

      osc.connect(filter);
      osc2.connect(osc2Gain).connect(filter);
      filter.connect(gain).connect(out);

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.35);

      osc.start(now);
      osc2.start(now);

      this.engine = { osc, osc2, gain, filter };
    } catch {
      this.engine = null;
    }
  }

  /** Follows the car's speed, in world pixels per second. */
  setEngineSpeed(pxPerSecond: number): void {
    if (!this.engine || !this.ctx) return;
    const hz = engineHz(pxPerSecond);
    const now = this.ctx.currentTime;
    /* A short ramp: the pitch must not step, or it ticks. */
    this.engine.osc.frequency.setTargetAtTime(hz, now, 0.1);
    this.engine.osc2.frequency.setTargetAtTime(hz * 2, now, 0.1);
    this.engine.filter.frequency.setTargetAtTime(
      420 + (hz - 48) * 2.6,
      now,
      0.12,
    );
    /* A little more of the engine when it is working. */
    this.engine.gain.gain.setTargetAtTime(
      0.045 + (hz - 48) / 200 * 0.03,
      now,
      0.15,
    );
  }

  /** Fades the engine out and stops it. */
  stopEngine(): void {
    const engine = this.engine;
    if (!engine || !this.ctx) return;
    this.engine = null;
    try {
      const now = this.ctx.currentTime;
      engine.gain.gain.cancelScheduledValues(now);
      engine.gain.gain.setValueAtTime(Math.max(engine.gain.gain.value, 0.0001), now);
      engine.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      engine.osc.stop(now + 0.4);
      engine.osc2.stop(now + 0.4);
    } catch {
      /* Already stopped. */
    }
  }

  /* ── The crowd ─────────────────────────────────────────────── */

  /**
   * Starts the stadium.
   *
   * Deliberately quiet: it is the bed the race sits on, not a feature of it.
   */
  startCrowd(): void {
    if (this.muted) return;
    const graph = this.ensure();
    if (!graph) return;
    if (this.crowd) return;

    try {
      const { ctx } = graph;
      const out = this.ambience;
      const buf = this.noise;
      if (!out || !buf) return;

      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 820;
      filter.Q.value = 0.5;

      const gain = ctx.createGain();
      gain.gain.value = 0.016;

      source.connect(filter).connect(gain).connect(out);

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.016, now + 1.2);

      source.start(now);

      this.crowd = { source, gain, filter };
    } catch {
      this.crowd = null;
    }
  }

  /** Fades the stadium out. */
  stopCrowd(): void {
    const crowd = this.crowd;
    if (!crowd || !this.ctx) return;
    this.crowd = null;
    try {
      const now = this.ctx.currentTime;
      crowd.gain.gain.cancelScheduledValues(now);
      crowd.gain.gain.setValueAtTime(crowd.gain.gain.value, now);
      crowd.gain.gain.linearRampToValueAtTime(0.0001, now + 0.6);
      crowd.source.stop(now + 0.7);
    } catch {
      /* Already stopped. */
    }
  }

  /**
   * A cheer.
   *
   * A swell of noise that rises and falls, with a couple of voices on top. It
   * is played *once* at the finish — it is never left running, and it never
   * reaches the level of the engine.
   */
  playCheer(): void {
    if (this.muted) return;
    const graph = this.ensure();
    if (!graph) return;

    try {
      const { ctx, master } = graph;
      const buf = this.noise;
      if (!buf) return;

      const now = ctx.currentTime;
      const duration = 2.4;

      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(700, now);
      filter.frequency.linearRampToValueAtTime(1500, now + duration * 0.35);
      filter.frequency.linearRampToValueAtTime(600, now + duration);
      filter.Q.value = 0.8;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.35);
      gain.gain.linearRampToValueAtTime(0.07, now + 1.3);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      source.connect(filter).connect(gain).connect(master);
      source.start(now);
      source.stop(now + duration + 0.05);

      /* Two voices over the top of the noise. */
      this.chord(ctx, master, 0.05, [523, 659], 0.9);
    } catch {
      /* Silence. */
    }
  }

  /** Stops everything the race was playing. */
  stopRace(): void {
    this.stopRevving();
    this.stopEngine();
    this.stopCrowd();
  }

  /** Frees the audio graph. */
  dispose(): void {
    this.stopRace();
    try {
      void this.ctx?.close();
    } catch {
      /* Ignore. */
    }
    this.ctx = null;
    this.master = null;
    this.ambience = null;
    this.noise = null;
  }

  /* ── Voices ────────────────────────────────────────────────── */

  /** A short tone with a soft attack and an exponential tail. */
  private blip(
    ctx: AudioContext,
    out: GainNode,
    volume: number,
    frequency: number,
    duration: number,
    delay = 0,
  ): void {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(frequency, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  /** A sequence of tones. */
  private chord(
    ctx: AudioContext,
    out: GainNode,
    volume: number,
    notes: number[],
    duration: number,
  ): void {
    const t = ctx.currentTime;
    const step = duration / Math.max(1, notes.length);

    notes.forEach((frequency, i) => {
      const at = t + i * step * 0.7;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency, at);

      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(volume, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + step * 1.4);

      osc.connect(gain).connect(out);
      osc.start(at);
      osc.stop(at + step * 1.4 + 0.03);
    });
  }

  /** A filtered noise band that slides from one frequency to another. */
  private sweep(
    ctx: AudioContext,
    out: GainNode,
    volume: number,
    from: number,
    to: number,
    duration: number,
    type: BiquadFilterType,
  ): void {
    const buf = this.noise;
    if (!buf) return;

    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + duration);
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    source.connect(filter).connect(gain).connect(out);
    source.start(t);
    source.stop(t + duration + 0.03);
  }
}

/** Two seconds of white noise, reused by every cue that needs it. */
function makeNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/** The one sound manager. */
export const carRaceSound = new CarRaceSoundManager();

export default carRaceSound;
