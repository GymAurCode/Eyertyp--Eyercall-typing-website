import clickSfx from "../assets/click.wav";

/**
 * Low-latency typing click sound system.
 * Uses an HTMLAudioElement pool for rapid concurrent playback.
 * Handles browser autoplay restrictions via user gesture unlock.
 */

const POOL_SIZE = 6;
const pool: HTMLAudioElement[] = [];
let index = 0;
let unlocked = false;

function ensurePool(): void {
  if (pool.length > 0) return;
  for (let i = 0; i < POOL_SIZE; i++) {
    const a = new Audio(clickSfx);
    a.volume = 0.25;
    a.preload = "auto";
    pool.push(a);
  }
}

function tryUnlock(): void {
  if (unlocked) return;
  ensurePool();
  for (const a of pool) {
    a.currentTime = 0;
    // `play()` returns a Promise per spec, but older Safari and jsdom return
    // undefined — calling `.then` on it threw an unhandled TypeError on the
    // very first keypress, which surfaced as a console error on page load.
    const played = a.play() as Promise<void> | undefined;
    if (!played || typeof played.then !== "function") return;
    played
      .then(() => {
        unlocked = true;
        a.pause();
        a.currentTime = 0;
      })
      .catch(() => {});
  }
}

export function unlockAudio(): void {
  tryUnlock();
}

export function playClick(): void {
  try {
    ensurePool();
    tryUnlock();
    const audio = pool[index];
    index = (index + 1) % POOL_SIZE;
    audio.currentTime = 0;
    void audio.play();
  } catch {}
}
