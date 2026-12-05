import { Minus, Plus, Check } from "lucide-react";
import type { EncounterRecord, SpeedChoice } from "../types";

/**
 * The speed choice.
 *
 * Shown only after a paragraph is finished *and* its roster is cleared. It
 * states the speed you finished at, the speed you would move to, and exactly
 * what each option does — and there is no timer and no default, because the
 * progression must never advance on its own.
 *
 * Neither option awards points. The game's scoring rules pay for eliminations
 * and nothing else, so the bonus line on this screen says "no bonus" on purpose:
 * it is easier to trust a rule that is stated than one that is silently absent.
 */
interface SpeedChoiceProps {
  record: EncounterRecord;
  onChoose: (choice: SpeedChoice) => void;
}

export function SpeedChoice({ record, onChoose }: SpeedChoiceProps) {
  const nextTarget = record.targetWpm + 5;

  return (
    <div className="dc-overlay">
      <div className="dc-choice">
        <header className="dc-choice-head">
          <span className="dc-choice-kicker">Encounter {record.encounter} cleared</span>
          <h2 className="dc-choice-title">Choose your next speed</h2>
        </header>

        {/* What was actually done, so the choice is informed rather than blind. */}
        <dl className="dc-choice-summary">
          <Summary label="Target" value={`${record.targetWpm} wpm`} />
          <Summary label="You typed" value={`${record.actualWpm} wpm`} />
          <Summary label="Accuracy" value={`${record.accuracy}%`} />
          <Summary
            label="Hostiles"
            value={`${record.enemiesEliminated} / ${record.enemiesTotal}`}
          />
          <Summary label="Time" value={`${(record.durationMs / 1000).toFixed(1)}s`} />
          <Summary label="Score" value={`+${record.scoreGained}`} />
        </dl>

        <div className="dc-choice-options">
          <button
            type="button"
            className="dc-choice-option dc-choice-option--primary"
            onClick={() => onChoose("increase")}
          >
            <span className="dc-choice-option-icon" aria-hidden="true">
              <Plus size={18} />
            </span>
            <span className="dc-choice-option-title">Increase speed by 5 wpm</span>
            <span className="dc-choice-option-delta">
              <span className="dc-choice-from">{record.targetWpm}</span>
              <span className="dc-choice-arrow" aria-hidden="true">
                →
              </span>
              <span className="dc-choice-to">{nextTarget}</span>
            </span>
            <span className="dc-choice-option-note">
              Harder paragraphs, more hostiles, a tighter clock. No bonus points — the
              scoring rules only pay for eliminations.
            </span>
          </button>

          <button
            type="button"
            className="dc-choice-option"
            onClick={() => onChoose("stay")}
          >
            <span className="dc-choice-option-icon" aria-hidden="true">
              <Minus size={18} />
            </span>
            <span className="dc-choice-option-title">Stay at {record.targetWpm} wpm</span>
            <span className="dc-choice-option-delta">
              <span className="dc-choice-from">{record.targetWpm}</span>
              <span className="dc-choice-arrow" aria-hidden="true">
                →
              </span>
              <span className="dc-choice-to">{record.targetWpm}</span>
            </span>
            <span className="dc-choice-option-note">
              Keep the same target for the next paragraph and carry your score as it is.
            </span>
          </button>
        </div>

        <p className="dc-choice-foot">
          <Check size={13} aria-hidden="true" />
          Paragraph {record.encounter} is saved. You can keep this run from the games page.
        </p>
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="dc-choice-summary-item">
      <dt className="dc-hud-label">{label}</dt>
      <dd className="dc-choice-summary-value">{value}</dd>
    </div>
  );
}