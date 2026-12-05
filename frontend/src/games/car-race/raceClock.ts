/**
 * How a race's time is written.
 *
 * A race lasts a minute or two, not an afternoon, so the hour group of the
 * session clock is noise: "1:04" reads as a race time in a way that
 * "00:01:04" does not. The hour only appears when a race really did run for
 * one — a practice run with a very long passage, say.
 */

/** Race time as m:ss, or h:mm:ss once it passes the hour. */
export function formatRaceClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${m}:${pad(s)}`;
}
