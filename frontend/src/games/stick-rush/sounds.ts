import clickSfx from "../../assets/click.wav";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = "sine", vol = 0.15) {
  try {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {}
}

export function playCorrect() {
  playTone(880, 0.1, "sine", 0.12);
  setTimeout(() => playTone(1100, 0.08, "sine", 0.1), 50);
}

export function playDefeat() {
  playTone(523, 0.08, "square", 0.1);
  setTimeout(() => playTone(659, 0.08, "square", 0.1), 60);
  setTimeout(() => playTone(784, 0.12, "square", 0.12), 120);
}

export function playDamage() {
  playTone(200, 0.15, "sawtooth", 0.15);
  setTimeout(() => playTone(150, 0.2, "sawtooth", 0.12), 80);
}

export function playGameOver() {
  playTone(440, 0.2, "sine", 0.15);
  setTimeout(() => playTone(370, 0.2, "sine", 0.15), 200);
  setTimeout(() => playTone(311, 0.3, "sine", 0.18), 400);
}

export function playNewBest() {
  [523, 659, 784, 1047].forEach((f, i) => {
    setTimeout(() => playTone(f, 0.15, "sine", 0.12), i * 100);
  });
}

export function playCombo(level: number) {
  const baseFreq = 600 + Math.min(level, 20) * 30;
  playTone(baseFreq, 0.06, "sine", 0.08);
}

let clickPool: HTMLAudioElement[] = [];
let clickIdx = 0;

function ensureClickPool() {
  if (clickPool.length > 0) return;
  for (let i = 0; i < 4; i++) {
    const a = new Audio(clickSfx);
    a.volume = 0.2;
    a.preload = "auto";
    clickPool.push(a);
  }
}

export function playKeypress() {
  try {
    ensureClickPool();
    const audio = clickPool[clickIdx];
    clickIdx = (clickIdx + 1) % clickPool.length;
    audio.currentTime = 0;
    void audio.play();
  } catch {}
}
