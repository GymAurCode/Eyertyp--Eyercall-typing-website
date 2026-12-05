/**
 * Persistence for a test result that could not be saved.
 *
 * The keystroke log is kept in sessionStorage so a failed submit can be
 * retried after a reload — the server replays these exact events, so the
 * recovered result is identical to the one the user just typed.
 */

const PENDING_KEY = "typeforge.pending_result";

export interface PendingResult {
  sessionId: string;
  events: Array<{ k: string; t: "c" | "b"; ms: number }>;
}

export function readPending(): PendingResult | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingResult>;
    // Reject anything that isn't a usable log.
    if (!parsed.sessionId || !Array.isArray(parsed.events)) return null;
    return { sessionId: parsed.sessionId, events: parsed.events };
  } catch {
    return null;
  }
}

export function writePending(pending: PendingResult): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    /* storage unavailable — the retry button still works this session */
  }
}

export function clearPending(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* nothing to clear */
  }
}
