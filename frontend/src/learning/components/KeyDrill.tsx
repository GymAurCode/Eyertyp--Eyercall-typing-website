import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { Check, Play } from "lucide-react";
import type { TypingMetrics } from "../types";
import {
  generateSequenceRow,
  KEYS_PER_ROW,
} from "../lib/sequenceGenerator";
import { generateUrduSequenceRow } from "../urdu/urduSequenceGenerator";
import { URDU_PHONETIC_MAPPING, tokenForEvent } from "../../lib/urduPhonetic";
import { playClick, unlockAudio } from "../../lib/clickSound";
import LearningKeyboard from "./LearningKeyboard";
import LessonChrome from "./LessonChrome";
import LessonHud from "./LessonHud";

interface KeyDrillProps {
  exercise: {
    id: string;
    content: string;
    targetKeys: string[];
    allowedKeys: string[];
    minimumAccuracy: number;
    minimumWpm: number;
    duration: number;
    title: string;
    instruction: string;
  };
  isActive: boolean;
  onComplete: (metrics: TypingMetrics) => void;
  onWrongKey: (key: string) => void;
  onCancel: () => void;
  onNext: () => void;
  lessonTitle?: string;
  exerciseIndex?: number;
  totalExercises?: number;
  language?: "english" | "urdu";
}

const PRACTICE_DURATIONS = [2, 3, 4, 5, 6, 7, 8, 9, 10];

const ROW_LENGTH = KEYS_PER_ROW;

