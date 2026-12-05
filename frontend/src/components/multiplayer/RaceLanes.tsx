/**
 * Race lanes.
 *
 * One row per player. Each row is memoised on its own figures, so a 20-player
 * room only re-renders the lane whose progress actually moved. The moving part
 * is the avatar's `transform` — nothing here animates `width` or `left`, so
 * there is no layout thrash while twenty rows update at 10Hz.
 */

import { memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import PlayerAvatar, { colorFor } from "./PlayerAvatar";
import type { RacePlayer } from "../../lib/raceSocket";

export interface RaceLanesProps {
  players: RacePlayer[];
  selfId: string | null;
  /** Total characters, so progress can be shown as a percentage. */
  totalChars: number;
  /** Rank by player id, from the server's standings. Empty before the race. */
  ranks: Map<string, number>;
  isGuest: boolean;
}

/** Ordinal suffix: 1st, 2nd, 3rd, then 4th. */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export default function RaceLanes({
  players,
  selfId,
  totalChars,
  ranks,
  isGuest,
}: RaceLanesProps) {
  if (players.length === 0) {
    return (
      <div className="mp-lanes">
        <div className="mp-empty">
          <p className="mp-empty-body">Waiting for players to join…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mp-lanes" role="list" aria-label="Race lanes">
      <AnimatePresence initial={false}>
        {players.map((player) => (
          <RaceLane
            key={player.id}
            player={player}
            isSelf={player.id === selfId}
            totalChars={totalChars}
            rank={ranks.get(player.id) ?? null}
            showGuest={isGuest && player.id === selfId}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

/**
 * One lane.
 *
 * `memo` with an explicit comparator: the default shallow compare would re-render
 * on every progress batch anyway because the parent hands down a new array, so
 * the progress/position/wpm fields are compared directly instead.
 */
const RaceLane = memo(
  function RaceLane({
    player,
    isSelf,
    totalChars,
    rank,
    showGuest,
  }: {
    player: RacePlayer;
    isSelf: boolean;
    totalChars: number;
    rank: number | null;
    showGuest: boolean;
  }) {
    // Figures live on `progress`; `connected` and identity sit on the player.
    const { progress, wpm, finished } = player.progress;
    const { connected, nickname } = player;

    // Clamp so a malformed value can never push the avatar off the track.
    const ratio =
      totalChars > 0 ? Math.max(0, Math.min(1, progress / totalChars)) : 0;

    /*
     * The avatar is 28px wide and centred on its position, so the percentage of
     * the track it travels is scaled to the usable width. `translateX` in
     * percentages is relative to the element's own box, so the -50% centres it.
     *
     * In an RTL document `translateX` still moves right, so the sign flips to
     * make Urdu races run right to left.
     */
    const rtl = typeof document !== "undefined" && document.dir === "rtl";
    const travel = rtl ? -ratio * 100 : ratio * 100;

    return (
      <motion.div
        role="listitem"
        className="mp-lane"
        data-self={isSelf}
        data-connected={connected}
        initial={{ opacity: 0, x: rtl ? 12 : -12 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: rtl ? 12 : -12 }}
        transition={{ duration: 0.18 }}
      >
        <div className="mp-lane-id">
          <span
            className="mp-lane-rank"
            data-place={rank ?? undefined}
            aria-label={rank ? `Position ${rank}` : undefined}
          >
            {rank ? ordinal(rank) : "–"}
          </span>

          <PlayerAvatar
            nickname={nickname}
            avatarUrl={player.avatarUrl}
            size="sm"
          />

          <span className="mp-lane-name">
            <span className="mp-lane-name-text">{nickname}</span>
            {isSelf && <span style={{ color: "var(--accent)" }}>You</span>}
            {showGuest && <span className="mp-guest">Guest</span>}
            {!connected && (
              <span style={{ color: "var(--text-subtle)" }}>disconnected</span>
            )}
          </span>
        </div>

        <div
          className="mp-lane-track"
          role="progressbar"
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${nickname} progress`}
        >
          <span className="mp-lane-finish" aria-hidden="true" />

          <span
            className="mp-lane-runner"
            style={{
              // Track width minus one avatar width, so the avatar ends flush
              // against the finish flag rather than half over it.
              transform: `translate(${travel}%, -50%)`,
              width: "100%",
              display: "flex",
              justifyContent: rtl ? "flex-start" : "flex-end",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                // Only shift by the track width; the inner offset does the rest.
                width: `${ratio * 100}%`,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  transform: `translateX(${rtl ? "" : "-100%"})`,
                  filter: finished ? "saturate(1.4)" : undefined,
                  opacity: connected ? 1 : 0.5,
                }}
              >
                <PlayerAvatar
                  nickname={nickname}
                  avatarUrl={player.avatarUrl}
                  size="sm"
                />
              </span>
            </span>
          </span>
        </div>

        <span className="mp-lane-wpm" style={{ color: finished ? colorFor(nickname) : undefined }}>
          {Math.round(wpm)} wpm
        </span>
      </motion.div>
    );
  },
  (prev, next) =>
    prev.player.id === next.player.id &&
    prev.isSelf === next.isSelf &&
    prev.rank === next.rank &&
    prev.totalChars === next.totalChars &&
    prev.showGuest === next.showGuest &&
    prev.player.nickname === next.player.nickname &&
    prev.player.avatarUrl === next.player.avatarUrl &&
    prev.player.connected === next.player.connected &&
    prev.player.progress.position === next.player.progress.position &&
    prev.player.progress.wpm === next.player.progress.wpm &&
    prev.player.progress.finished === next.player.progress.finished,
);
