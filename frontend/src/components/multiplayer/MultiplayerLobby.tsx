/**
 * Lobby page: `/multiplayer`.
 *
 * Quick join, create room, join by id, and a live list of open public rooms.
 * Centred on a single max-width column, as the rest of the app's pages are.
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2, Lock, Plus, Users, Zap, X } from "lucide-react";
import { Button, Input, Segmented } from "../ui";
import PlayerAvatar from "./PlayerAvatar";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { NICK_MAX } from "../../lib/raceNickname";

export default function MultiplayerLobby() {
  const navigate = useNavigate();

  const nickname = useMultiplayerStore((s) => s.nickname);
  const setNickname = useMultiplayerStore((s) => s.setNickname);
  const status = useMultiplayerStore((s) => s.status);
  const online = useMultiplayerStore((s) => s.online);
  const rooms = useMultiplayerStore((s) => s.rooms);
  const lobbyLanguage = useMultiplayerStore((s) => s.lobbyLanguage);
  const setLobbyLanguage = useMultiplayerStore((s) => s.setLobbyLanguage);
  const quickJoin = useMultiplayerStore((s) => s.quickJoin);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const error = useMultiplayerStore((s) => s.error);
  const clearError = useMultiplayerStore((s) => s.clearError);
  const resuming = useMultiplayerStore((s) => s.resuming);
  const view = useMultiplayerStore((s) => s.view);
  const roomId = useMultiplayerStore((s) => s.room?.id ?? null);

  const [draftNick, setDraftNick] = useState(nickname);
  const [joinCode, setJoinCode] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  // The store's `view` moving away from the lobby means a join succeeded.
  useEffect(() => {
    if (view !== "lobby" && roomId) navigate(`/multiplayer/room/${roomId}`);
  }, [view, roomId, navigate]);

  const canAct = nickname.trim().length > 0 && status === "connected";
  const connected = status === "connected";

  const commitNickname = (value: string) => {
    setDraftNick(value);
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed !== nickname) setNickname(trimmed);
  };

  const handleJoinCode = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 6 || !canAct) return;
    joinRoom(code);
  };

  /*
   * Every server error is shown here, including password failures. A join that
   * failed means we are still on the lobby, so this is the only place the player
   * would look — filtering by context would leave a rejected password silently
   * ignored, which is indistinguishable from a broken button.
   */
  const lobbyError = error;

  return (
    <div className="mp-page">
      {/* ── Header ── */}
      <header className="mp-header">
        <div>
          <h1 className="mp-title">Multiplayer</h1>
          <p className="mp-subtitle">
            Race up to 20 people on the same text. Everyone types the identical
            passage and the first to finish wins.
          </p>
        </div>

        <div className="mp-header-side">
          <span className="mp-online" data-status={status}>
            <span className="mp-online-dot" aria-hidden="true" />
            {connected ? `${online} online` : statusLabel(status)}
          </span>

          <div className="mp-identity">
            <PlayerAvatar nickname={draftNick || "?"} size="sm" />
            <input
              value={draftNick}
              onChange={(e) => commitNickname(e.target.value.slice(0, NICK_MAX))}
              placeholder="Nickname"
              aria-label="Your nickname"
              maxLength={NICK_MAX}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        </div>
      </header>

      {!connected && (
        <div className="mp-error" role="status">
          {status === "disconnected"
            ? "Not connected to the race server. Start it with npm run server in /server."
            : "Connecting to the race server…"}
          {status === "disconnected" && (
            <Button size="sm" variant="secondary" onClick={() => useMultiplayerStore.getState().connect()}>
              Retry
            </Button>
          )}
        </div>
      )}

      {lobbyError && (
        <div className="mp-error" role="alert">
          {lobbyError.message}
          <Button size="sm" variant="ghost" onClick={clearError} aria-label="Dismiss">
            <X size={14} />
          </Button>
        </div>
      )}

      {/* ── Two main cards ── */}
      <div className="mp-actions">
        <motion.section
          className="mp-card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="mp-card-head">
            <div>
              <h2 className="mp-card-title">Quick join</h2>
              <p className="mp-card-desc">
                Drop into a public room that is still filling, or start one.
              </p>
            </div>
          </div>

          <div className="mp-action-body">
            <Segmented
              ariaLabel="Language"
              value={lobbyLanguage}
              onChange={setLobbyLanguage}
              options={[
                { value: "en", label: "English" },
                { value: "ur", label: "اردو" },
              ]}
            />

            <Button
              variant="primary"
              block
              disabled={!canAct || resuming}
              onClick={quickJoin}
            >
              {resuming ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Zap size={16} />
              )}
              Quick join
            </Button>

            <p className="mp-action-hint">
              {!canAct && !connected
                ? "Connect to the race server to join a room."
                : !nickname.trim()
                  ? "Pick a nickname first — it is how other players see you."
                  : "75 words · 60 seconds · up to 20 players"}
            </p>
          </div>
        </motion.section>

        <motion.section
          className="mp-card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.05 }}
        >
          <div className="mp-card-head">
            <div>
              <h2 className="mp-card-title">Create a room</h2>
              <p className="mp-card-desc">
                Set the rules and share a link. You host, so you can start early.
              </p>
            </div>
          </div>

          <div className="mp-action-body">
            <Button variant="secondary" block disabled={!canAct} onClick={() => setCreateOpen(true)}>
              <Plus size={16} />
              Create room
            </Button>

            <p className="mp-action-hint">
              Choose public, link-only, or a password-protected room ID.
            </p>
          </div>
        </motion.section>
      </div>

      {/* ── Join by id ── */}
      <section className="mp-join-row">
        <Input
          label="Join with room ID or link"
          hint="Paste an invite link or a 6-character room ID."
          // The mono/uppercase treatment lives on the input itself; `Input`
          // does not take a className.
          style={{
            fontFamily: "var(--font-mono)",
            letterSpacing: "0.15em",
            textTransform: "uppercase",
          }}
          value={joinCode}
          onChange={(e) =>
            setJoinCode(
              e.target.value
                .toUpperCase()
                // Accepts a pasted invite URL as well as a bare id.
                .split("/")
                .pop()!
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 6),
            )
          }
          placeholder="ABC123"
          maxLength={6}
          spellCheck={false}
          autoComplete="off"
        />
        <Button variant="secondary" disabled={!canAct || joinCode.length < 6} onClick={handleJoinCode}>
          Join
        </Button>
      </section>

      {/* ── Open rooms ── */}
      <section className="mp-card">
        <div className="mp-card-head">
          <div>
            <h2 className="mp-card-title">Open public rooms</h2>
            <p className="mp-card-desc">
              {lobbyLanguage === "ur" ? "Urdu" : "English"} rooms you can join right
              now.
            </p>
          </div>
        </div>

        <RoomList rooms={rooms} disabled={!canAct} onJoin={joinRoom} loading={!connected} />
      </section>

      {createOpen && (
        <CreateRoomModal
          onClose={() => setCreateOpen(false)}
          onCreated={() => setCreateOpen(false)}
        />
      )}
    </div>
  );
}

