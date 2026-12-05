/**
 * Typing Bubble Trouble — the on-screen keyboard.
 *
 * The game is played by typing letters, which means it needs a keyboard. On a
 * phone there is not one, so this is a compact QWERTY that sends the same
 * keystrokes the physical keyboard would: the game's rules live in one place
 * and do not know or care which of the two produced the letter.
 */

interface TouchKeyboardProps {
  /** Called with the letter that was pressed. */
  onKey: (key: string) => void;
}

/** Three rows of QWERTY. The game only ever uses letters. */
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

export function TouchKeyboard({ onKey }: TouchKeyboardProps) {
  return (
    <div className="bt-keys" role="group" aria-label="On-screen keyboard">
      {ROWS.map((row) => (
        <div className="bt-keys-row" key={row}>
          {[...row].map((letter) => (
            <button
              type="button"
              key={letter}
              className="bt-key"
              /* `pointerdown` would fire before the click and read as a
                 keystroke twice on some browsers; the click alone is both
                 enough and unambiguous. */
              onClick={() => onKey(letter)}
            >
              {letter}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

export default TouchKeyboard;
