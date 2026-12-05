// Procedural Web Audio mechanical keyboard switch synthesizer ("thocky" tactile switch)
class MechanicalAudioSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.045);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const decay = Math.exp(-i / (sampleRate * 0.008));
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playKeyPress(pitchOffset = 0, isSpacebar = false): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const baseFreq = isSpacebar ? 135 : 210 + pitchOffset * 18;

    // 1. Deep PBT housing bottom-out "thock"
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, baseFreq * 0.55), now + 0.042);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(isSpacebar ? 0.16 : 0.12, now + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    // 2. Tactile stem click transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isSpacebar ? 1350 : 2100 + pitchOffset * 120, now);
    filter.Q.setValueAtTime(1.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.09, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 3. Subtle upstroke clack ~55ms later
    const upTime = now + 0.058;
    const upOsc = ctx.createOscillator();
    const upGain = ctx.createGain();
    upOsc.type = 'sine';
    upOsc.frequency.setValueAtTime(baseFreq * 1.9, upTime);
    upOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, upTime + 0.025);

    upGain.gain.setValueAtTime(0.0001, upTime);
    upGain.gain.linearRampToValueAtTime(0.035, upTime + 0.002);
    upGain.gain.exponentialRampToValueAtTime(0.0001, upTime + 0.028);

    upOsc.connect(upGain);
    upGain.connect(ctx.destination);
    upOsc.start(upTime);
    upOsc.stop(upTime + 0.032);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}

export const mechanicalAudio = new MechanicalAudioSynth();