/* ── Open rooms list ────────────────────────────────────────── */

function RoomList({
  rooms,
  disabled,
  onJoin,
  loading,
}: {
  rooms: ReturnType<typeof useMultiplayerStore.getState>["rooms"];
  disabled: boolean;
  onJoin: (roomId: string) => void;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="mp-rooms" aria-busy="true" aria-label="Loading rooms">
        {[0, 1, 2].map((i) => (
          <div key={i} className="mp-skeleton-row" />
        ))}
      </div>
    );
  }

  if (rooms.length === 0) {
    return (
      <div className="mp-empty">
        <Users size={22} aria-hidden="true" />
        <p className="mp-empty-title">No open rooms right now</p>
        <p className="mp-empty-body">
          Hit Quick join and you will land in a new one, or create your own and
          share the link.
        </p>
      </div>
    );
  }

  return (
    <div className="mp-rooms">
      {rooms.map((room) => (
        <div key={room.id} className="mp-room-row">
          <div className="mp-room-name">
            <span>{room.name}</span>
            {room.privacy !== "public" && <Lock size={12} aria-hidden="true" />}
            <span className="mp-room-code">{room.id}</span>
          </div>

          <span className="mp-pill">{room.language === "ur" ? "اردو" : "EN"}</span>

          <span className="mp-room-count">
            {room.players}/{room.maxPlayers}
          </span>

          {room.state === "countdown" && room.startsInMs !== null ? (
            <span className="mp-pill" data-tone="warning">
              starts in {Math.ceil(room.startsInMs / 1000)}s
            </span>
          ) : (
            <span className="mp-pill" data-tone="accent">
              waiting
            </span>
          )}

          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => onJoin(room.id)}
          >
            Join
          </Button>
        </div>
      ))}
    </div>
  );
}

function statusLabel(status: string): string {
  if (status === "connecting") return "Connecting…";
  if (status === "reconnecting") return "Reconnecting…";
  return "Offline";
}

