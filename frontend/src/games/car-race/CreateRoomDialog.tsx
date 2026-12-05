/**
 * The create-room dialog for a multiplayer race.
 *
 * Its own file because it is a dialog, not a screen: the setup panel opens it,
 * and the room it creates is a real room on the race server.
 */

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Input, Modal, Segmented } from "../../components/ui";
import {
  CAR_DURATIONS,
  CAR_PLAYERS_MAX,
  CAR_TEXT_LENGTHS,
  type CarLanguage,
  type CarPrivacy,
  type CarStopOnError,
  STOP_ON_ERROR_OPTIONS,
} from "./types";

export interface CreateRoomDialogProps {
  onClose: () => void;
  onCreate: (settings: {
    roomName: string;
    privacy: CarPrivacy;
    password: string;
    language: CarLanguage;
    duration: number;
    wordCount: number;
    maxPlayers: number;
    allowBots: boolean;
    stopOnError: CarStopOnError;
  }) => void;
  /** The player's nickname, which the room needs. */
  nickname: string;
  /** The settings already chosen in the setup panel, used as the defaults. */
  defaults: {
    language: CarLanguage;
    duration: number;
    wordCount: number;
    allowBots: boolean;
    stopOnError: CarStopOnError;
  };
}

export default function CreateRoomDialog({
  onClose,
  onCreate,
  nickname,
  defaults,
}: CreateRoomDialogProps) {
  const [roomName, setRoomName] = useState("");
  const [privacy, setPrivacy] = useState<CarPrivacy>("link");
  const [password, setPassword] = useState("");
  const [language, setLanguage] = useState<CarLanguage>(defaults.language);
  const [duration, setDuration] = useState(defaults.duration);
  const [wordCount, setWordCount] = useState(defaults.wordCount);
  const [maxPlayers, setMaxPlayers] = useState(CAR_PLAYERS_MAX);
  const [allowBots, setAllowBots] = useState(defaults.allowBots);
  const [stopOnError, setStopOnError] = useState<CarStopOnError>(defaults.stopOnError);

  return (
    <Modal
      open
      onClose={onClose}
      title="Create a race room"
      description="You host. The race starts when the grid fills, or when you press Start now."
      size="lg"
    >
      <div className="crk-dialog">
        <Input
          label="Room name"
          hint="Optional — one is generated if you leave this blank."
          value={roomName}
          onChange={(e) => setRoomName(e.target.value.slice(0, 40))}
          placeholder="Saturday morning race"
          maxLength={40}
        />

        <div>
          <span className="field-label">Privacy</span>
          <div className="mp-privacy">
            <PrivacyOption
              checked={privacy === "link"}
              onClick={() => setPrivacy("link")}
              label="Link only"
              desc="Hidden from the list. Joins via the invite link."
            />
            <PrivacyOption
              checked={privacy === "id"}
              onClick={() => setPrivacy("id")}
              label="Room ID"
              desc="Hidden from the list. Joins with a 6-character ID, optionally password protected."
            />
          </div>
        </div>

        {privacy === "id" && (
          <Input
            label="Password"
            hint="Optional. Stored hashed — the server never sees the plaintext."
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
          <span className="field-label">Text length</span>
          <Segmented
            ariaLabel="Text length"
            value={wordCount}
            onChange={setWordCount}
            options={CAR_TEXT_LENGTHS.map((n) => ({ value: n, label: `${n} words` }))}
          />
        </div>

        <div>
          <span className="field-label">Duration</span>
          <Segmented
            ariaLabel="Duration"
            value={duration}
            onChange={setDuration}
            options={CAR_DURATIONS.map((n) => ({ value: n, label: `${n}s` }))}
          />
        </div>

        <div>
          <span className="field-label">Stop on error</span>
          <Segmented
            ariaLabel="Stop on error rule"
            value={stopOnError}
            onChange={setStopOnError}
            options={STOP_ON_ERROR_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </div>

        <label className="crk-setup-check">
          <input
            type="checkbox"
            checked={allowBots}
            onChange={(e) => setAllowBots(e.target.checked)}
          />
          Fill empty seats with bots
        </label>

        <Input
          label="Max players"
          hint={`Between 2 and ${CAR_PLAYERS_MAX}.`}
          type="number"
          min={2}
          max={CAR_PLAYERS_MAX}
          step={1}
          value={maxPlayers}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) {
              setMaxPlayers(Math.max(2, Math.min(CAR_PLAYERS_MAX, Math.round(n))));
            }
          }}
        />
      </div>

      <div className="crk-dialog-actions">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={() =>
            onCreate({
              roomName: roomName.trim(),
              privacy,
              password: privacy === "id" ? password : "",
              language,
              duration,
              wordCount,
              maxPlayers,
              allowBots,
              stopOnError,
            })
          }
          disabled={!nickname}
        >
          <Plus size={16} />
          Create room
        </Button>
      </div>
    </Modal>
  );
}

function PrivacyOption({
  checked,
  onClick,
  label,
  desc,
}: {
  checked: boolean;
  onClick: () => void;
  label: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className="mp-privacy-option"
      onClick={onClick}
    >
      <span className="mp-privacy-marker" aria-hidden="true">
        {checked && (
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: "var(--accent)",
            }}
          />
        )}
      </span>
      <span>
        <span style={{ display: "block", fontWeight: 600, fontSize: "var(--text-sm)" }}>
          {label}
        </span>
        <span style={{ display: "block", fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
          {desc}
        </span>
      </span>
    </button>
  );
}
