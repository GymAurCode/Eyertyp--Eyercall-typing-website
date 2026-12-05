/**
 * The waiting room: the grid before the race opens.
 *
 * A multiplayer race is a room on the server, and a room has to be *furnished*
 * before anybody races in it: the code to share, the racers who have arrived,
 * and the host's button to start. This is that screen — and it is honest about
 * what it is, because a race against a bot is a different thing entirely and
 * is never quietly substituted for one.
 *
 * The bots the room may be filled with are listed as bots, because they are.
 */

import { useMemo, useState } from "react";
import { Copy, Play, Users } from "lucide-react";
import { Button } from "../../components/ui";
import { CarImage } from "./CarImage";
import { getSkin } from "./carSkins";
import type { CarPlayer } from "./types";

export interface RaceWaitingProps {
  /** The room's name, as the host wrote it. */
  name: string;
  /** The room's code, for the invite link. */
  code: string;
  /** The path a friend can open to join. */
  invitePath: string | null;
  /** Everyone in the room. */
  players: CarPlayer[];
  /** How many racers the room holds. */
  maxPlayers: number;
  /** True for the host, who may start the race early. */
  isHost: boolean;
  /** Starts the race. */
  onStart: () => void;
  /** Leaves the room. */
  onLeave: () => void;
  /** The mode's label, for the header. */
  modeLabel: string;
}

export default function RaceWaiting({
  name,
  code,
  invitePath,
  players,
  maxPlayers,
  isHost,
  onStart,
  onLeave,
  modeLabel,
}: RaceWaitingProps) {
  const [copied, setCopied] = useState(false);

  const invite = useMemo(() => {
    if (!invitePath) return "";
    if (invitePath.startsWith("http")) return invitePath;
    return `${window.location.origin}${invitePath}`;
  }, [invitePath]);

  const copyInvite = async () => {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* The clipboard can be refused; the code is on screen either way. */
    }
  };

  const seats = Math.max(maxPlayers, players.length);

  return (
    <div className="crk-setup">
      <div className="crk-wait">
        <header className="crk-wait-head">
          <div>
            <h1 className="crk-setup-title">{name}</h1>
            <p className="crk-setup-sub">
              {modeLabel} · {players.length} of {seats} racers in the room.
              {isHost
                ? " Start the race when you are ready."
                : " The host starts the race."}
            </p>
          </div>

          <div className="crk-wait-code">
            <span className="crk-setup-label">Room code</span>
            <strong className="crk-wait-code-value">{code}</strong>
          </div>
        </header>

        {/* ── The grid ───────────────────────────────────────────── */}
        <div className="crk-wait-grid">
          {Array.from({ length: seats }, (_, i) => {
            const racer = players[i];
            return (
              <div
                key={racer?.id ?? `seat-${i}`}
                className="crk-wait-seat"
                data-empty={racer ? undefined : "true"}
              >
                {racer ? (
                  <>
                    <CarImage
                      skin={getSkin(racer.skin)}
                      size={64}
                      premium={getSkin(racer.skin).tier === "premium"}
                      title={getSkin(racer.skin).name}
                    />
                    <span className="crk-wait-name">{racer.nickname}</span>
                    {racer.isBot ? (
                      <span className="crk-racer-bot">BOT</span>
                    ) : null}
                  </>
                ) : (
                  <>
                    <span className="crk-wait-empty">Empty seat</span>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* ── The invite ─────────────────────────────────────────── */}
        <div className="crk-wait-invite">
          <Users size={15} aria-hidden="true" />
          <span className="crk-wait-invite-text">
            Share the invite link so a friend can join this race.
          </span>
          <code className="crk-wait-invite-link">{invite || code}</code>
          <Button size="sm" variant="secondary" onClick={copyInvite}>
            <Copy size={13} />
            {copied ? "Copied" : "Copy invite"}
          </Button>
        </div>

        <div className="crk-setup-actions">
          <Button variant="ghost" onClick={onLeave}>
            Leave the room
          </Button>
          {isHost && (
            <Button variant="primary" onClick={onStart}>
              <Play size={15} />
              Start the race
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
