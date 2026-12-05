import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CloudOff, RotateCcw } from "lucide-react";
import { playClick, unlockAudio } from "../lib/clickSound";
import type { TestCompleteResponse } from "../lib/types";
import { isWordListKey, wordListForLanguage, type WordListKey } from "../lib/wordlists";
import {
  useTypingTest,
  sampleFromTotals,
  type FallbackResult,
  type StartTestOptions,
} from "../engine/useTypingTest";
import {
  hasStartedTyping,
  isFinishedPhase,
  isTypingPhase,
  type PerfSample,
} from "../engine/testState";
import { useTestConfig } from "../stores/testConfigStore";
import { useSettingsStore } from "../stores/settingsStore";
import { getLayout, type KeyEventLike } from "../layouts";
import {
  UrduPhoneticTransliterator,
  phoneticNextKey,
  tokenForEvent,
} from "../lib/urduPhonetic";
import type { CaretStyle } from "../lib/types";
import { Button, ErrorBoundary } from "../components/ui";
import WordsViewport from "../components/test/WordsViewport";
import LiveStatsBar from "../components/test/LiveStatsBar";
import TestToolbar from "../components/test/TestToolbar";
import TestNotices from "../components/test/TestNotices";
import {
  VirtualKeyboard,
  useKeyFlash,
} from "../components/test/VirtualKeyboard";
import LayoutKeyboard from "../components/test/LayoutKeyboard";
import ResultsScreen from "../components/test/ResultsScreen";
import AdBanner from "../components/ads/AdBanner";
import { useAdManager } from "../components/ads/AdManager";

let completedTestSequence = 0;

