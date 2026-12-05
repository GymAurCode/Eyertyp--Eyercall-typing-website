import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AtSign,
  Clock,
  Hash,
  Languages,
  Quote,
  Type,
  Pencil,
  Gauge,
} from "lucide-react";
import {
  CUSTOM,
  TIME_PRESETS,
  TIME_MAX,
  TIME_MIN,
  WORDS_MAX,
  WORDS_MIN,
  WORD_PRESETS,
  customTimeLabel,
  customWordsLabel,
  isSaveableTest,
  useTestConfig,
  type TestMode,
} from "../../stores/testConfigStore";
import {
  DEFAULT_WORD_LIST,
  isTestLanguage,
  isWordListKey,
  wordListsFor,
} from "../../lib/wordlists";
import { useSettingsStore } from "../../stores/settingsStore";
import { QUOTE_LENGTH_LABELS, type QuoteLength } from "../../lib/quotes";
import {
  Button,
  Input,
  Modal,
  Segmented,
  Textarea,
} from "../ui";

export interface TestToolbarProps {
  /** Options are frozen while the user is mid-test. */
  disabled?: boolean;
}

/* ── Section 1: modifiers ───────────────────────────────────── */

function LanguageDifficultyOptions({ disabled }: { disabled: boolean }) {
  const settings = useSettingsStore((s) => s.settings);
  const set = useSettingsStore((s) => s.set);
  const language = isTestLanguage(settings.language) ? settings.language : "en";
  const lists = wordListsFor(language);
  const selectedList =
    lists.find((list) => list.key === settings.word_list)?.key ??
    DEFAULT_WORD_LIST[language];

  return (
    <div className="test-toolbar-selectors">
      <label className="test-toolbar-select">
        <Languages size={14} aria-hidden="true" />
        <span>Language</span>
        <select
          aria-label="Test language"
          value={language}
          disabled={disabled}
          onChange={(event) => {
            if (isTestLanguage(event.currentTarget.value)) {
              set({ language: event.currentTarget.value });
            }
          }}
        >
          <option value="en">English</option>
          <option value="ur">اردو</option>
        </select>
      </label>

      <label className="test-toolbar-select">
        <Gauge size={14} aria-hidden="true" />
        <span>Difficulty</span>
        <select
          aria-label="Word list difficulty"
          value={selectedList}
          disabled={disabled}
          onChange={(event) => {
            const wordList = event.currentTarget.value;
            if (isWordListKey(wordList)) {
              set({ word_list: wordList });
            }
          }}
        >
          {lists.map((list) => {
            const level = list.key.endsWith("_200")
              ? "Easy"
              : list.key === "ur_long"
                ? "Long phrases"
                : "Standard";
            return (
              <option key={list.key} value={list.key}>
                {level} · {list.size.toLocaleString()} words
              </option>
            );
          })}
        </select>
      </label>
    </div>
  );
}

function ModifierToggles({ disabled }: { disabled: boolean }) {
  const punctuation = useTestConfig((s) => s.punctuation);
  const numbers = useTestConfig((s) => s.numbers);
  const mode = useTestConfig((s) => s.mode);
  const setPunctuation = useTestConfig((s) => s.setPunctuation);
  const setNumbers = useTestConfig((s) => s.setNumbers);

  // Quotes are fixed prose: adding punctuation or digits would corrupt them.
  const locked = mode === "quote";

  return (
    <>
      <button
        type="button"
        aria-pressed={punctuation}
        disabled={disabled || locked}
        onClick={() => setPunctuation(!punctuation)}
        title={locked ? "Unavailable for quotes" : "Add punctuation and capitals"}
        className="toolbar-toggle"
      >
        <AtSign size={14} aria-hidden="true" />
        punctuation
      </button>
      <button
        type="button"
        aria-pressed={numbers}
        disabled={disabled || locked}
        onClick={() => setNumbers(!numbers)}
        title={locked ? "Unavailable for quotes" : "Mix in numbers"}
        className="toolbar-toggle"
      >
        <Hash size={14} aria-hidden="true" />
        numbers
      </button>
    </>
  );
}

/* ── Section 2: mode ────────────────────────────────────────── */

const MODES: Array<{
  value: TestMode;
  label: string;
  icon: typeof Clock;
}> = [
  { value: "time", label: "time", icon: Clock },
  { value: "words", label: "words", icon: Hash },
  { value: "quote", label: "quote", icon: Quote },
  { value: "custom", label: "custom", icon: Pencil },
];

