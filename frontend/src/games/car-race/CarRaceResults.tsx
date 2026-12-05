/**
 * Car race results.
 *
 * Podium for the top three, then the full standings. Mirrors the multiplayer
 * results screen — same count-up, same table, same save-once guard — with cars
 * instead of avatars and a BOT badge on anything simulated.
 *
 * Saving: the run goes into the local statistics store under mode "car race", the
 * same path the solo test uses for results the server cannot store. The credit
 * payout and the unlocks are recorded once and once only, keyed on the race's
 * own id, so a re-render can never pay out twice.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Coins, Copy, RotateCcw, Trophy } from "lucide-react";
import { Button } from "../../components/ui";
import { CarImage } from "./CarImage";
import { useCarRaceStore } from "./carRaceStore";
import { getSkin } from "./carSkins";
import { saveLocalResult, readLocalResults } from "../../lib/localResults";
import { useGamesStore } from "../../stores/gamesStore";
import { formatRaceClock } from "./raceClock";
import type { CarStanding } from "./types";

/** Game id in `gamesStore`, so the games card shows a best score. */
const GAME_ID = "car-race";

export interface CarRaceResultsProps {
  standings: CarStanding[];
  selfId: string;
  onRaceAgain: () => void;
  onChangeMode: () => void;
  /**
   * The race's own id.
   *
   * The reward — the credits, the unlocks, the personal best — is recorded
   * once per race, and this is what makes "once per race" mean something
   * across re-renders.
   */
  raceId: string;
  /** How long the passage was, for the distance figure. */
  totalChars?: number;
}