export default function KeyDrill({
  exercise,
  isActive,
  onComplete,
  onWrongKey,
  onCancel,
  onNext,
  lessonTitle,
  exerciseIndex,
  totalExercises,
  language = "english",
}: KeyDrillProps) {
  const allowedKeys = useMemo(() => {
    if (exercise.allowedKeys && exercise.allowedKeys.length > 0) {
      return exercise.allowedKeys;
    }
    const contentKeys = exercise.content
      .split(" ")
      .filter((k: string) => k.length > 0);
    return [...new Set(contentKeys)];
  }, [exercise]);

  const makeRow = useCallback(
    () =>
      language === "urdu"
        ? generateUrduSequenceRow(allowedKeys, exercise.content)
        : generateSequenceRow(allowedKeys),
    [allowedKeys, language]
  );

  const [selectedDuration, setSelectedDuration] = useState<number | null>(null);
  const [practiceStarted, setPracticeStarted] = useState(false);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [row, setRow] = useState<string[]>(() => makeRow());
  const [currentActiveKey, setCurrentActiveKey] = useState<string | null>(
    row[0] ?? null
  );

  const tickRef = useRef(0);
  const [, forceRender] = useState(0);
  const triggerRender = useCallback(() => {
    tickRef.current += 1;
    forceRender(tickRef.current);
  }, []);

  const currentColRef = useRef(0);
  const correctCountRef = useRef(0);
  const incorrectCountRef = useRef(0);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const completedRef = useRef(false);
  const boxStatesRef = useRef<string[]>(Array(ROW_LENGTH).fill("pending"));
  const errorFlashRef = useRef<{
    col: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const startTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  /** ASCII keys typed for the current Urdu tile, e.g. "s" on the way to "sh". */
  const urduBufferRef = useRef("");

  const clearErrorFlash = useCallback(() => {
    if (errorFlashRef.current) {
      clearTimeout(errorFlashRef.current.timer);
      errorFlashRef.current = null;
    }
  }, []);

  const startPractice = useCallback(
    (duration: number) => {
      unlockAudio();
      setSelectedDuration(duration);
      setTotalElapsed(0);
      setPracticeStarted(true);
      setFinished(false);
      correctCountRef.current = 0;
      incorrectCountRef.current = 0;
      finishedRef.current = false;
      startedRef.current = false;
      completedRef.current = false;
      currentColRef.current = 0;
      urduBufferRef.current = "";
      clearErrorFlash();

      const fresh = makeRow();
      setRow(fresh);
      boxStatesRef.current = Array(fresh.length).fill("pending");
      boxStatesRef.current[0] = "active";
      setCurrentActiveKey(fresh[0]?.[0] ?? null);
      startTimeRef.current = performance.now();
      triggerRender();
      setTimeout(() => containerRef.current?.focus(), 50);
    },
    [clearErrorFlash, makeRow, triggerRender]
  );

  const handleRestart = useCallback(() => {
    if (selectedDuration) startPractice(selectedDuration);
  }, [selectedDuration, startPractice]);

  useEffect(() => {
    if (!practiceStarted || finished || !isActive) return;

    timerRef.current = setInterval(() => {
      const elapsed = performance.now() - startTimeRef.current;
      setTotalElapsed(elapsed);
      if (elapsed >= selectedDuration! * 60000) {
        if (timerRef.current) clearInterval(timerRef.current);
        finishedRef.current = true;
        setFinished(true);
      }
    }, 200);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [practiceStarted, finished, isActive, selectedDuration]);

  useEffect(() => {
    if (finished && !completedRef.current) {
      completedRef.current = true;
      const elapsed = performance.now() - startTimeRef.current;
      const minutes = elapsed / 60000;
      const cc = correctCountRef.current;
      const ic = incorrectCountRef.current;
      const tt = cc + ic;
      const finalWpm =
        minutes > 0 ? Math.round((cc / 5 / minutes) * 100) / 100 : 0;
      const finalAccuracy =
        tt > 0 ? Math.round((cc / tt) * 10000) / 100 : 100;
      const score = Math.round(finalWpm * (finalAccuracy / 100));

      onComplete({
        wpm: finalWpm,
        accuracy: finalAccuracy,
        correctChars: cc,
        incorrectChars: ic,
        errors: ic,
        completion: 100,
        time: Math.round(elapsed),
        score,
      });
    }
  }, [finished, onComplete]);

  const advanceToNextRow = useCallback(() => {
    const fresh = makeRow();
    setRow(fresh);
    boxStatesRef.current = Array(fresh.length).fill("pending");
    boxStatesRef.current[0] = "active";
    currentColRef.current = 0;
    urduBufferRef.current = "";
    setCurrentActiveKey(fresh[0]?.[0] ?? null);
    triggerRender();
  }, [makeRow, triggerRender]);

  useEffect(() => {
    if (!isActive || finishedRef.current || !practiceStarted) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (finishedRef.current) return;
      if (
        e.key === "Shift" ||
        e.key === "Control" ||
        e.key === "Alt" ||
        e.key === "Meta" ||
        e.key === "Tab" ||
        e.key === "Escape"
      ) {
        return;
      }

      // Space is a drill key here, not a page command: without this the
      // document scrolls every time the learner reaches a space tile.
      if (e.key === " ") e.preventDefault();

      const col = currentColRef.current;
      const expected = row[col] ?? "";

      // Backspace only edits the pending ASCII sequence; a completed tile is
      // not undone, matching the test's behaviour.
      if (e.key === "Backspace") {
        if (language === "urdu" && urduBufferRef.current.length > 0) {
          e.preventDefault();
          urduBufferRef.current = urduBufferRef.current.slice(0, -1);
          setCurrentActiveKey(
            expected[urduBufferRef.current.length] ?? expected[0] ?? null,
          );
          triggerRender();
        }
        return;
      }

      if (!startedRef.current) startedRef.current = true;
      playClick();

      if (language === "urdu") {
        const token = tokenForEvent(e);
        if (token === null) return;
        e.preventDefault();

        const buffer = urduBufferRef.current + token;
        if (!expected.startsWith(buffer)) {
          // A wrong key abandons the partial sequence and flashes the tile.
          urduBufferRef.current = "";
          setCurrentActiveKey(expected[0] ?? null);
          incorrectCountRef.current += 1;
          boxStatesRef.current[col] = "incorrect";
          triggerRender();
          onWrongKey(expected || "");

          clearErrorFlash();
          const timer = setTimeout(() => {
            if (currentColRef.current === col && !finishedRef.current) {
              if (boxStatesRef.current[col] === "incorrect") {
                boxStatesRef.current[col] = "active";
                triggerRender();
              }
            }
            errorFlashRef.current = null;
          }, 320);
          errorFlashRef.current = { col, timer };
          return;
        }

        if (buffer.length < expected.length) {
          urduBufferRef.current = buffer;
          setCurrentActiveKey(expected[buffer.length] ?? null);
          triggerRender();
          return;
        }

        // The whole sequence is typed; complete the tile.
        urduBufferRef.current = "";
        correctCountRef.current += 1;
        clearErrorFlash();
        boxStatesRef.current[col] = "correct";

        const next = col + 1;
        if (next >= row.length) {
          advanceToNextRow();
        } else {
          currentColRef.current = next;
          boxStatesRef.current[next] = "active";
          setCurrentActiveKey(row[next]?.[0] ?? null);
          triggerRender();
        }
        return;
      }

      const typedKey = e.key.length === 1 ? e.key.toLowerCase() : e.key;

      if (typedKey === expected) {
        correctCountRef.current += 1;
        clearErrorFlash();
        boxStatesRef.current[col] = "correct";

        const next = col + 1;
        if (next >= row.length) {
          advanceToNextRow();
        } else {
          currentColRef.current = next;
          boxStatesRef.current[next] = "active";
          setCurrentActiveKey(row[next]);
          triggerRender();
        }
      } else {
        incorrectCountRef.current += 1;
        boxStatesRef.current[col] = "incorrect";
        triggerRender();
        onWrongKey(expected || "");

        clearErrorFlash();
        const timer = setTimeout(() => {
          if (currentColRef.current === col && !finishedRef.current) {
            if (boxStatesRef.current[col] === "incorrect") {
              boxStatesRef.current[col] = "active";
              triggerRender();
            }
          }
          errorFlashRef.current = null;
        }, 320);
        errorFlashRef.current = { col, timer };
      }
    };

    containerRef.current?.focus();
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      clearErrorFlash();
    };
  }, [
    isActive,
    practiceStarted,
    row,
    advanceToNextRow,
    onWrongKey,
    triggerRender,
    clearErrorFlash,
    language,
  ]);

  useEffect(() => {
    setPracticeStarted(false);
    setSelectedDuration(null);
    setFinished(false);
    setTotalElapsed(0);
    correctCountRef.current = 0;
    incorrectCountRef.current = 0;
    finishedRef.current = false;
    startedRef.current = false;
    completedRef.current = false;
    currentColRef.current = 0;
    urduBufferRef.current = "";
    boxStatesRef.current = Array(ROW_LENGTH).fill("pending");
    clearErrorFlash();

    const fresh = makeRow();
    setRow(fresh);
    setCurrentActiveKey(fresh[0]?.[0] ?? null);
  }, [exercise.id, makeRow, clearErrorFlash]);

  const progressPercent =
    selectedDuration && totalElapsed > 0
      ? Math.min(100, (totalElapsed / (selectedDuration * 60000)) * 100)
      : 0;

  const title =
    exerciseIndex !== undefined
      ? `${exerciseIndex + 1}. ${exercise.title}`
      : exercise.title;

  const { liveWpm, liveAccuracy, remainingLabel } = (() => {
    const minutes = totalElapsed / 60000;
    const typed = correctCountRef.current + incorrectCountRef.current;
    const wpm =
      practiceStarted && minutes > 0.01
        ? Math.round(correctCountRef.current / 5 / minutes)
        : 0;
    const accuracy =
      typed > 0 ? Math.round((correctCountRef.current / typed) * 100) : 100;
    const remainingMs = Math.max(
      0,
      (selectedDuration ?? 0) * 60000 - totalElapsed,
    );
    const minutesLeft = Math.floor(remainingMs / 60000);
    const secondsLeft = Math.floor((remainingMs % 60000) / 1000);
    return {
      liveWpm: wpm,
      liveAccuracy: accuracy,
      remainingLabel: `${minutesLeft}:${String(secondsLeft).padStart(2, "0")}`,
    };
  })();

  const stepLabel =
    exerciseIndex !== undefined && totalExercises !== undefined
      ? `Exercise ${exerciseIndex + 1} of ${totalExercises}`
      : "Practice";

  const getDisplayChar = (key: string) => {
    if (key === " ") return "␣";
    if (language === "urdu") return URDU_PHONETIC_MAPPING[key] ?? key;
    return key.toUpperCase();
  };

  return (
    <LessonChrome
      title={title}
      language={language}
      progress={practiceStarted ? progressPercent : 0}
      stepLabel={stepLabel}
      onBack={onCancel}
      onRestart={handleRestart}
      onSkip={onNext}
    >
      {!practiceStarted ? (
        <div
          className="learn-start"
          dir={language === "urdu" ? "rtl" : "ltr"}
        >
          <div className="learn-start-card">
            <div className="learn-start-icon">
              <Play size={20} fill="currentColor" />
            </div>
            {lessonTitle ? (
              <p className="learn-start-eyebrow">
                {stepLabel} · {lessonTitle}
              </p>
            ) : null}
            <h2 className="learn-start-title">
              {language === "urdu"
                ? "مشق کا وقت منتخب کریں"
                : "Select practice duration"}
            </h2>
            <p className="learn-start-sub">
              {language === "urdu"
                ? "اس سبق کی مشق کے لیے وقت چنیں۔"
                : exercise.instruction ||
                  "Choose how long you want to practise this lesson."}
            </p>
            <div className="learn-start-grid">
              {PRACTICE_DURATIONS.map((duration) => (
                <button
                  key={duration}
                  type="button"
                  onClick={() => startPractice(duration)}
                  className="learn-start-btn"
                >
                  {duration} {language === "urdu" ? "منٹ" : "min"}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={containerRef}
          tabIndex={0}
          className="learn-drill outline-none"
          onClick={() => containerRef.current?.focus()}
        >
          <LessonHud
            label={stepLabel}
            hint={
              language === "urdu"
                ? "نیچے دیے گئے کی بورڈ پر نمایاں حرف لکھیں۔"
                : "Keep your fingers on the home row and type the highlighted key."
            }
            stats={[
              { label: "Time left", value: remainingLabel },
              { label: "WPM", value: String(liveWpm), tone: "accent" },
              { label: "Accuracy", value: `${liveAccuracy}%` },
              {
                label: "Errors",
                value: String(incorrectCountRef.current),
                tone: incorrectCountRef.current > 0 ? "danger" : undefined,
              },
            ]}
          />

          <div
            className="learn-board"
            dir={language === "urdu" ? "rtl" : "ltr"}
          >
            <div className="learn-tiles">
              {row.map((key, index) => {
                const state = boxStatesRef.current[index] ?? "pending";
                const isSpace = key === " ";
                return (
                  <div
                    key={index}
                    className={[
                      "learn-tile-slot",
                      state === "correct" ? "is-correct" : "",
                      state === "active" ? "is-active" : "",
                      state === "incorrect" ? "is-wrong" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <span className="learn-tile-check">
                      <Check size={26} strokeWidth={4.5} />
                    </span>
                    <div
                      className={[
                        "learn-tile",
                        isSpace ? "is-space" : "",
                        language === "urdu" ? "is-urdu" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {getDisplayChar(key)}
                    </div>
                    {state === "active" && (
                      <span className="learn-tile-underline" />
                    )}
                  </div>
                );
              })}
            </div>
            <p className="learn-board__hint" dir="ltr">
              Next key
              <kbd>{getDisplayChar(currentActiveKey ?? " ")}</kbd>
            </p>
          </div>

          <LearningKeyboard
            activeKey={currentActiveKey}
            language={language}
          />
        </div>
      )}
    </LessonChrome>
  );
}