export default function TestPage() {
  const {
    recordCompletedTest,
    setTestResultsReady,
    isInterstitialOpen,
  } = useAdManager();
  const completionHandledRef = useRef(false);
  const settings = useSettingsStore((s) => s.settings);
  const isUrdu = settings.language === "ur";
  const layout = useMemo(
    () =>
      getLayout(settings.keyboard_layout, {
        urduDigits: settings.urdu_digits,
      }),
    [settings.keyboard_layout, settings.urdu_digits],
  );
  const transliteratorRef = useRef<UrduPhoneticTransliterator | null>(null);
  if (transliteratorRef.current === null) {
    transliteratorRef.current = new UrduPhoneticTransliterator();
  }
  const lastPhysicalCodeRef = useRef<string | null>(null);
  /** Buffered phonetic keys, mirrored into state so the key hint can advance. */
  const [phoneticPending, setPhoneticPending] = useState("");

  const mode = useTestConfig((s) => s.mode);
  const resolvedTime = useTestConfig((s) => s.resolvedTime);
  const resolvedWords = useTestConfig((s) => s.resolvedWords);
  const punctuation = useTestConfig((s) => s.punctuation);
  const numbers = useTestConfig((s) => s.numbers);
  const stopOnError = useTestConfig((s) => s.stopOnError);
  const quoteLength = useTestConfig((s) => s.quoteLength);
  const customText = useTestConfig((s) => s.customText);
  const unsaveable = useTestConfig((s) => s.unsaveable);

  const wordList: WordListKey = wordListForLanguage(
    isUrdu ? "ur" : "en",
    isWordListKey(settings.word_list) ? settings.word_list : "en_1k",
  );

  const config = useMemo<StartTestOptions>(
    () => ({
      mode,
      durationSeconds: mode === "time" ? resolvedTime : 0,
      wordCount: mode === "words" ? resolvedWords : 0,
      punctuation,
      numbers,
      stopOnError,
      wordList,
      language: isUrdu ? "ur" : "en",
      quoteLength,
      customText,
      unsaveable,
    }),
    [
      mode,
      resolvedTime,
      resolvedWords,
      punctuation,
      numbers,
      stopOnError,
      wordList,
      isUrdu,
      quoteLength,
      customText,
      unsaveable,
    ],
  );

  /**
   * Restart when any test-defining option changes. Deliberately excludes live
   * stats, so typing never triggers a restart.
   */
  const restartKey = [
    mode,
    resolvedTime,
    resolvedWords,
    punctuation,
    numbers,
    stopOnError,
    wordList,
    isUrdu,
    quoteLength,
    customText,
    unsaveable,
  ].join("|");

  const [saved, setSaved] = useState<TestCompleteResponse | null>(null);
  const [fallback, setFallback] = useState<FallbackResult | null>(null);
  const [samples, setSamples] = useState<PerfSample[]>([]);

  const onFinish = useCallback(
    (result: TestCompleteResponse | null, local: FallbackResult) => {
      if (!completionHandledRef.current) {
        completionHandledRef.current = true;
        completedTestSequence += 1;
        recordCompletedTest(`test-completion-${completedTestSequence}`);
      }
      setSaved(result);
      setFallback(local);
    },
    [recordCompletedTest],
  );

  const {
    state,
    engine,
    buildChartSamples,
    restart,
    finishNow,
    handleChar,
    handleBackspace,
    handleDeleteWord,
  } = useTypingTest({ config, restartKey, onFinish });

  /**
   * Urdu input.
   *
   * The viewport resolves one physical key at a time, but a phonetic key can be
   * the start of a combination (`s` → `sh`). The transliterator therefore
   * buffers and returns zero, one, or two Urdu characters; the viewport feeds
   * each committed character to the engine. Passing the remaining expected text
   * lets it decide immediately whether `s` is س or the start of ش.
   */
  const resolveUrduKey = useCallback(
    (event: KeyEventLike): string | null => {
      if (!isUrdu) return null;
      const transliterator = transliteratorRef.current;
      if (!transliterator) return null;

      const token = tokenForEvent(event);
      if (token === null) return null;

      lastPhysicalCodeRef.current = event.code || null;
      const expected = engine
        ? engine.text.slice(engine.snapshot().pos)
        : "";
      const output = transliterator.push(token, expected);
      setPhoneticPending(transliterator.pending);
      return output;
    },
    [isUrdu, engine],
  );

  /** Backspace first removes a buffered key, then the engine's last character. */
  const handleUrduBackspace = useCallback(() => {
    const transliterator = transliteratorRef.current;
    if (transliterator?.backspace()) {
      setPhoneticPending(transliterator.pending);
      return;
    }
    handleBackspace();
  }, [handleBackspace]);

  const handleUrduDeleteWord = useCallback(() => {
    transliteratorRef.current?.reset();
    setPhoneticPending("");
    handleDeleteWord();
  }, [handleDeleteWord]);

  // A new test starts with an empty buffer, whatever the previous run left.
  useEffect(() => {
    transliteratorRef.current?.reset();
    setPhoneticPending("");
    lastPhysicalCodeRef.current = null;
  }, [engine]);

  const { pressedKey, lastResult, flash, clear } = useKeyFlash();
  const [focused, setFocused] = useState(true);
  const [shiftHeld, setShiftHeld] = useState(false);
  const restartRef = useRef(restart);
  const finishRef = useRef(finishNow);
  restartRef.current = restart;
  finishRef.current = finishNow;

  /*
   * Mirrors the phase for the global key handler. The handler is registered
   * once per config change, and reading `state.phase` from a ref keeps it from
   * needing to be re-registered (and keeps Enter/Esc working) on every state
   * update — including the update that moves us onto the results screen.
   */
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const adInterstitialOpenRef = useRef(isInterstitialOpen);
  adInterstitialOpenRef.current = isInterstitialOpen;

  // Browsers require a user gesture before audio can play.
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("keydown", unlock, { once: true });
    return () => window.removeEventListener("keydown", unlock);
  }, []);

  // Mirror keystrokes onto the on-screen keyboard, using the engine as the
  // source of truth so the flash can't drift from the recorded event.
  useEffect(() => {
    if (!engine) return;
    return engine.subscribe(() => {
      const events = engine.events;
      if (events.length === 0) return;
      const last = events[events.length - 1];
      if (last.t !== "c") return;

      const index = Math.min(engine.snapshot().pos - 1, engine.text.length - 1);
      const expected = engine.text[index];
      flash(last.k === " " ? " " : last.k, last.k === expected);

      if (settings.sound_enabled) playClick();
    });
  }, [engine, settings.sound_enabled, flash]);

  useEffect(() => {
    if (state.phase !== "ready" && state.phase !== "running") clear();
  }, [state.phase, clear]);

  /**
   * Global shortcuts.
   *
   * On the results screen Enter and Escape always start a new test — including
   * for an unlimited run, where Escape means "finish" *during* the test and so
   * used to arrive here already spent and do nothing.
   *
   * Tab+Enter and Escape always restart; bare Enter restarts only when the
   * setting is on. In an unlimited test, Enter also ends the test (there is no
   * countdown to do it).
   *
   * `KeyboardEvent` has no "Tab is held" flag, so Tab's own keydown/keyup are
   * tracked to recognise the chord.
   */
  useEffect(() => {
    let tabHeld = false;
    const infinite = config.mode === "time" && config.durationSeconds === 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (adInterstitialOpenRef.current) {
        e.preventDefault();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      const isTypingBridge =
        target instanceof HTMLElement && target.hasAttribute("data-typing-bridge");
      const inField =
        !isTypingBridge &&
        (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "A");

      if (e.key === "Tab") {
        tabHeld = true;
        return;
      }

      if (inField) return;

      // Results screen: both keys mean "start another test".
      if (isFinishedPhase(phaseRef.current)) {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          restartRef.current();
        }
        return;
      }

      if (e.key === "Enter" && (tabHeld || settings.restart_with_enter)) {
        e.preventDefault();
        restartRef.current();
        return;
      }

      // Unlimited tests have no timer, so Enter ends the run instead.
      if (e.key === "Enter" && infinite) {
        e.preventDefault();
        finishRef.current();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        // In an unlimited test Escape ends the run; otherwise it restarts.
        if (infinite) finishRef.current();
        else restartRef.current();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabHeld = false;
    };
    const onBlur = () => {
      tabHeld = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [settings.restart_with_enter, config]);

  /**
   * Snapshot the chart samples the instant the test is over.
   *
   * `fallback` is the gate rather than the phase alone: the phase flips to
   * "finished" in the same batch that delivers the local metrics, and a phase
   * check on its own could latch the flag before they arrive, leaving the
   * chart permanently empty.
   */
  const finishHandledRef = useRef(false);
  useEffect(() => {
    if (!isFinishedPhase(state.phase)) {
      // A new test is starting: drop the previous run's data.
      finishHandledRef.current = false;
      completionHandledRef.current = false;
      setSaved(null);
      setFallback(null);
      setSamples([]);
      return;
    }

    if (finishHandledRef.current || !fallback) return;
    finishHandledRef.current = true;

    // A run under a second can leave no per-second tallies at all. Synthesise
    // one point from the final totals so the chart always has something to
    // draw rather than collapsing to an empty box.
    const built = buildChartSamples();
    setSamples(built.length > 0 ? built : [sampleFromTotals(fallback)]);
  }, [state.phase, buildChartSamples, fallback]);

  const typing = isTypingPhase(state.phase);

  // The toolbar freezes only once the first keystroke lands, not during
  // "ready" — the user is meant to pick these options *before* typing.
  const startedTyping = hasStartedTyping(state.phase);

  const caretStyle = (settings.caret_style as CaretStyle) ?? "line";

  // The keyboard flash needs the expected character, read from the live pos.
  const remainingText = engine
    ? engine.text.slice(engine.snapshot().pos)
    : "";
  const expectedKey = remainingText[0] ?? "";
  const phoneticKey = isUrdu
    ? phoneticPending
      ? phoneticNextKey(remainingText, undefined, phoneticPending)
      : phoneticNextKey(expectedKey)
    : null;
  const expectedCode =
    phoneticKey?.code ?? layout.findKeyForChar(expectedKey)?.key.code ?? null;
  const pressedCode = pressedKey
    ? (isUrdu ? lastPhysicalCodeRef.current : null) ??
      layout.findKeyForChar(pressedKey)?.key.code ??
      null
    : null;

  const showWords =
    (mode === "words" || mode === "custom") && settings.show_timer;

  // The typing surface and the results are mutually exclusive, and both must be
  // able to appear. `save-failed` counts as finished here: the save failed, not
  // the test, and the run's numbers are known — hiding them behind a retry
  // banner is what made an unsaveable result look like a frozen screen.
  const finished = isFinishedPhase(state.phase);
  const showTestView = !finished;
  const showResults = finished && fallback !== null;

  useEffect(() => {
    setTestResultsReady(showResults);
    return () => setTestResultsReady(false);
  }, [setTestResultsReady, showResults]);

  return (
    <div className="test-page">
      <div className="test-wrap">
        <TestNotices offline={state.offline} />

        {/*
          Deliberately not wrapped in AnimatePresence.

          The test view and the results are swapped with plain conditionals, as
          they always were. `mode="wait"` would hold the results back until the
          outgoing view's exit animation finished, which reintroduces exactly
          the blank-screen failure this fix removes: if an exit never completes,
          the results simply never mount. The one AnimatePresence in this flow
          (the toolbar's mode-options cross-fade) keeps its own keyed wrapper
          and is unaffected.
        */}
        {/* ── Test view ── */}
        {showTestView && (
          <>
            <TestToolbar disabled={startedTyping} />

            <div className="card">
              {/* The viewport is only mounted once an engine exists. It reads
                  engine state during render, so mounting it earlier (while the
                  test text is still being fetched) would crash. */}
              {engine ? (
                <>
                  <LiveStatsBar
                    live={state.live}
                    showWpm={settings.show_wpm}
                    showAccuracy={settings.show_accuracy}
                    showTimer={settings.show_timer && mode === "time"}
                    showWords={showWords}
                    durationSeconds={mode === "time" ? resolvedTime : 0}
                  />
                  <WordsViewport
                    engine={engine}
                    active={typing}
                    onChar={handleChar}
                    onBackspace={isUrdu ? handleUrduBackspace : handleBackspace}
                    onDeleteWord={
                      isUrdu ? handleUrduDeleteWord : handleDeleteWord
                    }
                    onFocusChange={setFocused}
                    fontSize={settings.font_size}
                    fontFamily={settings.font_family}
                    fontWeight={settings.font_weight}
                    lineHeight={settings.line_height}
                    caretStyle={caretStyle}
                    smoothCaret={settings.smooth_caret}
                    cursorBlink={settings.cursor_blink}
                    cursorBlinkSpeed={settings.cursor_blink_speed}
                    cursorColorMode={settings.cursor_color_mode}
                    cursorColor={settings.cursor_color}
                    blindMode={settings.blind_mode}
                    ariaLabel={describeAriaLabel(mode, resolvedTime, resolvedWords)}
                    direction={isUrdu ? "rtl" : "ltr"}
                    resolveKey={isUrdu ? resolveUrduKey : undefined}
                    onShiftChange={isUrdu ? setShiftHeld : undefined}
                  />
                </>
              ) : (
                <div
                  className="centred-note"
                  role="status"
                  aria-live="polite"
                  style={{ minHeight: 140 }}
                >
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
                  Preparing test…
                </div>
              )}
            </div>

            {/* The one horizontal unit in the application, kept inside the
                test column so it is visible without leaving the first screen. */}
            <AdBanner
              placementId="typing_bottom"
              className="test-bottom-ad"
              showPlaceholder
            />

            {settings.show_keyboard && typing && engine && (
              isUrdu ? (
                <LayoutKeyboard
                  layout={layout}
                  expectedChar={expectedKey}
                  nextKey={phoneticKey}
                  pressedCode={pressedCode}
                  lastResult={lastResult}
                  expectedCode={expectedCode}
                  shiftHeld={shiftHeld}
                  showShiftLayer={settings.keyboard_shift_layer}
                  showFingerZones={settings.keyboard_finger_colors}
                />
              ) : (
                <VirtualKeyboard
                  expectedKey={expectedKey}
                  pressedKey={pressedKey}
                  lastResult={lastResult}
                  showFingerZones
                />
              )
            )}

            <div className="test-shortcuts">
              <Button
                size="sm"
                variant="secondary"
                onClick={restart}
                aria-label="Restart test"
              >
                <RotateCcw size={13} aria-hidden="true" />
                restart
              </Button>
              {state.live.infinite && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => finishNow()}
                  aria-label="Finish test"
                >
                  finish test
                </Button>
              )}
              <span className="test-shortcut">
                <kbd className="keycap">Tab</kbd>
                <kbd className="keycap">↵</kbd>
                restart
              </span>
              <span className="test-shortcut">
                <kbd className="keycap">Esc</kbd>
                {state.live.infinite ? "finish" : "reset"}
              </span>
              <span className="test-shortcut">
                <kbd className="keycap">Ctrl</kbd>
                <kbd className="keycap">⌫</kbd>
                delete word
              </span>
              {!focused && typing && (
                <span
                  className="test-shortcut"
                  style={{ color: "var(--warning)" }}
                >
                  <CloudOff size={12} aria-hidden="true" />
                  paused — click the text to continue
                </span>
              )}
            </div>
          </>
        )}

        {/* ── Save failure ── */}
        {state.phase === "save-failed" && (
          <div className="notice notice-danger" role="alert">
            <div className="min-w-0 flex-1">
              <strong>Could not save this result.</strong> {state.error}
              {state.needsAuth && " You need to be logged in to save results."}{" "}
              Your keystrokes are kept in this tab, so retrying will not lose the
              run.
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {state.needsAuth && (
                <Link to="/login" className="btn btn-sm btn-primary">
                  Log in
                </Link>
              )}
              <Button size="sm" variant="secondary" onClick={restart}>
                New test
              </Button>
            </div>
          </div>
        )}

        {/* ── Results view ── */}
        {showResults && fallback && (
          /*
            A crash while rendering the results used to blank the page with no
            way out. The boundary keeps the failure readable and offers a
            restart, and it clears its own error so a later run can render.
          */
          <ErrorBoundary
            label="The results screen"
            onReset={restart}
            resetLabel="Restart"
          >
            <ResultsScreen
              result={saved}
              local={fallback}
              samples={samples}
              text={state.text}
              engine={engine}
              testType={state.testType}
              onNextTest={restart}
              onRestartTest={restart}
            />
          </ErrorBoundary>
        )}
      </div>
    </div>
  );
}

function describeAriaLabel(
  mode: string,
  time: number,
  words: number,
): string {
  if (mode === "time") return time > 0 ? `${time} second typing test` : "Infinite typing test";
  if (mode === "words") return `${words} word typing test`;
  if (mode === "quote") return "Quote typing test";
  return "Custom typing test";
}
