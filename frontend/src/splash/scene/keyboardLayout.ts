export type KeyCategory = 'alpha' | 'mod' | 'accent';
export type HandSide = 'left' | 'right';
export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export interface KeyDefinition {
  id: string;
  code: string;
  label: string;
  subLabel?: string;
  row: number;
  xOffset: number; // center x in key units (1u = 1.0)
  width: number;   // width in key units
  category: KeyCategory;
  hand: HandSide;
  finger: FingerName;
}

export const SPLASH_WORD = 'EYERTYPE';

interface RawKey {
  id: string;
  code: string;
  label: string;
  subLabel?: string;
  width?: number;
  category?: KeyCategory;
  hand: HandSide;
  finger: FingerName;
}

const RAW_ROWS: RawKey[][] = [
  // Row 0: Number row (15u total)
  [
    { id: 'ESC', code: 'Escape', label: 'ESC', category: 'accent', hand: 'left', finger: 'pinky' },
    { id: '1', code: 'Digit1', label: '1', subLabel: '!', hand: 'left', finger: 'pinky' },
    { id: '2', code: 'Digit2', label: '2', subLabel: '@', hand: 'left', finger: 'ring' },
    { id: '3', code: 'Digit3', label: '3', subLabel: '#', hand: 'left', finger: 'middle' },
    { id: '4', code: 'Digit4', label: '4', subLabel: '$', hand: 'left', finger: 'index' },
    { id: '5', code: 'Digit5', label: '5', subLabel: '%', hand: 'left', finger: 'index' },
    { id: '6', code: 'Digit6', label: '6', subLabel: '^', hand: 'right', finger: 'index' },
    { id: '7', code: 'Digit7', label: '7', subLabel: '&', hand: 'right', finger: 'index' },
    { id: '8', code: 'Digit8', label: '8', subLabel: '*', hand: 'right', finger: 'middle' },
    { id: '9', code: 'Digit9', label: '9', subLabel: '(', hand: 'right', finger: 'ring' },
    { id: '0', code: 'Digit0', label: '0', subLabel: ')', hand: 'right', finger: 'pinky' },
    { id: 'MINUS', code: 'Minus', label: '-', subLabel: '_', hand: 'right', finger: 'pinky' },
    { id: 'EQUAL', code: 'Equal', label: '=', subLabel: '+', hand: 'right', finger: 'pinky' },
    { id: 'BACKSPACE', code: 'Backspace', label: 'BKSP', width: 2, category: 'mod', hand: 'right', finger: 'pinky' },
  ],
  // Row 1: QWERTY row (15u total)
  [
    { id: 'TAB', code: 'Tab', label: 'TAB', width: 1.5, category: 'mod', hand: 'left', finger: 'pinky' },
    { id: 'Q', code: 'KeyQ', label: 'Q', hand: 'left', finger: 'pinky' },
    { id: 'W', code: 'KeyW', label: 'W', hand: 'left', finger: 'ring' },
    { id: 'E', code: 'KeyE', label: 'E', hand: 'left', finger: 'middle' },
    { id: 'R', code: 'KeyR', label: 'R', hand: 'left', finger: 'index' },
    { id: 'T', code: 'KeyT', label: 'T', hand: 'left', finger: 'index' },
    { id: 'Y', code: 'KeyY', label: 'Y', hand: 'right', finger: 'index' },
    { id: 'U', code: 'KeyU', label: 'U', hand: 'right', finger: 'index' },
    { id: 'I', code: 'KeyI', label: 'I', hand: 'right', finger: 'middle' },
    { id: 'O', code: 'KeyO', label: 'O', hand: 'right', finger: 'ring' },
    { id: 'P', code: 'KeyP', label: 'P', hand: 'right', finger: 'pinky' },
    { id: 'LBRACKET', code: 'BracketLeft', label: '[', subLabel: '{', hand: 'right', finger: 'pinky' },
    { id: 'RBRACKET', code: 'BracketRight', label: ']', subLabel: '}', hand: 'right', finger: 'pinky' },
    { id: 'BACKSLASH', code: 'Backslash', label: '\\', subLabel: '|', width: 1.5, category: 'mod', hand: 'right', finger: 'pinky' },
  ],
  // Row 2: ASDF Home row (15u total)
  [
    { id: 'CAPS', code: 'CapsLock', label: 'CAPS', width: 1.75, category: 'mod', hand: 'left', finger: 'pinky' },
    { id: 'A', code: 'KeyA', label: 'A', hand: 'left', finger: 'pinky' },
    { id: 'S', code: 'KeyS', label: 'S', hand: 'left', finger: 'ring' },
    { id: 'D', code: 'KeyD', label: 'D', hand: 'left', finger: 'middle' },
    { id: 'F', code: 'KeyF', label: 'F', hand: 'left', finger: 'index' },
    { id: 'G', code: 'KeyG', label: 'G', hand: 'left', finger: 'index' },
    { id: 'H', code: 'KeyH', label: 'H', hand: 'right', finger: 'index' },
    { id: 'J', code: 'KeyJ', label: 'J', hand: 'right', finger: 'index' },
    { id: 'K', code: 'KeyK', label: 'K', hand: 'right', finger: 'middle' },
    { id: 'L', code: 'KeyL', label: 'L', hand: 'right', finger: 'ring' },
    { id: 'SEMICOLON', code: 'Semicolon', label: ';', subLabel: ':', hand: 'right', finger: 'pinky' },
    { id: 'QUOTE', code: 'Quote', label: "'", subLabel: '"', hand: 'right', finger: 'pinky' },
    { id: 'ENTER', code: 'Enter', label: 'ENTER', width: 2.25, category: 'accent', hand: 'right', finger: 'pinky' },
  ],
  // Row 3: ZXCV row (15u total)
  [
    { id: 'LSHIFT', code: 'ShiftLeft', label: 'SHIFT', width: 2.25, category: 'mod', hand: 'left', finger: 'pinky' },
    { id: 'Z', code: 'KeyZ', label: 'Z', hand: 'left', finger: 'pinky' },
    { id: 'X', code: 'KeyX', label: 'X', hand: 'left', finger: 'ring' },
    { id: 'C', code: 'KeyC', label: 'C', hand: 'left', finger: 'middle' },
    { id: 'V', code: 'KeyV', label: 'V', hand: 'left', finger: 'index' },
    { id: 'B', code: 'KeyB', label: 'B', hand: 'left', finger: 'index' },
    { id: 'N', code: 'KeyN', label: 'N', hand: 'right', finger: 'index' },
    { id: 'M', code: 'KeyM', label: 'M', hand: 'right', finger: 'index' },
    { id: 'COMMA', code: 'Comma', label: ',', subLabel: '<', hand: 'right', finger: 'middle' },
    { id: 'PERIOD', code: 'Period', label: '.', subLabel: '>', hand: 'right', finger: 'ring' },
    { id: 'SLASH', code: 'Slash', label: '/', subLabel: '?', hand: 'right', finger: 'pinky' },
    { id: 'RSHIFT', code: 'ShiftRight', label: 'SHIFT', width: 2.75, category: 'mod', hand: 'right', finger: 'pinky' },
  ],
  // Row 4: Bottom modifier + Spacebar row (15u total)
  [
    { id: 'LCTRL', code: 'ControlLeft', label: 'CTRL', width: 1.25, category: 'mod', hand: 'left', finger: 'pinky' },
    { id: 'LWIN', code: 'MetaLeft', label: 'SYS', width: 1.25, category: 'mod', hand: 'left', finger: 'thumb' },
    { id: 'LALT', code: 'AltLeft', label: 'ALT', width: 1.25, category: 'mod', hand: 'left', finger: 'thumb' },
    { id: 'SPACE', code: 'Space', label: 'EYERTYPE', width: 6.25, category: 'alpha', hand: 'right', finger: 'thumb' },
    { id: 'RALT', code: 'AltRight', label: 'ALT', width: 1.25, category: 'mod', hand: 'right', finger: 'thumb' },
    { id: 'FN', code: 'ContextMenu', label: 'FN', width: 1.25, category: 'mod', hand: 'right', finger: 'pinky' },
    { id: 'RWIN', code: 'MetaRight', label: 'OPT', width: 1.25, category: 'mod', hand: 'right', finger: 'pinky' },
    { id: 'RCTRL', code: 'ControlRight', label: 'CTRL', width: 1.25, category: 'mod', hand: 'right', finger: 'pinky' },
  ],
];

