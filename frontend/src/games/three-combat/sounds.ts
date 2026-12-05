/**
 * Audio.
 *
 * Everything is synthesised — no audio files to ship, decode or fail to load,
 * and no request per shot. Each cue is built from a short envelope plus a noise
 * burst, which is enough to make a rifle round read as a rifle round without
 * dragging in a sample library.
 *
 * Every function is wrapped: audio is a garnish, and a blocked `AudioContext`
 * (autoplay policy, no output device) must never take the game down with it.
 */

import clickSfx from "../../assets/click.wav";

let audioCtx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

let clickPool: HTMLAudioElement[] = [];
let clickIdx = 0;

/**
 * The typing click, imported rather than pointed at.
 *
 * This used to be `new Audio("/src/assets/click.wav")` — a path that only
 * exists inside the Vite dev server. In a production build that URL 404s, so
 * every keypress called `play()` on an element with no decodable source: the
 * click was silent and each keystroke raised an unhandled `NotSupportedError`.
 * Importing the asset hands the bundler a hashed URL and a copy in `dist`, the
 * same way the typing test and Stick Rush already load it.
 */
const CLICK_SRC = clickSfx;

function getCtx(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
      master = audioCtx.createGain();
      master.gain.value = 0.55;
      master.connect(audioCtx.destination);
    }
    /* Browsers start the context suspended until a gesture. */
    if (audioCtx.state === "suspended") void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

/** White noise, cached. The body of every impact and report in the game. */
function getNoise(ctx: AudioContext): AudioBuffer | null {
  try {
    if (!noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  } catch {
    return null;
  }
}

/** One pitched blip with an exponential tail. */
function tone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  vol = 0.1,
  endFreq?: number,
): void {
  const ctx = getCtx();
  if (!ctx || !master) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    /* A dropped sound is never worth an exception. */
  }
}

/** A filtered noise burst — the transient that makes a hit sound like a hit. */
function burst(
  duration: number,
  vol: number,
  filterFrom: number,
  filterTo: number,
  type: BiquadFilterType = "bandpass",
): void {
  const ctx = getCtx();
  if (!ctx || !master) return;
  const buf = getNoise(ctx);
  if (!buf) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterFrom, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration + 0.02);
  } catch {
    /* Ignore. */
  }
}

function initClickPool(): void {
  if (clickPool.length > 0) return;
  try {
    for (let i = 0; i < 4; i++) {
      const a = new Audio(CLICK_SRC);
      a.volume = 0.12;
      a.preload = "auto";
      clickPool.push(a);
    }
  } catch {
    clickPool = [];
  }
}

// ── Cues ──────────────────────────────────────────────────────────

export function playKeypress(): void {
  initClickPool();
  if (clickPool.length === 0) return;
  const a = clickPool[clickIdx % clickPool.length];
  clickIdx++;
  try {
    a.currentTime = 0;
    /*
     * `play()` returns a promise that rejects — legitimately — when autoplay is
     * blocked or the element has no decodable source. Swallowing it here is the
     * point: a rejected play() on every keystroke is an unhandled rejection per
     * character, which is both console noise and a measurable cost during
     * exactly the activity this game is built around.
     */
    void a.play()?.catch(() => {});
  } catch {
    /* Ignore. */
  }
}

/** The player's carbine: a low crack over a short noise transient. */
export function playPlayerShoot(): void {
  burst(0.07, 0.22, 2600, 500, "bandpass");
  tone(180, 0.09, "square", 0.07, 70);
}

/** An enemy's weapon: darker and further away, so the player can tell sides. */
export function playEnemyShoot(): void {
  burst(0.09, 0.13, 1500, 260, "lowpass");
  tone(120, 0.11, "sawtooth", 0.045, 55);
}

/** A round landing on armour — bright, short, no ring. */
export function playEnemyHit(): void {
  burst(0.045, 0.16, 3400, 900, "bandpass");
}

/** The elimination itself: a thud plus a descending pair, so it reads as final. */
export function playEnemyDeath(): void {
  burst(0.14, 0.2, 1200, 160, "lowpass");
  tone(420, 0.1, "triangle", 0.07, 190);
  window.setTimeout(() => tone(300, 0.14, "triangle", 0.05, 120), 70);
}

export function playPlayerDamage(): void {
  burst(0.16, 0.2, 700, 120, "lowpass");
  tone(90, 0.2, "sawtooth", 0.08, 48);
}

export function playCombo(combo: number): void {
  tone(520 + Math.min(combo, 24) * 18, 0.07, "sine", 0.05, 700 + Math.min(combo, 24) * 18);
}

/** Encounter cleared. Three rising tones, clearly a milestone. */
export function playEncounterComplete(): void {
  [0, 90, 180].forEach((d, i) => {
    window.setTimeout(() => tone(520 + i * 130, 0.13, "sine", 0.06), d);
  });
}

export function playGameOver(): void {
  tone(220, 0.28, "sawtooth", 0.07, 90);
  window.setTimeout(() => tone(150, 0.4, "sawtooth", 0.05, 60), 220);
}

export function playNewPB(): void {
  [0, 80, 160, 240].forEach((d, i) => {
    window.setTimeout(() => tone(440 + i * 90, 0.12, "sine", 0.055), d);
  });
}

export function playSpeedUp(): void {
  [0, 70].forEach((d, i) => {
    window.setTimeout(() => tone(440 * Math.pow(1.26, i * 2), 0.11, "triangle", 0.06), d);
  });
}

/** Frees the audio graph when the page unmounts. */
export function dispose(): void {
  try {
    void audioCtx?.close();
  } catch {
    /* Ignore. */
  }
  audioCtx = null;
  master = null;
  noiseBuffer = null;
}