/* ── Create room modal ──────────────────────────────────────── */

const PRIVACY_OPTIONS = [
  {
    value: "public" as const,
    label: "Public",
    desc: "Listed in Quick join. Anyone can join.",
  },
  {
    value: "link" as const,
    label: "Link only",
    desc: "Hidden from the list. Joins via the invite link.",
  },
  {
    value: "id" as const,
    label: "Room ID",
    desc: "Hidden from the list. Joins with a 6-character ID, optionally password protected.",
  },
];

function CreateRoomModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const nickname = useMultiplayerStore((s) => s.nickname);
  const resuming = useMultiplayerStore((s) => s.resuming);

  const [roomName, setRoomName] = useState("");
  const [privacy, setPrivacy] = useState<"public" | "link" | "id">("public");
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [duration, setDuration] = useState(60);
  const [maxPlayers, setMaxPlayers] = useState(20);
  const [punctuation, setPunctuation] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [lockWords, setLockWords] = useState(true);
  const [password, setPassword] = useState("");

  const needsPassword = privacy === "id";
  const canSubmit = nickname.trim().length > 0 && !resuming;

  const submit = () => {
    if (!canSubmit) return;
    createRoom({
      roomName: roomName.trim() || undefined,
      privacy,
      language,
      duration,
      maxPlayers,
      punctuation,
      numbers,
      lockWords,
      password: needsPassword && password ? password : null,
    });
    onCreated();
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"
      style={{ background: "var(--overlay)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create room"
        className="card w-full max-w-lg"
        style={{ background: "var(--surface-raised)" }}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--text)]">Create a room</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              You will be the host. The race starts when the room fills or you
              press Start now.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close dialog">
            <X size={16} />
          </Button>
        </div>

        <div className="flex flex-col gap-4">
          <Input
            label="Room name"
            hint="Optional — one is generated if you leave this blank."
            value={roomName}
            onChange={(e) => setRoomName(e.target.value.slice(0, 40))}
            placeholder="Friday night race"
            maxLength={40}
          />

          {/* Privacy as a radiogroup: arrow keys move between options. */}
          <div role="radiogroup" aria-label="Privacy" className="mp-privacy">
            {PRIVACY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={privacy === opt.value}
                className="mp-privacy-option"
                onClick={() => setPrivacy(opt.value)}
              >
                <span className="mp-privacy-marker" aria-hidden="true">
                  {privacy === opt.value && (
                    <span style={{ width: 6, height: 6, borderRadius: 9999, background: "var(--accent-contrast)" }} />
                  )}
                </span>
                <span className="mp-privacy-text">
                  <span className="mp-privacy-label">{opt.label}</span>
                  <span className="mp-privacy-desc">{opt.desc}</span>
                </span>
              </button>
            ))}
          </div>

          {needsPassword && (
            <Input
              label="Password"
              hint="Optional. Stored hashed — the server never sees or sends the plaintext."
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value.slice(0, 64))}
              autoComplete="new-password"
            />
          )}

          <div>
            <span className="field-label">Language</span>
            <Segmented
              ariaLabel="Language"
              value={language}
              onChange={setLanguage}
              options={[
                { value: "en", label: "English" },
                { value: "ur", label: "اردو" },
              ]}
            />
          </div>

          <div>
            <span className="field-label">Test duration</span>
            <Segmented
              ariaLabel="Duration"
              value={duration}
              onChange={setDuration}
              options={[
                { value: 30, label: "30s" },
                { value: 60, label: "60s" },
                { value: 120, label: "120s" },
              ]}
            />
          </div>

          <Input
            label="Max players"
            hint="Between 2 and 20."
            type="number"
            min={2}
            max={20}
            step={1}
            value={maxPlayers}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) {
                setMaxPlayers(Math.max(2, Math.min(20, Math.round(n))));
              }
            }}
          />

          <div className="flex flex-wrap gap-2">
            <ToggleChip active={punctuation} onClick={() => setPunctuation((v) => !v)}>
              punctuation
            </ToggleChip>
            <ToggleChip active={numbers} onClick={() => setNumbers((v) => !v)}>
              numbers
            </ToggleChip>
            <ToggleChip active={lockWords} onClick={() => setLockWords((v) => !v)}>
              lock words
            </ToggleChip>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!canSubmit}>
            {resuming ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Create room
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Small pill toggle, matching the solo test's modifier buttons. */
export function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="toolbar-toggle"
    >
      {children}
    </button>
  );
}

export { PRIVACY_OPTIONS };
