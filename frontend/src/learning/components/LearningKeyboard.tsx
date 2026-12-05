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

function blanks(count: number): Slot[] {
  return Array.from({ length: count }, () => ({ kind: "blank" as const }));
}

function buildRows(language: Language): Slot[][] {
  const spaceRow: Slot[] = [
    { kind: "key", base: " ", label: "", zone: null, width: 9 },
  ];
  const backspace: Slot = { kind: "system", label: "", width: 1.6 };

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
      [...blanks(13), backspace],
      [
        { kind: "system", label: "", width: 1.3 },
        ...URDU_KEYBOARD_ROWS.top.map(urduKey),
      ],
      [
        { kind: "system", label: "", width: 1.4 },
        ...URDU_KEYBOARD_ROWS.home.map(urduKey),
        { kind: "key", base: "enter", label: "", zone: "is-blue", width: 2.2 },
      ],
      [
        { kind: "system", label: "", width: 2.2 },
        ...URDU_KEYBOARD_ROWS.bottom.map(urduKey),
        { kind: "system", label: "", width: 2.2 },
      ],
      spaceRow,
    ];
  }

  return [
    [...blanks(13), backspace],
    [
      { kind: "system", label: "", width: 1.3 },
      ...TOP_KEYS.map(englishKey),
      ...TOP_EXTRA.map(englishKey),
    ],
    [
      { kind: "system", label: "", width: 1.4 },
      ...HOME_KEYS.map(englishKey),
      { kind: "key", base: "enter", label: "", zone: "is-blue", width: 2.2 },
    ],
    [
      { kind: "system", label: "", width: 2.2 },
      ...BOTTOM_KEYS.map(englishKey),
      { kind: "system", label: "", width: 2.2 },
    ],
    spaceRow,
  ];
}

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
  const activePos = activeFinger?.replace(/^(Left|Right) /, "") ?? null;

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
            const active = activePos === finger.key;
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

function MonkeyMascot() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path
        d="M28 84 Q12 92 14 108"
        stroke="#525252"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M92 84 Q108 92 106 108"
        stroke="#525252"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="26" cy="52" r="15" fill="#626262" />
      <circle cx="94" cy="52" r="15" fill="#626262" />
      <circle cx="26" cy="52" r="9" fill="#AAAAAA" />
      <circle cx="94" cy="52" r="9" fill="#AAAAAA" />
      <ellipse cx="60" cy="96" rx="24" ry="22" fill="#626262" />
      <ellipse cx="60" cy="99" rx="14" ry="13" fill="#C3C3C3" />
      <circle cx="60" cy="54" r="30" fill="#626262" />
      <ellipse cx="60" cy="62" rx="23" ry="20" fill="#C3C3C3" />
      <circle cx="50" cy="53" r="4" fill="#252525" />
      <circle cx="70" cy="53" r="4" fill="#252525" />
      <circle cx="51.5" cy="51.5" r="1.3" fill="#ffffff" />
      <circle cx="71.5" cy="51.5" r="1.3" fill="#ffffff" />
      <ellipse cx="60" cy="69" rx="11" ry="8" fill="#D6D6D6" />
      <circle cx="56" cy="66.5" r="1.6" fill="#4F4F4F" />
      <circle cx="64" cy="66.5" r="1.6" fill="#4F4F4F" />
      <path
        d="M54 71 Q60 76 66 71"
        stroke="#4F4F4F"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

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
    if (language === "urdu") return getUrduFingerFor(activeKey);
    return getFingerFor(activeKey);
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
        <div className="learn-kb-mascot">
          <MonkeyMascot />
        </div>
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

      <div className="learn-hands" aria-hidden="true">
        <Hand
          side="left"
          activeFinger={
            activeFinger?.hand === "left" ? activeFingerName : null
          }
        />
        <Hand
          side="right"
          activeFinger={
            activeFinger?.hand === "right" ? activeFingerName : null
          }
        />
      </div>
    </div>
  );
}