function ModeSelector({ disabled }: { disabled: boolean }) {
  const mode = useTestConfig((s) => s.mode);
  const setMode = useTestConfig((s) => s.setMode);

  return (
    <Segmented
      ariaLabel="Test mode"
      disabled={disabled}
      value={mode}
      onChange={setMode}
      options={MODES.map((m) => ({
        value: m.value,
        label: (
          <>
            <m.icon size={13} aria-hidden="true" />
            {m.label}
          </>
        ),
      }))}
    />
  );
}

/* ── Section 3: dynamic options ─────────────────────────────── */

const SLIDE_TRANSITION = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.15, ease: "easeOut" as const },
};

function OptionButton({
  active,
  onClick,
  children,
  srLabel,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  srLabel?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={srLabel}
      onClick={onClick}
      className="toolbar-option"
    >
      {children}
    </button>
  );
}

function TimeOptions({ disabled }: { disabled: boolean }) {
  const timePreset = useTestConfig((s) => s.timePreset);
  const setTimePreset = useTestConfig((s) => s.setTimePreset);
  const label = useTestConfig(customTimeLabel);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => useTestConfig.getState().customTime);

  return (
    <>
      {TIME_PRESETS.map((t) => (
        <OptionButton
          key={t}
          active={timePreset === t}
          onClick={() => setTimePreset(t)}
          srLabel={`${t} second test`}
        >
          {t}s
        </OptionButton>
      ))}
      <OptionButton
        active={timePreset === CUSTOM}
        onClick={() => !disabled && setOpen(true)}
        srLabel="Custom duration"
      >
        {label ?? "custom"}
      </OptionButton>

      <NumberDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Custom duration"
        label="Seconds"
        initial={draft}
        onOpen={() => setDraft(useTestConfig.getState().customTime)}
        min={TIME_MIN}
        max={TIME_MAX}
        save={(value) => {
          const store = useTestConfig.getState();
          store.setCustomTime(value);
          store.setTimePreset(CUSTOM);
          setOpen(false);
        }}
      />
    </>
  );
}

function WordOptions({ disabled }: { disabled: boolean }) {
  const wordPreset = useTestConfig((s) => s.wordPreset);
  const setWordPreset = useTestConfig((s) => s.setWordPreset);
  const label = useTestConfig(customWordsLabel);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => useTestConfig.getState().customWords);

  return (
    <>
      {WORD_PRESETS.map((w: number) => (
        <OptionButton
          key={w}
          active={wordPreset === w}
          onClick={() => setWordPreset(w)}
          srLabel={`${w} word test`}
        >
          {w}
        </OptionButton>
      ))}
      <OptionButton
        active={wordPreset === CUSTOM}
        onClick={() => !disabled && setOpen(true)}
        srLabel="Custom word count"
      >
        {label ?? "custom"}
      </OptionButton>

      <NumberDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Custom word count"
        label="Words"
        initial={draft}
        onOpen={() => setDraft(useTestConfig.getState().customWords)}
        min={WORDS_MIN}
        max={WORDS_MAX}
        save={(value) => {
          const store = useTestConfig.getState();
          store.setCustomWords(value);
          store.setWordPreset(CUSTOM);
          setOpen(false);
        }}
      />
    </>
  );
}

const QUOTE_LENGTHS: QuoteLength[] = ["all", "short", "medium", "long"];

function QuoteOptions() {
  const quoteLength = useTestConfig((s) => s.quoteLength);
  const setQuoteLength = useTestConfig((s) => s.setQuoteLength);

  return (
    <>
      {QUOTE_LENGTHS.map((l) => (
        <OptionButton
          key={l}
          active={quoteLength === l}
          onClick={() => setQuoteLength(l)}
          srLabel={`${l} quotes`}
        >
          {QUOTE_LENGTH_LABELS[l]}
        </OptionButton>
      ))}
    </>
  );
}

function CustomOptions({ disabled }: { disabled: boolean }) {
  const customText = useTestConfig((s) => s.customText);
  const [customWords, setCustomWords] = useState(
    () => useTestConfig.getState().customWords,
  );
  const useCustomText = useTestConfig((s) => s.useCustomText);
  const wordLabel = useTestConfig(customWordsLabel);
  const [textOpen, setTextOpen] = useState(false);
  const [wordsOpen, setWordsOpen] = useState(false);

  return (
    <>
      <OptionButton
        active={useCustomText}
        onClick={() => !disabled && setTextOpen(true)}
        srLabel="Use your own text"
      >
        <Type size={13} aria-hidden="true" />
        custom text
      </OptionButton>
      <OptionButton
        active={!useCustomText}
        onClick={() => !disabled && setWordsOpen(true)}
        srLabel="Custom word count"
      >
        {wordLabel ?? "custom words"}
      </OptionButton>

      <TextDialog
        open={textOpen}
        onClose={() => setTextOpen(false)}
        initial={customText}
        save={(value) => {
          const store = useTestConfig.getState();
          store.setCustomText(value);
          store.setUseCustomText(true);
          setTextOpen(false);
        }}
      />

      <NumberDialog
        open={wordsOpen}
        onClose={() => setWordsOpen(false)}
        title="Custom word count"
        label="Words"
        initial={customWords}
        onOpen={() => setCustomWords(useTestConfig.getState().customWords)}
        min={WORDS_MIN}
        max={WORDS_MAX}
        save={(value) => {
          const store = useTestConfig.getState();
          store.setCustomWords(value);
          store.setUseCustomText(false);
          store.setWordPreset(CUSTOM);
          setWordsOpen(false);
        }}
      />
    </>
  );
}

