import type { Settings } from "./types";

/*
 * Original, entirely synthesised audio.
 *
 * No sample files means no licensing paper trail and no multi-megabyte
 * downloads, and it lets every shot be slightly different. The graph is:
 *
 *   sfx gain ─┐
 *   music gain┼─ master gain ─ compressor ─ destination
 *   ambience ─┘
 *
 * Nothing is created until `unlock()` is called from a real user gesture, so
 * browsers never block the context.
 */

type Bus = "sfx" | "music" | "ambient";

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private ambient: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private settings: Settings | null = null;

  private musicTimer: number | null = null;
  private ambientTimer: number | null = null;
  private nextMusicTime = 0;
  private musicStep = 0;
  private intensity = 0;
  private stopped = false;
  private ambientNodes: AudioNode[] = [];
  private ducked = false;

  get ready(): boolean {
    return Boolean(this.ctx && this.ctx.state === "running");
  }

  unlock(settings: Settings): void {
    this.settings = settings;
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      this.applyVolumes();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 22;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.22;
    compressor.connect(ctx.destination);

    const master = ctx.createGain();
    master.connect(compressor);
    this.master = master;

    const sfx = ctx.createGain();
    sfx.connect(master);
    this.sfx = sfx;

    const music = ctx.createGain();
    music.connect(master);
    this.music = music;

    const ambience = ctx.createGain();
    ambience.connect(master);
    this.ambient = ambience;

    this.noise = this.makeNoise();
    this.applyVolumes();
    this.startAmbient("menu");
    this.startMusic(0);
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.settings || !this.master || !this.sfx || !this.music || !this.ambient) {
      return;
    }
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.master, now, 0.05);
    this.sfx.gain.setTargetAtTime(this.settings.sfx * 0.75, now, 0.05);
    this.music.gain.setTargetAtTime(this.settings.music * (this.ducked ? 0.25 : 1), now, 0.08);
    this.ambient.gain.setTargetAtTime(0.5 + this.settings.sfx * 0.5, now, 0.1);
  }

  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    this.applyVolumes();
  }

  suspend(): void {
    if (!this.ctx) return;
    void this.ctx.suspend();
  }

  resume(): void {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  dispose(): void {
    this.stopped = true;
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    if (this.ambientTimer !== null) window.clearTimeout(this.ambientTimer);
    this.musicTimer = null;
    this.ambientTimer = null;
    for (const node of this.ambientNodes) {
      try {
        (node as OscillatorNode).stop?.();
      } catch {
        /* already stopped */
      }
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.ambientNodes = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.master = null;
    this.sfx = null;
    this.music = null;
    this.ambient = null;
    this.noise = null;
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // Slight low-frequency bias makes the noise sound like air, not static.
      last = (last + 0.02 * white) / 1.02;
      data[i] = white * 0.7 + last * 0.6;
    }
    return buffer;
  }

  private get t(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private panner(pan: number): StereoPannerNode | null {
    if (!this.ctx) return null;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    return p;
  }

  private bus(name: Bus): AudioNode | null {
    return name === "sfx" ? this.sfx : name === "music" ? this.music : this.ambient;
  }

  private env(
    gain: GainNode,
    peak: number,
    attack: number,
    decay: number,
    when: number,
  ): void {
    gain.gain.cancelScheduledValues(when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  }

  private noiseBurst(options: {
    when?: number;
    dur: number;
    gain: number;
    freq: number;
    q?: number;
    type?: BiquadFilterType;
    pan?: number;
    bus?: Bus;
  }): void {
    const ctx = this.ctx;
    const noise = this.noise;
    if (!ctx || !noise) return;
    const when = options.when ?? this.t;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = options.type ?? "bandpass";
    filter.frequency.setValueAtTime(options.freq, when);
    filter.Q.value = options.q ?? 0.8;
    const gain = ctx.createGain();
    const pan = this.panner(options.pan ?? 0);
    source.connect(filter).connect(gain);
    if (pan) gain.connect(pan);
    const output = this.bus(options.bus ?? "sfx");
    if (!output) return;
    (pan ?? gain).connect(output);
    this.env(gain, options.gain, 0.004, options.dur, when);
    source.start(when);
    source.stop(when + options.dur + 0.05);
  }

  private tone(options: {
    when?: number;
    freq: number;
    endFreq?: number;
    dur: number;
    gain: number;
    type?: OscillatorType;
    pan?: number;
    bus?: Bus;
    attack?: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const when = options.when ?? this.t;
    const osc = ctx.createOscillator();
    osc.type = options.type ?? "sine";
    osc.frequency.setValueAtTime(options.freq, when);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFreq),
        when + options.dur,
      );
    }
    const gain = ctx.createGain();
    const pan = this.panner(options.pan ?? 0);
    osc.connect(gain);
    if (pan) gain.connect(pan);
    const output = this.bus(options.bus ?? "sfx");
    if (!output) return;
    (pan ?? gain).connect(output);
    this.env(gain, options.gain, options.attack ?? 0.005, options.dur, when);
    osc.start(when);
    osc.stop(when + options.dur + 0.08);
  }

  /* ── Weapons ─────────────────────────────────────────────────────────── */

  playerShot(): void {
    const t = this.t;
    this.noiseBurst({ when: t, dur: 0.16, gain: 0.5, freq: 1400, q: 0.6, type: "highpass" });
    this.noiseBurst({ when: t, dur: 0.35, gain: 0.22, freq: 320, q: 0.5, type: "lowpass" });
    this.tone({ when: t, freq: 150, endFreq: 48, dur: 0.22, gain: 0.42, type: "triangle" });
    this.tone({ when: t, freq: 2600, endFreq: 900, dur: 0.05, gain: 0.12, type: "square" });
  }

  enemyShot(distance: number, pan: number, heavy = false): void {
    const t = this.t;
    const near = Math.max(0.18, 1 - distance / 60);
    this.noiseBurst({
      when: t,
      dur: heavy ? 0.26 : 0.14,
      gain: 0.3 * near,
      freq: heavy ? 900 : 1500,
      q: 0.7,
      type: "bandpass",
      pan,
    });
    this.tone({
      when: t,
      freq: heavy ? 90 : 130,
      endFreq: 40,
      dur: 0.2,
      gain: 0.22 * near,
      type: "triangle",
      pan,
    });
  }

  sniperShot(distance: number, pan: number): void {
    const t = this.t;
    const near = Math.max(0.25, 1 - distance / 80);
    this.noiseBurst({ when: t, dur: 0.4, gain: 0.45 * near, freq: 2200, q: 0.5, type: "highpass", pan });
    this.tone({ when: t, freq: 90, endFreq: 34, dur: 0.5, gain: 0.3 * near, type: "sawtooth", pan });
  }

  impact(pan = 0): void {
    this.noiseBurst({ dur: 0.07, gain: 0.18, freq: 2400, q: 0.7, type: "highpass", pan });
    this.tone({ freq: 520, endFreq: 180, dur: 0.06, gain: 0.08, type: "triangle", pan });
  }

  bulletFlyby(pan: number): void {
    const t = this.t;
    const source = this.ctx?.createBufferSource();
    if (!source || !this.noise) return;
    source.buffer = this.noise;
    const filter = this.ctx!.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(1700, t);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    const gain = this.ctx!.createGain();
    const p = this.panner(pan);
    source.connect(filter).connect(gain);
    if (p) gain.connect(p);
    (p ?? gain).connect(this.sfx!);
    this.env(gain, 0.14, 0.01, 0.24, t);
    source.start(t);
    source.stop(t + 0.3);
  }

  reload(): void {
    const t = this.t;
    for (const [offset, freq, gain] of [
      [0.02, 1800, 0.08],
      [0.35, 1200, 0.06],
      [1.05, 1500, 0.09],
      [1.42, 900, 0.07],
    ] as const) {
      this.tone({ when: t + offset, freq, endFreq: freq * 0.6, dur: 0.03, gain, type: "square" });
      this.noiseBurst({ when: t + offset, dur: 0.03, gain: 0.05, freq, q: 2 });
    }
  }

  dodge(): void {
    const t = this.t;
    this.noiseBurst({ when: t, dur: 0.38, gain: 0.16, freq: 380, q: 0.7, type: "bandpass" });
    this.tone({ when: t, freq: 220, endFreq: 90, dur: 0.32, gain: 0.06, type: "sine" });
  }

  hitPlayer(): void {
    const t = this.t;
    this.tone({ when: t, freq: 70, endFreq: 30, dur: 0.35, gain: 0.4, type: "sine" });
    this.noiseBurst({ when: t, dur: 0.16, gain: 0.22, freq: 500, q: 0.4, type: "lowpass" });
    this.tone({ when: t + 0.05, freq: 1410, endFreq: 1400, dur: 0.18, gain: 0.03, type: "sine" });
  }

  enemyHit(): void {
    this.noiseBurst({ dur: 0.08, gain: 0.16, freq: 900, q: 0.5, type: "bandpass" });
    this.tone({ freq: 180, endFreq: 80, dur: 0.08, gain: 0.12, type: "triangle" });
  }

  enemyDeath(big = false): void {
    const t = this.t;
    this.tone({ when: t, freq: big ? 130 : 180, endFreq: 40, dur: 0.5, gain: big ? 0.3 : 0.15, type: "sawtooth" });
    this.noiseBurst({ when: t, dur: 0.3, gain: big ? 0.25 : 0.12, freq: 420, q: 0.5, type: "lowpass" });
  }

  explosion(): void {
    const t = this.t;
    this.noiseBurst({ when: t, dur: 1.1, gain: 0.55, freq: 700, q: 0.3, type: "lowpass" });
    this.tone({ when: t, freq: 110, endFreq: 24, dur: 0.9, gain: 0.5, type: "sine" });
    this.noiseBurst({ when: t, dur: 0.3, gain: 0.3, freq: 2600, q: 0.5, type: "highpass" });
  }

  /* ── Typing feedback ─────────────────────────────────────────────────── */

  key(correct = true): void {
    if (correct) {
      this.noiseBurst({ dur: 0.025, gain: 0.035, freq: 2600 + Math.random() * 700, q: 3, type: "bandpass" });
    } else {
      this.tone({ freq: 150, endFreq: 110, dur: 0.08, gain: 0.06, type: "square" });
    }
  }

  error(): void {
    this.tone({ freq: 170, endFreq: 120, dur: 0.1, gain: 0.07, type: "square" });
  }

  wordComplete(): void {
    const t = this.t;
    this.tone({ when: t, freq: 720, dur: 0.06, gain: 0.05, type: "triangle" });
    this.tone({ when: t + 0.05, freq: 1080, dur: 0.08, gain: 0.04, type: "triangle" });
  }

  combo(level: number): void {
    const t = this.t;
    const base = 520 + Math.min(8, level) * 55;
    [0, 0.06, 0.12].forEach((offset, index) => {
      this.tone({ when: t + offset, freq: base * (1 + index * 0.25), dur: 0.1, gain: 0.04, type: "triangle" });
    });
  }

  footprint(pan = 0): void {
    this.noiseBurst({ dur: 0.09, gain: 0.035, freq: 180, q: 0.5, type: "lowpass", pan });
    this.tone({ freq: 62, endFreq: 42, dur: 0.08, gain: 0.03, type: "sine" });
  }

  uiClick(): void {
    this.tone({ freq: 880, endFreq: 620, dur: 0.05, gain: 0.05, type: "triangle" });
  }

  uiHover(): void {
    this.tone({ freq: 1300, dur: 0.025, gain: 0.018, type: "sine" });
  }

  waveClear(): void {
    const t = this.t;
    [392, 523.25, 659.25].forEach((freq, index) => {
      this.tone({ when: t + index * 0.1, freq, dur: 0.3, gain: 0.055, type: "triangle" });
    });
  }

  missionComplete(): void {
    const t = this.t;
    [261.63, 329.63, 392, 523.25, 659.25].forEach((freq, index) => {
      this.tone({ when: t + index * 0.12, freq, dur: 0.45, gain: 0.06, type: "triangle" });
      this.tone({ when: t + index * 0.12, freq: freq / 2, dur: 0.5, gain: 0.04, type: "sine" });
    });
  }

  playerDeath(): void {
    const t = this.t;
    this.tone({ when: t, freq: 160, endFreq: 40, dur: 1.4, gain: 0.2, type: "sawtooth" });
    this.noiseBurst({ when: t, dur: 1.2, gain: 0.12, freq: 300, q: 0.3, type: "lowpass" });
  }

  bossIntro(): void {
    const t = this.t;
    this.tone({ when: t, freq: 55, dur: 2.4, gain: 0.18, type: "sawtooth" });
    this.tone({ when: t + 0.2, freq: 82.4, dur: 2.2, gain: 0.12, type: "triangle" });
    this.tone({ when: t + 1.1, freq: 60, endFreq: 45, dur: 1.5, gain: 0.15, type: "sawtooth" });
    this.noiseBurst({ when: t, dur: 2.2, gain: 0.06, freq: 180, q: 0.6, type: "lowpass" });
  }

  phaseChange(): void {
    const t = this.t;
    this.tone({ when: t, freq: 90, endFreq: 55, dur: 0.5, gain: 0.16, type: "square" });
    this.noiseBurst({ when: t, dur: 0.4, gain: 0.12, freq: 600, q: 0.5, type: "bandpass" });
  }

  /* ── Ambience ────────────────────────────────────────────────────────── */

  startAmbient(theme: string): void {
    if (!this.ctx || !this.ambient || !this.noise) return;
    if (this.ambientTimer !== null) window.clearTimeout(this.ambientTimer);
    for (const node of this.ambientNodes) {
      try {
        (node as OscillatorNode).stop?.();
      } catch {
        /* ignore */
      }
      node.disconnect();
    }
    this.ambientNodes = [];

    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    const config =
      theme === "desert"
        ? { freq: 620, gain: 0.055 }
        : theme === "night"
          ? { freq: 240, gain: 0.03 }
          : theme === "fortress"
            ? { freq: 300, gain: 0.045 }
            : theme === "menu"
              ? { freq: 420, gain: 0.035 }
              : { freq: 380, gain: 0.04 };
    filter.frequency.value = config.freq;
    const gain = this.ctx.createGain();
    gain.gain.value = config.gain;
    source.connect(filter).connect(gain).connect(this.ambient);
    source.start();
    this.ambientNodes.push(source, filter, gain);

    // Slow wind movement.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = config.gain * 0.35;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();
    this.ambientNodes.push(lfo, lfoGain);

    const distant = () => {
      if (this.stopped || !this.ctx) return;
      const pan = Math.random() * 1.6 - 0.8;
      if (Math.random() < 0.55) {
        this.noiseBurst({
          dur: 0.6 + Math.random() * 0.8,
          gain: 0.025,
          freq: 140 + Math.random() * 120,
          q: 0.4,
          type: "lowpass",
          pan,
          bus: "ambient",
        });
      } else {
        this.tone({
          when: this.t,
          freq: 70 + Math.random() * 40,
          endFreq: 40,
          dur: 0.9,
          gain: 0.018,
          type: "sine",
          pan,
          bus: "ambient",
        });
      }
      const delay = 3000 + Math.random() * 6500;
      this.ambientTimer = window.setTimeout(distant, delay);
    };
    this.ambientTimer = window.setTimeout(distant, 2500);
  }

  /* ── Music ───────────────────────────────────────────────────────────── */

  startMusic(intensity: number): void {
    if (!this.ctx) return;
    this.intensity = intensity;
    if (this.musicTimer !== null) return;
    this.nextMusicTime = this.ctx.currentTime + 0.1;
    this.musicStep = 0;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 180);
  }

  setMusicIntensity(intensity: number): void {
    this.intensity = intensity;
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const stepDur = 0.195;
    while (this.nextMusicTime < ctx.currentTime + 0.45) {
      const step = this.musicStep;
      const when = this.nextMusicTime;
      const bar = Math.floor(step / 16) % 4;
      const chords: number[][] = [
        [73.42, 110.0, 174.61],
        [58.27, 87.31, 146.83],
        [49.0, 73.42, 116.54],
        [55.0, 82.41, 130.81],
      ];
      const chord = chords[bar];
      const inBar = step % 16;

      if (inBar === 0) {
        for (const [index, freq] of chord.entries()) {
          this.pad(freq, 3.1, 0.018 + index * 0.004, when);
        }
      }
      if (inBar === 0 || inBar === 6 || inBar === 10) {
        this.tone({
          when,
          freq: chord[0] / 2,
          endFreq: chord[0] / 2.2,
          dur: 0.35,
          gain: 0.045,
          type: "triangle",
          bus: "music",
        });
      }
      if (this.intensity >= 1 && inBar % 2 === 0) {
        this.noiseBurst({
          when,
          dur: 0.035,
          gain: 0.012,
          freq: 6800,
          q: 1.2,
          type: "highpass",
          bus: "music",
        });
      }
      if (this.intensity >= 2 && inBar % 4 === 2) {
        this.tone({
          when,
          freq: chord[2] * 2,
          dur: 0.08,
          gain: 0.015,
          type: "square",
          bus: "music",
        });
      }
      if (this.intensity >= 2 && inBar % 8 === 4) {
        this.noiseBurst({
          when,
          dur: 0.1,
          gain: 0.05,
          freq: 160,
          q: 0.4,
          type: "lowpass",
          bus: "music",
        });
      }

      this.nextMusicTime += stepDur;
      this.musicStep = (step + 1) % 64;
    }
  }

  private pad(freq: number, dur: number, gainValue: number, when: number): void {
    if (!this.ctx || !this.music) return;
    for (const detune of [-5, 5]) {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(gainValue, when + 0.6);
      gain.gain.linearRampToValueAtTime(gainValue * 0.7, when + dur - 0.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(filter).connect(gain).connect(this.music);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    }
  }
}
