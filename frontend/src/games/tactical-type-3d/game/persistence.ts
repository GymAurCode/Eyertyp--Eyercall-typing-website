import type {
  Checkpoint,
  LevelBest,
  Profile,
  RunSummary,
  Settings,
} from "./types";

const SETTINGS_KEY = "tt3d.settings.v1";
const PROFILE_KEY = "tt3d.profile.v1";
const CHECKPOINT_KEY = "tt3d.checkpoint.v1";

export const DEFAULT_SETTINGS: Settings = {
  quality: "high",
  master: 0.8,
  music: 0.45,
  sfx: 0.85,
  screenShake: true,
  showFps: false,
  highContrast: false,
};

export const DEFAULT_PROFILE: Profile = {
  version: 1,
  callsign: "OPERATOR",
  xp: 0,
  totalKills: 0,
  bestScore: 0,
  highestCombo: 0,
  totalCorrectChars: 0,
  totalTypedChars: 0,
  wpmSum: 0,
  runCount: 0,
  totalPlayMs: 0,
  missionsCompleted: 0,
  wordsTyped: 0,
  damageTaken: 0,
  levelBests: {},
  updatedAt: 0,
};

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode or a full quota: the session still works without a save. */
  }
}

export function loadSettings(): Settings {
  const stored = readJson<Partial<Settings>>(SETTINGS_KEY);
  if (!stored) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    quality:
      stored.quality === "low" ||
      stored.quality === "medium" ||
      stored.quality === "high"
        ? stored.quality
        : DEFAULT_SETTINGS.quality,
    master: clamp01(stored.master ?? DEFAULT_SETTINGS.master),
    music: clamp01(stored.music ?? DEFAULT_SETTINGS.music),
    sfx: clamp01(stored.sfx ?? DEFAULT_SETTINGS.sfx),
    screenShake: stored.screenShake ?? DEFAULT_SETTINGS.screenShake,
    showFps: stored.showFps ?? DEFAULT_SETTINGS.showFps,
    highContrast: stored.highContrast ?? DEFAULT_SETTINGS.highContrast,
  };
}

export function saveSettings(settings: Settings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function loadProfile(): Profile {
  const stored = readJson<Partial<Profile>>(PROFILE_KEY);
  if (!stored) return { ...DEFAULT_PROFILE };
  return {
    ...DEFAULT_PROFILE,
    ...stored,
    version: 1,
    callsign: sanitizeCallsign(stored.callsign ?? DEFAULT_PROFILE.callsign),
    levelBests: stored.levelBests ?? {},
    updatedAt: stored.updatedAt ?? 0,
  };
}

export function saveProfile(profile: Profile): void {
  writeJson(PROFILE_KEY, { ...profile, updatedAt: Date.now() });
}

export function resetProfile(): Profile {
  const fresh = { ...DEFAULT_PROFILE, updatedAt: Date.now() };
  saveProfile(fresh);
  clearCheckpoint();
  return fresh;
}

export function sanitizeCallsign(value: string): string {
  const cleaned = value
    .replace(/[^a-z0-9 _-]/gi, "")
    .trim()
    .slice(0, 14)
    .toUpperCase();
  return cleaned || DEFAULT_PROFILE.callsign;
}

export function playerLevelForXp(xp: number): number {
  return 1 + Math.floor(Math.max(0, xp) / 1200);
}

export function xpProgress(xp: number): { into: number; need: number } {
  const into = Math.max(0, xp) % 1200;
  return { into, need: 1200 };
}

export function rankForRun(
  completed: boolean,
  accuracy: number,
  hpRatio: number,
  score: number,
): string {
  if (!completed) return "D";
  const points =
    accuracy * 0.55 +
    hpRatio * 100 * 0.25 +
    Math.min(20, score / 900) * 0.2;
  if (points >= 88) return "S";
  if (points >= 76) return "A";
  if (points >= 62) return "B";
  return "C";
}

export function xpForRun(summary: RunSummary): number {
  const base =
    summary.score * 0.12 +
    summary.kills * 18 +
    summary.wordsTyped * 4 +
    (summary.completed ? 420 : 60) +
    summary.accuracy * 2.5;
  return Math.max(20, Math.round(base));
}

/**
 * Fold a finished run into the profile. Returns the updated profile plus the
 * XP the run earned, so the completion screen can animate it before it lands.
 */
export function applyRun(
  profile: Profile,
  summary: RunSummary,
): { profile: Profile; xpGained: number } {
  const best = profile.levelBests[String(summary.levelId)];
  const nextBest: LevelBest = {
    score: Math.max(best?.score ?? 0, summary.score),
    wpm: Math.max(best?.wpm ?? 0, summary.wpm),
    accuracy: Math.max(best?.accuracy ?? 0, summary.accuracy),
    combo: Math.max(best?.combo ?? 0, summary.bestCombo),
    cleared: Boolean(best?.cleared || summary.completed),
    rank: pickBetterRank(best?.rank, summary.rank),
    missions: (best?.missions ?? 0) + (summary.completed ? 1 : 0),
  };

  const xpGained = xpForRun(summary);
  const next: Profile = {
    ...profile,
    xp: profile.xp + xpGained,
    totalKills: profile.totalKills + summary.kills,
    bestScore: Math.max(profile.bestScore, summary.score),
    highestCombo: Math.max(profile.highestCombo, summary.bestCombo),
    totalCorrectChars: profile.totalCorrectChars + summary.typedCorrect,
    totalTypedChars: profile.totalTypedChars + summary.typedTotal,
    wpmSum: profile.wpmSum + summary.wpm,
    runCount: profile.runCount + 1,
    totalPlayMs: profile.totalPlayMs + summary.playMs,
    missionsCompleted:
      profile.missionsCompleted + (summary.completed ? 1 : 0),
    wordsTyped: profile.wordsTyped + summary.wordsTyped,
    damageTaken: profile.damageTaken + summary.damageTaken,
    levelBests: { ...profile.levelBests, [String(summary.levelId)]: nextBest },
    updatedAt: Date.now(),
  };
  saveProfile(next);
  return { profile: next, xpGained };
}

function pickBetterRank(a?: string, b?: string): string {
  const order = ["D", "C", "B", "A", "S"];
  const ai = order.indexOf(a ?? "D");
  const bi = order.indexOf(b ?? "D");
  return order[Math.max(ai, bi, 0)] ?? "D";
}

export function loadCheckpoint(): Checkpoint | null {
  const cp = readJson<Checkpoint>(CHECKPOINT_KEY);
  if (!cp || typeof cp.levelId !== "number") return null;
  return cp;
}

export function saveCheckpoint(cp: Checkpoint): void {
  writeJson(CHECKPOINT_KEY, cp);
}

export function clearCheckpoint(): void {
  try {
    localStorage.removeItem(CHECKPOINT_KEY);
  } catch {
    /* ignore */
  }
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}
