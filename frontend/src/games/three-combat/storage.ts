/**
 * Persistence for 3D Combat.
 *
 * Two independent records, on purpose:
 *
 *   - `SAVE_KEY` is the *run in progress*. One key, overwritten, so resuming
 *     can never produce two copies of the same fight.
 *   - `RECORDS_KEY` is the *history*. An append-only array of one row per
 *     completed paragraph, deduplicated on `${runId}#${encounter}`.
 *
 * The dedupe is the whole reason this is its own module. A record is written
 * twice — once when the encounter completes, and again when the player answers
 * the speed choice, because that answer belongs on the same row. Upserting on
 * the key makes the second write an update instead of a duplicate, so
 * refreshing, resuming and retrying all converge on one row per paragraph.
 *
 * Reads are defensive throughout: this is a browser localStorage key that any
 * version of the app, any extension, or a user with a devtools console can have
 * written something unexpected into.
 */

import type { EncounterRecord, PersonalBest, SavedRun } from "./types";

const SAVE_KEY = "typemaster.3d-combat-saved";
const RECORDS_KEY = "typemaster.3d-combat-encounters";
const PB_KEY = "typemaster.3d-combat-pb";

/** Oldest first, capped so the key cannot grow without bound. */
const MAX_RECORDS = 200;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode, quota, or a disabled store. Losing a save is survivable. */
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Ignore. */
  }
}

// ── Run in progress ──────────────────────────────────────────────

export function loadSavedRun(): SavedRun | null {
  const saved = read<SavedRun>(SAVE_KEY);
  if (!saved || typeof saved !== "object") return null;
  /* A save with no run id predates progression and cannot be keyed. */
  if (!saved.runId) return null;
  return saved;
}

export function saveRun(run: SavedRun): void {
  write(SAVE_KEY, run);
}

export function clearSavedRun(): void {
  remove(SAVE_KEY);
}

// ── Paragraph records ────────────────────────────────────────────

export function loadRecords(): EncounterRecord[] {
  const rows = read<EncounterRecord[]>(RECORDS_KEY);
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => r && typeof r === "object" && typeof r.id === "string");
}

/**
 * Inserts or updates one record.
 *
 * Returns the stored list so a caller that just wrote does not have to read it
 * straight back.
 */
export function upsertRecord(record: EncounterRecord): EncounterRecord[] {
  const rows = loadRecords();
  const at = rows.findIndex((r) => r.id === record.id);
  if (at >= 0) {
    /* Merge, so the second write (which only carries the speed answer) cannot
       blank out fields the first write set. */
    rows[at] = { ...rows[at], ...record };
  } else {
    rows.push(record);
  }
  const trimmed = rows.slice(-MAX_RECORDS);
  write(RECORDS_KEY, trimmed);
  return trimmed;
}

export function clearRecordsForRun(runId: string): void {
  write(
    RECORDS_KEY,
    loadRecords().filter((r) => r.runId !== runId),
  );
}

// ── Personal best ────────────────────────────────────────────────

export function loadPB(): PersonalBest | null {
  const pb = read<PersonalBest>(PB_KEY);
  return pb && typeof pb.score === "number" ? pb : null;
}

export function savePB(pb: PersonalBest): void {
  write(PB_KEY, pb);
}