/* ── Dialogs ────────────────────────────────────────────────── */

interface NumberDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  label: string;
  /** Current stored value, used to seed the field each time it opens. */
  initial: string;
  /** Called when the dialog opens, to re-read the latest store value. */
  onOpen: () => void;
  min: number;
  max: number;
  save: (value: string) => void;
}

function NumberDialog({
  open,
  onClose,
  title,
  label,
  initial,
  onOpen,
  min,
  max,
  save,
}: NumberDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const wasOpen = useRef(false);

  // Re-seed on open so a cancelled edit never leaks into the next open.
  useEffect(() => {
    if (open && !wasOpen.current) {
      onOpen();
      setValue(initial);
      setError(null);
    }
    wasOpen.current = open;
  }, [open, onOpen, initial]);

  const submit = () => {
    const n = Number(value);
    if (!Number.isFinite(n) || value.trim() === "") {
      setError("Enter a number.");
      return;
    }
    // 0 is the documented escape hatch for an unlimited test.
    if (n !== 0 && (n < min || n > max)) {
      setError(`Enter a value between ${min} and ${max}, or 0 for unlimited.`);
      return;
    }
    save(String(n));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={`Enter a value between ${min} and ${max}. Use 0 for an unlimited test.`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          label={label}
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          value={value}
          autoFocus
          error={error ?? undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
      </form>
    </Modal>
  );
}

interface TextDialogProps {
  open: boolean;
  onClose: () => void;
  initial: string;
  save: (value: string) => void;
}

function TextDialog({ open, onClose, initial, save }: TextDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (value.trim().length === 0) {
      setError("Paste or type some text to test.");
      return;
    }
    save(value.trim());
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Custom text"
      description="Paste or type the text you want to practise. Newlines are treated as spaces."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            Use this text
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea
          label="Your text"
          value={value}
          rows={6}
          autoFocus
          placeholder="The quick brown fox…"
          error={error ?? undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
        <p className="text-xs text-[var(--text-subtle)]">
          {value.trim().length} characters · custom text runs in your browser and
          is not saved to your account.
        </p>
      </form>
    </Modal>
  );
}

/* ── Toolbar ────────────────────────────────────────────────── */

export default function TestToolbar({ disabled = false }: TestToolbarProps) {
  const mode = useTestConfig((s) => s.mode);
  const resolvedTime = useTestConfig((s) => s.resolvedTime);
  const resolvedWords = useTestConfig((s) => s.resolvedWords);
  const unsaveable = useTestConfig((s) => s.unsaveable);

  return (
    <div className="test-toolbar" role="group" aria-label="Test configuration">
      <div className="toolbar">
        <div className="toolbar-section">
          <ModifierToggles disabled={disabled} />
        </div>

        <span className="toolbar-divider" aria-hidden="true" />

        <div className="toolbar-section">
          <ModeSelector disabled={disabled} />
        </div>

        <span className="toolbar-divider" aria-hidden="true" />

        {/* Cross-fade between mode-specific option sets. */}
        <div className="toolbar-section toolbar-options">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              className="toolbar-options-inner"
              {...SLIDE_TRANSITION}
            >
              {mode === "time" && <TimeOptions disabled={disabled} />}
              {mode === "words" && <WordOptions disabled={disabled} />}
              {mode === "quote" && <QuoteOptions />}
              {mode === "custom" && <CustomOptions disabled={disabled} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <LanguageDifficultyOptions disabled={disabled} />

      {/* Only warn when the chosen test genuinely cannot be saved. */}
      {unsaveable && (
        <p className="toolbar-note">
          {mode === "quote" || mode === "custom"
            ? "This test runs locally and is not saved to your account."
            : !isSaveableTest(mode, resolvedTime, resolvedWords)
              ? `${resolvedTime}s / ${resolvedWords} words exceeds the server limit — this test runs locally and is not saved.`
              : null}
        </p>
      )}
    </div>
  );
}
