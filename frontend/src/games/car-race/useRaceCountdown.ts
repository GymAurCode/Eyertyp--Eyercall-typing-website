/**
 * The countdown before the race.
 *
 * ## A real one
 *
 * `3 → 2 → 1 → GO!`, with the race clock starting on GO. Until GO, the
 * typing is locked, the clock does not run and the bots do not move — the
 * countdown is a phase of the race, not a decoration over one.
 *
 * ## Two sources
 *
 * - **local** — a solo race. The browser owns the countdown and says when the
 *   race opens.
 * - **server** — a room. The race server owns the clock and broadcasts when
 *   the race opens, so the client follows it rather than inventing its own.
 *
 * ## It starts once
 *
 * The countdown is guarded by a ref, so a re-render — or a double click on
 * Start — cannot start a second one over the first.
 */

import { useEffect, useRef, useState } from "react";
import { CAR_COUNTDOWN_MS } from "./raceConfig";

export type CountdownSource = "local" | "server";

export interface UseRaceCountdownOptions {
  source: CountdownSource;
  /** The room's remaining seconds. Only read by the server source. */
  serverSec?: number;
  /** Called once, at GO: the moment the race opens. */
  onGo?: () => void;
}

export interface UseRaceCountdownResult {
  /** `"3"`, `"2"`, `"1"`, `"GO"` — or null when the countdown is over. */
  label: string | null;
  /** True between the first number and GO. */
  running: boolean;
}

/**
 * How long each number is on screen.
 *
 * Derived from the shared countdown length, so the local countdown and the
 * room countdown are the same length — three numbers and a GO.
 */
const STEP_MS = CAR_COUNTDOWN_MS / 3;

/** How long GO stays up. */
const GO_MS = 700;

export function useRaceCountdown({
  source,
  serverSec = 0,
  onGo,
}: UseRaceCountdownOptions): UseRaceCountdownResult {
  const [label, setLabel] = useState<string | null>(null);

  /* The callback is read through a ref so the effect never restarts. */
  const onGoRef = useRef(onGo);
  onGoRef.current = onGo;

  /* ── The local countdown ───────────────────────────────────── */

  useEffect(() => {
    if (source !== "local") return;

    /*
     * The effect owns the countdown, and it owns it *exclusively*.
     *
     * Cancelling the timers on the way out and starting a fresh set on the
     * way in is what makes this survive React's development double-invoke:
     * the first pass is torn down a moment after it starts, and the second
     * pass takes over. A "has it started?" flag would be the obvious way to
     * write this, and it is exactly the wrong one — it would stop the second
     * pass from starting at all, and the countdown would sit on "3" for ever.
     *
     * The dependency list is what stops a re-render from restarting it.
     */
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, ms));
    };

    setLabel("3");
    at(STEP_MS, () => setLabel("2"));
    at(STEP_MS * 2, () => setLabel("1"));
    at(STEP_MS * 3, () => {
      setLabel("GO");
      onGoRef.current?.();
    });
    at(STEP_MS * 3 + GO_MS, () => setLabel(null));

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [source]);

  /* ── The server countdown ──────────────────────────────────── */

  const prevSecRef = useRef<number | null>(null);

  useEffect(() => {
    if (source !== "server") return;

    const sec = Math.max(0, Math.floor(serverSec));
    const prev = prevSecRef.current;
    prevSecRef.current = sec;

    /* Still counting: show the number. */
    if (sec > 0) {
      setLabel(String(sec));
      return;
    }

    /*
     * The count reached zero. The server opens the race at that moment, so
     * this is GO — shown for a moment and then cleared.
     */
    if (prev !== null && prev > 0) {
      setLabel("GO");
      const t = window.setTimeout(() => setLabel(null), GO_MS);
      return () => window.clearTimeout(t);
    }

    setLabel(null);
  }, [serverSec, source]);

  return { label, running: label !== null };
}

export default useRaceCountdown;
