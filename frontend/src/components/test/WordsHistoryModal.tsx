import { useMemo } from "react";
import type { TypingEngine } from "../../engine/typingEngine";
import { Modal } from "../ui";
import { buildWordsHistory } from "./wordsHistory";

export interface WordsHistoryModalProps {
  open: boolean;
  onClose: () => void;
  /** The expected text for the finished test. */
  text: string;
  /** The finished engine, used to replay the keystroke log. */
  engine: TypingEngine | null;
}

/**
 * Lists every word from the finished test, highlighting the ones that contained
 * a mistake. Opened from the results screen.
 */
export default function WordsHistoryModal({
  open,
  onClose,
  text,
  engine,
}: WordsHistoryModalProps) {
  const entries = useMemo(
    () => (open ? buildWordsHistory(text, engine) : []),
    [open, text, engine],
  );

  const wrongCount = entries.filter((e) => e.hadError).length;
  const total = entries.length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Words history"
      description={
        total > 0
          ? `${total - wrongCount} of ${total} words typed correctly`
          : "No words recorded"
      }
      size="lg"
    >
      {entries.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">
          No words to show for this test.
        </p>
      ) : (
        <ul className="words-history">
          {entries.map((entry, i) => (
            <li
              key={`${entry.word}-${i}`}
              className={`words-history-item${entry.hadError ? " is-wrong" : ""}`}
            >
              <span className="words-history-word">{entry.word}</span>
              {entry.hadError && (
                <span className="words-history-pct">
                  {Math.round(entry.accuracy * 100)}%
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