export default function CarRaceResults({
  standings,
  selfId,
  onRaceAgain,
  onChangeMode,
  raceId,
  totalChars = 0,
}: CarRaceResultsProps) {
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const recordRace = useCarRaceStore((s) => s.recordRace);
  const updateGameProgress = useGamesStore((s) => s.updateProgress);

  const [copied, setCopied] = useState(false);
  const [reward, setReward] = useState<{
    credits: number;
    unlocked: string[];
  } | null>(null);

  const ordered = useMemo(
    () => [...standings].sort((a, b) => a.rank - b.rank),
    [standings],
  );
  const podium = ordered.slice(0, 3);
  const me = ordered.find((s) => s.id === selfId) ?? null;

  /*
   * "Won" means first place in a race the player actually had to compete in.
   * A solo win against bots counts; a practice run has no opponent, so it
   * does not.
   */
  const won = me?.rank === 1 && ordered.length > 1;

  /* ── Persistence, exactly once ─────────────────────────────── */

  /*
   * The personal best is captured during the *first render*, not in an effect.
   *
   * `recordRace` raises `bestWpm` to include this race, so any read taken after
   * that compares the run against itself and the flag can never appear. Reading
   * it during render is what makes the comparison happen before the write, and
   * it means the very first frame the player sees already carries the right
   * answer rather than one that has to be corrected.
   */
  const previousBestRef = useRef<number | null>(null);
  if (previousBestRef.current === null) {
    previousBestRef.current = useCarRaceStore.getState().bestWpm;
  }

  const savedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (savedRef.current.has(raceId) || !me) return;
    savedRef.current.add(raceId);

    saveLocalResult({
      wpm: me.wpm,
      rawWpm: me.wpm,
      accuracy: me.accuracy,
      consistency: 0,
      mode: "car race",
      durationSeconds: null,
      wordCount: null,
      punctuation: false,
      numbers: false,
      elapsedMs: me.finishTimeMs ?? 0,
      createdAt: new Date().toISOString(),
    });

    /*
     * Unlocks are evaluated against the post-race numbers, so hitting 60 WPM
     * opens the 60 WPM car immediately. The same call pays the race's credits.
     */
    const result = recordRace({ wpm: me.wpm, won });
    setReward(result);

    // Feeds the games-grid card with a best score.
    updateGameProgress(GAME_ID, Math.round(me.wpm));
  }, [me, won, recordRace, updateGameProgress, raceId]);

  /*
   * True when this run beat the player's own best, measured against the figure
   * from *before* this race was recorded.
   *
   * A first race always qualifies — there is no prior best to beat — which is
   * why the 0 floor matters: without it a brand-new player's opening race would
   * never be flagged.
   */
  const isPb = Boolean(
    me && previousBestRef.current !== null && me.wpm > previousBestRef.current,
  );

  const animatedWpm = useCountUp(Math.round(me?.wpm ?? 0), 800, !reduced);

  const copyResults = async () => {
    const lines = ordered
      .map(
        (s) =>
          `${s.rank}. ${s.nickname}${s.isBot ? " (bot)" : ""} — ${s.wpm} wpm, ${s.accuracy}%`,
      )
      .join("\n");
    const text = `Type Racer Cars\n${lines}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: "Type Racer Cars", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* dismissed */
    }
  };

  const distance = totalChars > 0 && me ? Math.round(me.progress * totalChars) : 0;

  return (
    <div className="car-lobby">
      <motion.div
        className="car-results"
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        {/* ── The result ───────────────────────────────────────── */}
        <header className="car-results-head">
          <h2 className="car-results-title">
            {me ? `${me.nickname} ${won ? "won" : "finished"}` : "Race over"}
          </h2>
          <p className="car-results-sub">
            {me
              ? `${Math.round(me.wpm)} wpm · ${Math.round(me.accuracy)}% accuracy · ${
                  me.finishTimeMs !== null ? formatRaceClock(me.finishTimeMs) : "did not finish"
                }`
              : "No result for you."}
            {isPb ? " · a new personal best" : ""}
          </p>
          <p className="car-results-sub">
            {distance > 0 && `${distance} of ${totalChars} characters typed`}
            {distance > 0 && " · "}
            {me ? `${Math.round(me.progress * 100)}% of the way` : ""}
          </p>

          {reward && reward.credits > 0 && (
            <p className="car-results-reward">
              <Coins size={13} aria-hidden="true" />
              {reward.credits} credits earned
              {reward.unlocked.length > 0 && (
                <>
                  {" · "}
                  new car{reward.unlocked.length === 1 ? "" : "s"}:{" "}
                  {reward.unlocked.map((id) => getSkin(id).name).join(", ")}
                </>
              )}
            </p>
          )}
        </header>

        {/* ── Podium ────────────────────────────────────────────── */}
        <div className="car-podium">
          {podium.map((row, i) => {
            const skin = getSkin(row.skin);
            return (
              <motion.div
                key={row.id}
                className="car-podium-slot"
                data-place={row.rank}
                initial={reduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: reduced ? 0 : 0.1 + i * 0.08 }}
              >
                <CarImage
                  skin={skin}
                  size={78}
                  premium={skin.tier === "premium"}
                  title={skin.name}
                />

                <span className="car-podium-name">
                  {row.nickname}
                  {row.isBot && <span className="car-lane-bot">BOT</span>}
                </span>

                <span className="car-podium-wpm">
                  {row.id === selfId ? Math.round(animatedWpm) : Math.round(row.wpm)}
                </span>

                <span className="car-podium-meta">
                  {Math.round(row.accuracy)}% acc
                  {row.finishTimeMs !== null
                    ? ` · ${formatRaceClock(row.finishTimeMs)}`
                    : ` · ${Math.round(row.progress * 100)}% of the way`}
                </span>

                {row.rank === 1 && (
                  <span className="car-winner-pill">
                    <Trophy size={11} aria-hidden="true" />
                    winner
                  </span>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* ── Standings ─────────────────────────────────────────── */}
        <div className="car-table-wrap">
          <table className="car-table">
            <caption className="sr-only">Final standings</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Player</th>
                <th scope="col">Car</th>
                <th scope="col" data-align="right">WPM</th>
                <th scope="col" data-align="right">Accuracy</th>
                <th scope="col" data-align="right">Errors</th>
                <th scope="col" data-align="right">Finish</th>
                <th scope="col" data-align="right">Progress</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((row) => {
                const skin = getSkin(row.skin);
                return (
                  <tr key={row.id} data-self={row.id === selfId ? "true" : undefined}>
                    <td className="car-table-rank">{row.rank}</td>
                    <td>
                      <span className="car-table-player">
                        <span className="car-table-name">{row.nickname}</span>
                        {row.isBot && <span className="car-lane-bot">BOT</span>}
                        {row.id === selfId && (
                          <span className="car-lane-you">You</span>
                        )}
                        {!row.connected && (
                          <span style={{ color: "var(--text-subtle)" }}>(left)</span>
                        )}
                      </span>
                    </td>
                    <td>
                      <span className="car-table-car">
                        <CarImage
                          skin={skin}
                          size={40}
                          premium={skin.tier === "premium"}
                          title={skin.name}
                        />
                        <span className="car-table-car-name">{skin.name}</span>
                      </span>
                    </td>
                    <td data-align="right" className="car-table-num">
                      {Math.round(row.wpm)}
                      {row.id === selfId && isPb && (
                        <span className="car-pb-flag">New PB</span>
                      )}
                    </td>
                    <td data-align="right" className="car-table-num">
                      {row.accuracy}%
                    </td>
                    <td data-align="right" className="car-table-num">
                      {row.errors}
                    </td>
                    <td data-align="right" className="car-table-num">
                      {row.finishTimeMs !== null
                        ? formatRaceClock(row.finishTimeMs)
                        : "—"}
                    </td>
                    <td data-align="right" className="car-table-num">
                      {Math.round(row.progress * 100)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── Actions ───────────────────────────────────────────── */}
        <div className="car-actions">
          <Button variant="primary" onClick={onRaceAgain}>
            <RotateCcw size={16} />
            Play again
          </Button>

          <Button variant="secondary" onClick={onChangeMode}>
            Back to garage
          </Button>

          <Button variant="secondary" onClick={() => navigate("/games")}>
            Back to games
          </Button>

          <Button variant="ghost" onClick={copyResults}>
            <Copy size={16} />
            Copy results
          </Button>

          {copied && <span className="car-copy-note">Copied</span>}
        </div>
      </motion.div>
    </div>
  );
}

/** Animates 0 -> target. Returns the live value. */
function useCountUp(target: number, duration = 800, enabled = true): number {
  const [value, setValue] = useState(0);
  const frameRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }

    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target, duration, enabled]);

  return value;
}

/** Exported for the lobby's "race again" summary. */
export function localBestWpm(): number {
  const results = readLocalResults().filter((r) => r.mode === "car race");
  if (results.length === 0) return 0;
  return Math.round(Math.max(...results.map((r) => r.wpm)));
}
