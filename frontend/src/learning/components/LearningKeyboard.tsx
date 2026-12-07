import { useMemo } from "react";
import { FINGER_MAP, getFingerFor } from "../courseData";
import { URDU_KEYBOARD_ROWS, getUrduFingerFor } from "../urdu/urduKeyboard";
import { URDU_PHONETIC_COMBOS } from "../../lib/urduPhonetic";

type Language = "english" | "urdu";

type Slot =
  | { kind: "blank"; width?: number }
  | { kind: "system"; label: string; width?: number }
  | {
      kind: "key";
      base: string;
      label: string;
      zone: string | null;
      urdu?: boolean;
      width?: number;
    };

const ZONE_BY_FINGER: Record<string, string> = {
  pinky: "is-blue",
  ring: "is-green",
  middle: "is-yellow",
  index: "is-red",
};

function zoneForFinger(finger?: string | null): string | null {
  if (!finger) return null;
  const part = finger.split(" ")[1]?.toLowerCase();
  return part ? (ZONE_BY_FINGER[part] ?? null) : null;
}

const TOP_KEYS = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"];
const TOP_EXTRA = ["[", "]", "\\"];
const HOME_KEYS = ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"];
const BOTTOM_KEYS = ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"];

function englishKey(base: string): Slot {
  const isLetter = /^[a-z]$/.test(base);
  return {
    kind: "key",
    base,
    label: isLetter ? base.toUpperCase() : base,
    zone: zoneForFinger(FINGER_MAP[base]?.finger),
  };
}

function buildRows(language: Language): Slot[][] {
  const spaceRow: Slot[] = [
    { kind: "key", base: " ", label: "", zone: null, width: 9 },
  ];

  /* Named keys rather than the empty blocks this used to draw: the old first
     row was thirteen spacers and a backspace placeholder, which read as a broken
     strip of blank keys above the board. */
  const tab: Slot = { kind: "system", label: "tab", width: 1.5 };
  const caps: Slot = { kind: "system", label: "caps", width: 1.6 };
  const shift: Slot = { kind: "system", label: "shift", width: 2.2 };
  const backspace: Slot = { kind: "system", label: "⌫", width: 1.8 };
  const enter: Slot = { kind: "key", base: "enter", label: "↵", zone: "is-blue", width: 2.2 };

  if (language === "urdu") {
    const urduKey = (
      def: (typeof URDU_KEYBOARD_ROWS.top)[number],
    ): Slot => ({
      kind: "key",
      base: def.base,
      label: def.label,
      zone: zoneForFinger(def.finger),
      urdu: true,
    });

    return [
      [tab, ...URDU_KEYBOARD_ROWS.top.map(urduKey), backspace],
      [caps, ...URDU_KEYBOARD_ROWS.home.map(urduKey), enter],
      [shift, ...URDU_KEYBOARD_ROWS.bottom.map(urduKey), shift],
      spaceRow,
    ];
  }

  return [
    [tab, ...TOP_KEYS.map(englishKey), ...TOP_EXTRA.map(englishKey), backspace],
    [caps, ...HOME_KEYS.map(englishKey), enter],
    [shift, ...BOTTOM_KEYS.map(englishKey), shift],
    spaceRow,
  ];
}

/* Mirrored outlines of both hands, one coloured pad per finger. The pad for the
   finger that owns the next key fills in, so "which finger" is answered without
   reading anything. */
const HAND_FINGERS = [
  { key: "Pinky", x: 44, w: 30, top: 78 },
  { key: "Ring", x: 80, w: 32, top: 54 },
  { key: "Middle", x: 116, w: 34, top: 40 },
  { key: "Index", x: 152, w: 32, top: 56 },
];

const FINGER_BOTTOM = 152;

const FINGER_ZONE_CLASS: Record<string, string> = {
  Pinky: "is-blue",
  Ring: "is-green",
  Middle: "is-yellow",
  Index: "is-red",
};

function Hand({
  side,
  activeFinger,
}: {
  side: "left" | "right";
  activeFinger: string | null;
}) {
  return (
    <div className="learn-hand" aria-hidden="true">
      <svg viewBox="0 0 220 230">
        <g
          transform={
            side === "right" ? "translate(220 0) scale(-1 1)" : undefined
          }
        >
          <rect
            x="160"
            y="126"
            width="60"
            height="30"
            rx="15"
            className="learn-hand-path"
            transform="rotate(38 190 141)"
          />
          <rect
            x="34"
            y="104"
            width="152"
            height="114"
            rx="48"
            className="learn-hand-path"
          />
          {HAND_FINGERS.map((finger) => {
            const zone = FINGER_ZONE_CLASS[finger.key];
            const active = activeFinger === finger.key;
            return (
              <g key={finger.key}>
                <rect
                  x={finger.x}
                  y={finger.top}
                  width={finger.w}
                  height={FINGER_BOTTOM - finger.top}
                  rx={finger.w / 2}
                  className={`learn-hand-finger ${zone} ${active ? "is-active" : ""}`}
                />
                {!active && (
                  <circle
                    cx={finger.x + finger.w / 2}
                    cy={finger.top + finger.w / 2}
                    r="10"
                    className={`learn-hand-dot ${zone}`}
                  />
                )}
              </g>
            );
          })}
        </g>
        <circle cx="110" cy="182" r="44" className="learn-hand-badge" />
        <text x="110" y="203" textAnchor="middle" className="learn-hand-letter">
          {side === "left" ? "L" : "R"}
        </text>
      </svg>
    </div>
  );
}

