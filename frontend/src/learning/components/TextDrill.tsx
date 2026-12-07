import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import type { TypingMetrics } from "../types";
import { SHIFT_BASE_MAP } from "../courseData";
import { playClick, unlockAudio } from "../../lib/clickSound";
import { getQwertyKey } from "../urdu/urduKeyboard";
import { urduEquals } from "../../lib/urduText";
import {
  URDU_PHONETIC_MAPPING,
  UrduPhoneticTransliterator,
  phoneticNextToken,
  tokenForEvent,
} from "../../lib/urduPhonetic";
import LearningKeyboard from "./LearningKeyboard";
import LessonChrome from "./LessonChrome";
import LessonHud from "./LessonHud";

interface TextDrillProps {
  exercise: {
    id: string;
    content: string;
    targetKeys: string[];
    minimumAccuracy: number;
    minimumWpm: number;
    instruction: string;
    title?: string;
  };
  isActive: boolean;
  onComplete: (metrics: TypingMetrics) => void;
  onCancel: () => void;
  onNext: () => void;
  lessonTitle: string;
  exerciseIndex: number;
  totalExercises: number;
  language?: "english" | "urdu";
}

export default function TextDrill({
  exercise,
  isActive,
  onComplete,
  onCancel,
  exerciseIndex,
  totalExercises,
  lessonTitle,
  language = "english",
}: TextDrillProps) {
  const text = exercise.content;
  const [pos, setPos] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [incorrect, setIncorrect] = useState(0);
  const [errors, setErrors] = useState(0);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [wrongPositions, setWrongPositions] = useState<Set<number>>(new Set());
  /** Pending phonetic keys, mirrored into state so the key hint can advance. */
  const [phoneticPending, setPhoneticPending] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const startTimeRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const transliteratorRef = useRef<UrduPhoneticTransliterator | null>(null);
  if (transliteratorRef.current === null) {
    transliteratorRef.current = new UrduPhoneticTransliterator();
  }

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isActive || finished) return;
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

      // Space is part of the passage; keep it from scrolling the page.
      if (e.key === " ") e.preventDefault();

      if (!started) {
        setStarted(true);
        startTimeRef.current = performance.now();
      }

      if (e.key === "Backspace") {
        // A pending phonetic combination is removed key by key before the
        // caret moves, so `s` then backspace never eats a committed character.
        if (language === "urdu" && transliteratorRef.current?.backspace()) {
          setPhoneticPending(transliteratorRef.current.pending);
          return;
        }
        if (pos > 0) {
          setPos((p) => p - 1);
          setWrongPositions((prev) => {
            const next = new Set(prev);
            next.delete(pos - 1);
            return next;
          });
        }
        return;
      }

      if (e.key.length !== 1) return;

      playClick();

      // One physical keystroke can produce zero (buffered), one, or several
      // Urdu characters; process them against the text in order.
      let produced: string[];
      if (language === "urdu") {
        const token = tokenForEvent(e);
        if (token === null) return;
        const output = transliteratorRef.current?.push(token, text.slice(pos));
        setPhoneticPending(transliteratorRef.current?.pending ?? "");
        if (!output) return;
        produced = Array.from(output);
      } else {
        produced = [e.key];
      }

      let nextPos = pos;
      let nextCorrect = correct;
      let nextIncorrect = incorrect;
      let nextErrors = errors;
      const nextWrong = new Set(wrongPositions);
      let didFinish = false;

      for (const char of produced) {
        if (nextPos >= text.length) break;
        const expected = text[nextPos];
        const isCorrect =
          language === "urdu"
            ? char === expected || urduEquals(char, expected)
            : char === expected;

        if (isCorrect) {
          nextCorrect += 1;
          nextWrong.delete(nextPos);
        } else {
          nextIncorrect += 1;
          nextErrors += 1;
          nextWrong.add(nextPos);
        }

        nextPos += 1;
        if (nextPos >= text.length) {
          didFinish = true;
          break;
        }
      }

      setPos(nextPos);
      setCorrect(nextCorrect);
      setIncorrect(nextIncorrect);
      setErrors(nextErrors);
      setWrongPositions(nextWrong);

      if (didFinish) {
        setFinished(true);
        const elapsed = performance.now() - startTimeRef.current;
        const minutes = elapsed / 60000;
        const totalTyped = nextCorrect + nextIncorrect;
        const finalWpm = minutes > 0 ? nextCorrect / 5 / minutes : 0;
        const finalAccuracy =
          totalTyped > 0 ? (nextCorrect / totalTyped) * 100 : 0;
        const score = Math.round(finalWpm * (finalAccuracy / 100));

        onComplete({
          wpm: Math.round(finalWpm * 100) / 100,
          accuracy: Math.round(finalAccuracy * 100) / 100,
          correctChars: nextCorrect,
          incorrectChars: nextIncorrect,
          errors: nextErrors,
          completion: 100,
          time: Math.round(elapsed),
          score,
        });
      }
    },
    [
      isActive,
      finished,
      started,
      pos,
      text,
      correct,
      incorrect,
      errors,
      wrongPositions,
      onComplete,
      language,
    ]
  );

  // The readout needs a clock of its own: this drill's only time value used to
  // be computed once, at the end, so WPM was invisible while typing.
  useEffect(() => {
    if (!started || finished) return;
    const interval = setInterval(() => {
      if (startTimeRef.current > 0) {
        setElapsedMs(performance.now() - startTimeRef.current);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [started, finished]);

  useEffect(() => {
    if (isActive) {
      unlockAudio();
      containerRef.current?.focus();
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isActive, handleKeyDown]);

  useEffect(() => {
    setPos(0);
    setCorrect(0);
    setIncorrect(0);
    setErrors(0);
    setStarted(false);
    setFinished(false);
    setWrongPositions(new Set());
    startTimeRef.current = 0;
    setElapsedMs(0);
    transliteratorRef.current?.reset();
    setPhoneticPending("");
  }, [exercise.id]);

  const restart = useCallback(() => {
    setPos(0);
    setCorrect(0);
    setIncorrect(0);
    setErrors(0);
    setStarted(false);
    setFinished(false);
    setWrongPositions(new Set());
    startTimeRef.current = 0;
    setElapsedMs(0);
    transliteratorRef.current?.reset();
    setPhoneticPending("");
    containerRef.current?.focus();
  }, []);

  const expectedChar = finished ? undefined : text[pos];

  const activeKey = useMemo(() => {
    if (expectedChar === undefined) return null;
    if (expectedChar === " ") return " ";
    if (language === "urdu") {
      if (phoneticPending) {
        return (
          phoneticNextToken(text.slice(pos), undefined, phoneticPending) ?? null
        );
      }
      return getQwertyKey(expectedChar) ?? null;
    }
    return SHIFT_BASE_MAP[expectedChar] ?? expectedChar.toLowerCase();
  }, [expectedChar, language, phoneticPending, pos, text]);

  const words = useMemo(
    () => (language === "urdu" ? text.split(" ") : []),
    [text, language]
  );

  const progress =
    text.length > 0 ? Math.min(100, (pos / text.length) * 100) : 0;
  const title = exercise.title
    ? `${exerciseIndex + 1}. ${exercise.title}`
    : lessonTitle;

  const typedChars = correct + incorrect;
  const elapsedMinutes = elapsedMs / 60000;
  const liveWpm =
    elapsedMinutes > 0.01 ? Math.round(correct / 5 / elapsedMinutes) : 0;
  const liveAccuracy =
    typedChars > 0 ? Math.round((correct / typedChars) * 100) : 100;
  const elapsedLabel = `${Math.floor(elapsedMs / 60000)}:${String(
    Math.floor((elapsedMs % 60000) / 1000),
  ).padStart(2, "0")}`;
  const stepLabel =
    totalExercises > 1
      ? `Exercise ${exerciseIndex + 1} of ${totalExercises}`
      : "Practice";

  const renderEnglish = () => {
    return Array.from(text).map((char, index) => {
      let className = "learn-char";
      if (index < pos) {
        className += wrongPositions.has(index) ? " is-bad" : " is-done";
      } else if (index === pos) {
        className += " is-current";
      }
      return (
        <span key={index} className={className}>
          {char}
        </span>
      );
    });
  };

  const renderUrdu = () => {
    let offset = 0;
    return words.map((word, wordIndex) => {
      const start = offset;
      offset += word.length + 1;
      let className = "learn-word";
      if (pos >= start + word.length) className += " is-done";
      else if (pos >= start) className += " is-current";
      return (
        <span key={wordIndex}>
          <span className={className}>{word}</span>
          {wordIndex < words.length - 1 ? " " : null}
        </span>
      );
    });
  };

  return (
    <LessonChrome
      title={title}
      language={language}
      progress={progress}
      stepLabel={stepLabel}
      onBack={onCancel}
      onRestart={restart}
    >
      <div
        ref={containerRef}
        tabIndex={0}
        className="learn-drill outline-none"
        style={{ cursor: "text" }}
        onClick={() => containerRef.current?.focus()}
      >
        <LessonHud
          label={stepLabel}
          hint={
            language === "urdu"
              ? "متن کو ٹائپ کریں — رُکے بغیر آگے بڑھیں۔"
              : "Type the passage below without looking down at your hands."
          }
          stats={[
            { label: "Time", value: elapsedLabel },
            { label: "WPM", value: String(liveWpm), tone: "accent" },
            { label: "Accuracy", value: `${liveAccuracy}%` },
            {
              label: "Errors",
              value: String(errors),
              tone: errors ? "danger" : undefined,
            },
          ]}
        />

        <div className="learn-board learn-board--text">
          <div
            className={`learn-text${language === "urdu" ? " is-urdu" : ""}`}
            dir={language === "urdu" ? "rtl" : "ltr"}
          >
            {language === "urdu" ? renderUrdu() : renderEnglish()}
          </div>
          <p className="learn-board__hint" dir="ltr">
            Next key
            <kbd>
              {activeKey === " "
                ? "␣"
                : language === "urdu"
                  ? URDU_PHONETIC_MAPPING[activeKey ?? ""] ?? activeKey ?? ""
                  : (activeKey ?? "").toUpperCase()}
            </kbd>
          </p>
        </div>

        <LearningKeyboard activeKey={activeKey} language={language} />
      </div>
    </LessonChrome>
  );
}