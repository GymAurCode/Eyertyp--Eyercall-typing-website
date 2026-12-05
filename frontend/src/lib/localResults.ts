/**
 * Local result store.
 *
 * Tests that the server cannot store — custom text, quotes, anything over the
 * backend's 600s / 500 word limits, and every run made while signed out — are
 * kept here so the Statistics page can show them alongside server data.
 *
 * Entries are capped so an offline session cannot grow localStorage without
 * bound; the oldest are dropped first.
 */

const STORAGE_KEY = "typeforge.local_results";
const MAX_ENTRIES = 200;

export interface LocalResult {
  /** Epoch milliseconds. */
  createdAt: string;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  mode: string;
  durationSeconds: number | null;
  wordCount: number | null;
  punctuation: boolean;
  numbers: boolean;
  elapsedMs: number;
}

function isLocalResult(value: unknown): value is LocalResult {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.createdAt === "string" &&
    typeof r.wpm === "number" &&
    typeof r.accuracy === "number" &&
    typeof r.mode === "string"
  );
}

export function readLocalResults(): LocalResult[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLocalResult);
  } catch {
    return [];
  }
}

function writeLocalResults(results: LocalResult[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
  } catch {
    // Quota exceeded or storage disabled: drop the oldest and retry once.
    try {
      const trimmed = results.slice(0, Math.floor(MAX_ENTRIES / 2));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      /* give up silently — the in-memory result still shows on screen */
    }
  }
}

/** Appends a result, newest first, capping the stored history. */
export function saveLocalResult(result: LocalResult): void {
  const existing = readLocalResults();
  const next = [result, ...existing].slice(0, MAX_ENTRIES);
  writeLocalResults(next);
}

export function clearLocalResults(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear */
  }
}

/**
 * Removes locally-stored results that the server has since accepted, so a
 * signed-in user does not see the same run twice.
 */
export function reconcileLocalResults(serverCreatedAt: string[]): void {
  const server = new Set(serverCreatedAt);
  const remaining = readLocalResults().filter(
    (r) => !server.has(r.createdAt),
  );
  writeLocalResults(remaining);
}
