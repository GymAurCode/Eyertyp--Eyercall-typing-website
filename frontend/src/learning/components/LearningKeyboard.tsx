import { useMemo } from "react";
import { FINGER_MAP, getFingerFor } from "../courseData";
import { URDU_KEYBOARD_ROWS, getUrduFingerFor } from "../urdu/urduKeyboard";
import { URDU_PHONETIC_COMBOS } from "../../lib/urduPhonetic";
import typingHands from "../../assets/typing-hands.png";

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


/* Both hands come from one diagram, so the figure is a single image with a
   highlight ring dropped on the pad of the finger that owns the next key. */
const HANDS_IMAGE = typingHands;

const FINGER_PADS: Record<"left" | "right", Record<string, { x: number; y: number }>> = {
  left: {
    Pinky: { x: 4.5, y: 61.0 },
    Ring: { x: 14.6, y: 34.6 },
    Middle: { x: 25.9, y: 23.0 },
    Index: { x: 36.6, y: 37.0 },
  },
  right: {
    Index: { x: 62.9, y: 37.0 },
    Middle: { x: 74.6, y: 22.6 },
    Ring: { x: 85.7, y: 34.4 },
    Pinky: { x: 94.5, y: 60.4 },
  },
};

function Hands({
  active,
}: {
  active: { hand: "left" | "right"; finger: string | null } | null;
}) {
  const pad =
    active && active.finger ? FINGER_PADS[active.hand][active.finger] : null;

  return (
    <div className="learn-hands">
      <div className="learn-hands__figure">
        <img
          src={HANDS_IMAGE}
          alt=""
          className="learn-hands__img"
          draggable={false}
        />
        {pad && (
          <span
            className="learn-hands__pad"
            aria-hidden="true"
            style={{ left: `${pad.x}%`, top: `${pad.y}%` }}
          />
        )}
      </div>
    </div>
  );
}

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

      <Hands active={activeFinger} />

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