export const KEYBOARD_COLUMNS = 15;
export const KEYBOARD_ROWS = 5;

export const KEYBOARD_KEYS: KeyDefinition[] = (() => {
  const keys: KeyDefinition[] = [];
  for (let r = 0; r < RAW_ROWS.length; r++) {
    let cursor = 0;
    for (const raw of RAW_ROWS[r]) {
      const width = raw.width ?? 1;
      const xOffset = cursor + width * 0.5 - KEYBOARD_COLUMNS * 0.5;
      keys.push({
        id: raw.id,
        code: raw.code,
        label: raw.label,
        subLabel: raw.subLabel,
        row: r,
        xOffset,
        width,
        category: raw.category ?? 'alpha',
        hand: raw.hand,
        finger: raw.finger,
      });
      cursor += width;
    }
  }
  return keys;
})();

export const KEY_BY_ID: Record<string, KeyDefinition> = Object.fromEntries(
  KEYBOARD_KEYS.map((k) => [k.id, k]),
);

export const KEY_BY_CODE: Record<string, KeyDefinition> = Object.fromEntries(
  KEYBOARD_KEYS.map((k) => [k.code, k]),
);

export function resolveKeyFromEvent(e: KeyboardEvent): KeyDefinition | null {
  if (KEY_BY_CODE[e.code]) return KEY_BY_CODE[e.code];
  const upper = e.key.toUpperCase();
  if (KEY_BY_ID[upper]) return KEY_BY_ID[upper];
  if (e.key === ' ') return KEY_BY_ID['SPACE'];
  return null;
}
