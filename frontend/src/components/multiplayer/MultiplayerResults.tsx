/**
 * Race results.
 *
 * Podium for the top three, then the full standings. Counts up to the final
 * figures and saves the local run to Statistics, matching what the solo results
 * screen does for unsaveable runs.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Copy, RotateCcw, Trophy, Zap } from "lucide-react";
import { Button } from "../ui";
import PlayerAvatar from "./PlayerAvatar";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { saveLocalResult, readLocalResults } from "../../lib/localResults";
import type { Standing } from "../../lib/raceSocket";
import { formatSessionClock } from "../../engine/metrics";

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

export default function MultiplayerResults() {
  const reduced = useReducedMotion();

  const results = useMultiplayerStore((s) => s.results);
  const selfId = useMultiplayerStore((s) => s.selfId);
  const isHost = useMultiplayerStore((s) => s.isHost);
  const playAgain = useMultiplayerStore((s) => s.playAgain);
  const backToLobby = useMultiplayerStore((s) => s.backToLobby);
  const quickJoin = useMultiplayerStore((s) => s.quickJoin);

  const [copied, setCopied] = useState(false);

  const standings = useMemo(
    () => (results ? [...results.standings].sort((a, b) => a.rank - b.rank) : []),
    [results],
  );

  const me = useMemo(
    () => standings.find((s) => s.playerId === selfId) ?? null,
    [standings, selfId],
  );

  const podium = standings.slice(0, 3);

  /*
   * "New personal best" is judged against the fastest race this browser has
   * recorded, which is what the solo results screen compares against too. Read
   * once on mount so the flag cannot flip mid-render.
   */
  const isPb = useMemo(() => {
    if (!me || !me.finished) return false;
    const history = readLocalResults();
    const better = history.some((r) => r.wpm > me.wpm);
    return !better;
  }, [me]);

  /*
   * Saved once per race.
   *
   * `results` identity changes when a new race arrives, so the ref is keyed on
   * the room's finish timestamp: a re-render (or a count-up frame) can never
   * write a duplicate entry.
   */
  const savedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!results || !me) return;

    const key = `${results.roomId}:${results.finishedAt}`;
    if (savedKeyRef.current === key) return;
    savedKeyRef.current = key;

    saveLocalResult({
      wpm: me.wpm,
      rawWpm: me.wpm,
      accuracy: me.accuracy,
      consistency: 0,
      mode: "multiplayer",
      durationSeconds: results.durationSeconds,
      wordCount: null,
      punctuation: false,
      numbers: false,
      elapsedMs: me.finishTimeMs ?? results.durationSeconds * 1000,
      createdAt: new Date().toISOString(),
    });
  }, [results, me]);

  const copyResults = async () => {
    if (!results) return;
    const lines = standings
      .map((s) => `${s.rank}. ${s.nickname} — ${s.wpm} wpm, ${s.accuracy}%`)
      .join("\n");
    const text = `TypeMaster race "${results.roomName}"\n${lines}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: "TypeMaster race", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  if (!results) return null;

  const animatedWpm = useCountUp(Math.round(me?.wpm ?? 0), 800, !reduced);

  return (
    <div className="mp-page">
      <motion.div
        className="mp-results"
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        {/* ── Podium ── */}
        <div className="mp-podium">
          {podium.map((row, i) => (
            <motion.div
              key={row.playerId}
              className="mp-podium-slot"
              data-place={row.rank}
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: reduced ? 0 : 0.1 + i * 0.08 }}
            >
              <PlayerAvatar nickname={row.nickname} avatarUrl={row.avatarUrl} size="lg" />
              <span className="mp-podium-name">{row.nickname}</span>
              <span className="mp-podium-wpm">
                {row.playerId === selfId
                  ? Math.round(animatedWpm)
                  : Math.round(row.wpm)}
              </span>
              <span className="mp-podium-meta">
                {row.accuracy}% acc
                {row.finishTimeMs !== null
                  ? ` · ${formatSessionClock(row.finishTimeMs)}`
                  : ` · ${row.progress}%`}
              </span>
              {row.rank === 1 && (
                <span className="mp-pill" data-tone="warning">
                  <Trophy size={11} aria-hidden="true" />
                  winner
                </span>
              )}
            </motion.div>
          ))}
        </div>

        {/* ── Standings ── */}
        <div className="mp-table-wrap">
          <table className="mp-table">
            <caption className="sr-only">
              Final standings for {results.roomName}
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Player</th>
                <th scope="col" data-align="right">WPM</th>
                <th scope="col" data-align="right">Accuracy</th>
                <th scope="col" data-align="right">Consistency</th>
                <th scope="col" data-align="right">Finish</th>
                <th scope="col" data-align="right">Progress</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => (
                <StandingsRow
                  key={row.playerId}
                  row={row}
                  isSelf={row.playerId === selfId}
                  isPb={row.playerId === selfId && isPb}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* ── Actions ── */}
        <div className="mp-result-actions">
          {isHost ? (
            <Button variant="primary" onClick={playAgain}>
              <RotateCcw size={16} />
              Play again
            </Button>
          ) : (
            <span className="mp-pill">
              Waiting for the host to start another race
            </span>
          )}

          <Button variant="secondary" onClick={quickJoin}>
            <Zap size={16} />
            New quick join
          </Button>

          <Button variant="secondary" onClick={backToLobby}>
            Back to lobby
          </Button>

          <Button variant="secondary" onClick={copyResults}>
            <Copy size={16} />
            Copy results
          </Button>

          {copied && <span className="mp-copy-note">Copied</span>}
        </div>
      </motion.div>
    </div>
  );
}

function StandingsRow({
  row,
  isSelf,
  isPb,
}: {
  row: Standing;
  isSelf: boolean;
  isPb: boolean;
}) {
  return (
    <tr data-self={isSelf}>
      <td className="mp-table-rank">{row.rank}</td>
      <td>
        <span className="mp-table-player">
          <PlayerAvatar nickname={row.nickname} avatarUrl={row.avatarUrl} size="sm" />
          <span className="mp-table-name">{row.nickname}</span>
          {isSelf && <span className="mp-guest">You</span>}
          {isPb && <span className="mp-pb-flag">New PB</span>}
          {!row.connected && (
            <span style={{ color: "var(--text-subtle)" }}>(left)</span>
          )}
        </span>
      </td>
      <td data-align="right" className="mp-table-num">
        {Math.round(row.wpm)}
      </td>
      <td data-align="right" className="mp-table-num">
        {row.accuracy}%
      </td>
      <td data-align="right" className="mp-table-num">
        {row.errors === 0 ? "—" : `${row.errors} err`}
      </td>
      <td data-align="right" className="mp-table-num">
        {row.finishTimeMs !== null ? formatSessionClock(row.finishTimeMs) : "—"}
      </td>
      <td data-align="right" className="mp-table-num">
        {row.progress}%
      </td>
    </tr>
  );
}
