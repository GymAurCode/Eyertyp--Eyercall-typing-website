/**
 * The player's average typing speed.
 *
 * Both timed-phase games offer a "match my average" bot difficulty, and both
 * need the same number to resolve it. It lives here rather than in either game
 * because it is a fact about the player's typing, not about any game.
 *
 * Synchronous by design: a lobby must be able to render the difficulty label
 * ("Match my average (57)") on its first paint, and a network round trip cannot
 * be awaited before the page is useful. The local figure is therefore always
 * available and the account figure refines it afterwards.
 */

import { useAuthStore } from "../stores/authStore";
import { statsApi } from "../api/endpoints";
import { readLocalResults } from "./localResults";

let cachedAverageWpm = 0;

/**
 * The player's average WPM, synchronously.
 *
 * Returns the cached account figure if `refreshAverageWpm` has already fetched
 * one, and otherwise averages the locally saved results — which is all a guest
 * has. 0 when there is no history at all, which the callers treat as "fall back
 * to the medium band" rather than "match zero WPM".
 */
export function averageWpm(): number {
  if (cachedAverageWpm > 0) return cachedAverageWpm;

  const local = readLocalResults();
  if (local.length === 0) return 0;

  return Math.round(
    local.reduce((sum, r) => sum + (Number.isFinite(r.wpm) ? r.wpm : 0), 0) /
      local.length,
  );
}

/**
 * Refreshes the cached average from the account summary.
 *
 * Fire-and-forget: the lobby must never block on the network, and a failure here
 * costs nothing because the local fallback above already produced a usable
 * number. Returns the figure it settled on.
 */
export async function refreshAverageWpm(): Promise<number> {
  if (!useAuthStore.getState().user) return averageWpm();

  try {
    const summary = await statsApi.summary();
    if (Number.isFinite(summary?.avg_wpm) && summary.avg_wpm > 0) {
      cachedAverageWpm = Math.round(summary.avg_wpm);
    }
  } catch {
    // Offline or signed out mid-flight. The local average stands.
  }

  return averageWpm();
}

/** Test hook: drops the cached account figure. */
export function resetAverageWpmCache(): void {
  cachedAverageWpm = 0;
}

/** Current signed-in user id, recorded with progress for later merging. */
export function currentUserId(): string | null {
  return useAuthStore.getState().user?.id ?? null;
}