/* The finger zones are also named under the board: the hands show geometry,
   the legend names the colours for anyone reading the keys. */

/* The finger zones are also named under the board: the hands show geometry,
   the legend names the colours for anyone reading the keys. */
const FINGER_ZONES = [
  { finger: "Pinky", label: "Pinky", zone: "is-blue" },
  { finger: "Ring", label: "Ring", zone: "is-green" },
  { finger: "Middle", label: "Middle", zone: "is-yellow" },
  { finger: "Index", label: "Index", zone: "is-red" },
];

interface LearningKeyboardProps {
  activeKey: string | null;
  language?: Language;
}

export default function LearningKeyboard({
  activeKey,
  language = "english",
}: LearningKeyboardProps) {
  const rows = useMemo(() => buildRows(language), [language]);

  const activeFinger = useMemo(() => {
    if (!activeKey) return null;
    const finger =
      language === "urdu"
        ? getUrduFingerFor(activeKey)
        : getFingerFor(activeKey);
    const side =
      finger?.hand === "left" || finger?.hand === "right" ? finger.hand : null;
    return side
      ? { hand: side, finger: finger?.finger?.split(" ")[1] ?? null }
      : null;
  }, [activeKey, language]);

  const activeFingerName = activeFinger?.finger ?? null;

  const normalizedActive =
    activeKey === " " ? " " : (activeKey?.toLowerCase() ?? null);

  return (
    <div className="learn-keyboard">
      <div className="learn-kb-card">
        <div className="learn-kb-rows">
          {rows.map((row, rowIndex) => (
            <div
              key={rowIndex}
              className={`learn-kb-row${
                rowIndex === 4 ? " learn-kb-row--space" : ""
              }`}
            >
              {row.map((slot, slotIndex) => {
                const width =
                  slot.width && slot.width !== 1
                    ? {
                        width: `calc(var(--learn-key-size) * ${slot.width})`,
                      }
                    : undefined;

                if (slot.kind === "blank") {
                  return (
                    <div
                      key={slotIndex}
                      className="learn-kb-key is-plain"
                      style={width}
                    />
                  );
                }

                if (slot.kind === "system") {
                  return (
                    <div
                      key={slotIndex}
                      className="learn-kb-key is-system"
                      style={width}
                    >
                      {slot.label}
                    </div>
                  );
                }

                const isActive =
                  slot.base === "enter" ? false : normalizedActive === slot.base;
                const isSpace = slot.base === " ";

                return (
                  <div
                    key={slotIndex}
                    className={[
                      "learn-kb-key",
                      isSpace
                        ? "is-space"
                        : slot.zone
                          ? `is-colored ${slot.zone}`
                          : "is-plain",
                      slot.urdu ? "is-urdu" : "",
                      isActive ? "is-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={width}
                  >
                    {slot.label}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="learn-hands">
        <Hand
          side="left"
          activeFinger={activeFinger?.hand === "left" ? activeFingerName : null}
        />
        <Hand
          side="right"
          activeFinger={activeFinger?.hand === "right" ? activeFingerName : null}
        />
      </div>

      {language === "urdu" && (
        <div className="learn-kb-combos" aria-label="Urdu key combinations">
          <span className="learn-kb-combos-title">Combinations</span>
          <div className="learn-kb-combos-list">
            {URDU_PHONETIC_COMBOS.slice(0, 12).map((combo) => (
              <span key={combo.sequence} className="learn-kb-combo">
                <kbd>{combo.sequence}</kbd>
                <span className="learn-kb-combo-arrow" aria-hidden="true">
                  →
                </span>
                <span className="learn-kb-combo-char" dir="rtl">
                  {combo.output}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="learn-kb-legend">
        {FINGER_ZONES.map((finger) => (
          <span
            key={finger.finger}
            className={`learn-kb-legend__item ${finger.zone}${
              activeFingerName === finger.finger ? " is-active" : ""
            }`}
          >
            <i aria-hidden="true" />
            {finger.label}
          </span>
        ))}
      </div>
    </div>
  );
}