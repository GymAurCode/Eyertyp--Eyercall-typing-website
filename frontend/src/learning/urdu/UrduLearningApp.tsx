import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { URDU_COURSE } from "./urduCourseData";
import { useUrduLearningStore } from "./urduStore";
import type { TypingMetrics } from "../types";
import LearningDashboard from "../components/LearningDashboard";
import KeyDrill from "../components/KeyDrill";
import TextDrill from "../components/TextDrill";
import ProgressPanel from "../components/ProgressPanel";
import InstructionScreen from "../components/InstructionScreen";
import ResultScreen from "../components/ResultScreen";
import CertificationScreen from "../components/CertificationScreen";

type ViewState = "dashboard" | "lesson" | "exercise" | "result" | "certification";

export default function UrduLearningApp() {
  const navigate = useNavigate();
  const {
    courseProgress,
    currentExerciseIndex,
    isPlaying,
    initializeProgress,
    startExercise,
    completeExercise,
    retryExercise,
    isLessonUnlocked,
    getResumePoint,
    completeCertificationTest,
  } = useUrduLearningStore();

  const [viewState, setViewState] = useState<ViewState>("dashboard");
  const [currentLessonId, setCurrentLessonId] = useState<string | null>(null);
  const [currentMetrics, setCurrentMetrics] = useState<TypingMetrics | null>(null);
  const [showCertification, setShowCertification] = useState(false);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [timerInterval, setTimerInterval] = useState<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    initializeProgress();
  }, [initializeProgress]);

  // Timer
  useEffect(() => {
    if (isPlaying && viewState === "exercise") {
      const interval = setInterval(() => {
        setTimeElapsed((t) => t + 100);
      }, 100);
      setTimerInterval(interval);
      return () => clearInterval(interval);
    } else if (timerInterval) {
      clearInterval(timerInterval);
      setTimerInterval(null);
    }
  }, [isPlaying, viewState]);

  // Reset timer on exercise change
  useEffect(() => {
    setTimeElapsed(0);
  }, [currentExerciseIndex, currentLessonId]);

  const currentLesson = useMemo(() => {
    if (!currentLessonId) return null;
    for (const phase of URDU_COURSE.phases) {
      const lesson = phase.lessons.find((l) => l.id === currentLessonId);
      if (lesson) return { lesson, phase };
    }
    return null;
  }, [currentLessonId]);

  const currentExercise = currentLesson
    ? currentLesson.lesson.exercises[currentExerciseIndex]
    : null;

  const handleStartLesson = useCallback(
    (lessonId: string) => {
      if (!isLessonUnlocked(lessonId)) return;
      setCurrentLessonId(lessonId);
      setViewState("lesson");
      startExercise(0);
      setViewState("exercise");
    },
    [isLessonUnlocked, startExercise]
  );

  const handleContinue = useCallback(() => {
    const resume = getResumePoint();
    if (resume) {
      setCurrentLessonId(resume.lessonId);
      setViewState("lesson");
      startExercise(resume.exerciseIndex);
      setViewState("exercise");
    }
  }, [getResumePoint, startExercise]);

  const handleExerciseComplete = useCallback(
    (metrics: TypingMetrics) => {
      if (currentExercise) {
        completeExercise(currentExercise.id, metrics);
        setCurrentMetrics(metrics);
        setViewState("result");
      }
    },
    [currentExercise, completeExercise]
  );

  const handleNext = useCallback(() => {
    if (!currentLesson) return;
    const { lesson } = currentLesson;
    const nextIndex = currentExerciseIndex + 1;

    if (nextIndex < lesson.exercises.length) {
      startExercise(nextIndex);
      setTimeElapsed(0);
    } else {
      // Lesson complete, go back to dashboard
      setViewState("dashboard");
      setCurrentLessonId(null);
    }
  }, [currentLesson, currentExerciseIndex, startExercise]);

  const handleRetry = useCallback(() => {
    retryExercise();
    setTimeElapsed(0);
    startExercise(currentExerciseIndex);
  }, [retryExercise, currentExerciseIndex, startExercise]);

  const handleCancel = useCallback(() => {
    setViewState("dashboard");
    setCurrentLessonId(null);
    setTimeElapsed(0);
  }, []);

  const handleWrongKey = useCallback((_key: string) => {
    // KeyDrill handles wrong key display internally
  }, []);

  // Check if certification test should be shown
  const shouldShowCertification = useCallback(() => {
    return (
      courseProgress.phaseProgress["urdu-phase-2"]?.completed &&
      !showCertification
    );
  }, [courseProgress, showCertification]);

  // Render
  if (showCertification || courseProgress.certificationAwarded) {
    return (
      <CertificationScreen
        metrics={
          courseProgress.certificationAwarded
            ? {
                wpm: courseProgress.certificationWpm,
                accuracy: courseProgress.certificationAccuracy,
                score: courseProgress.certificationScore,
                correctChars: 0,
                incorrectChars: 0,
                errors: 0,
                completion: 100,
                time: 0,
              }
            : currentMetrics
        }
        userName="Student"
        onRetake={() => {
          setShowCertification(false);
          setCurrentLessonId("urdu-final-test");
          startExercise(0);
          setViewState("exercise");
        }}
        onViewTests={() => navigate("/learn")}
        onContinue={() => navigate("/learn")}
      />
    );
  }

  if (viewState === "dashboard") {
    // Check if should show certification
    if (shouldShowCertification()) {
      setShowCertification(true);
    }

    return (
      <LearningDashboard
        onStartLesson={handleStartLesson}
        onContinue={handleContinue}
        language="urdu"
      />
    );
  }

  if (viewState === "result" && currentMetrics && currentExercise) {
    const passed =
      currentMetrics.accuracy >= (currentExercise.minimumAccuracy || 0) &&
      currentMetrics.wpm >= (currentExercise.minimumWpm || 0);

    const isLastExercise = currentLesson
      ? currentExerciseIndex >= currentLesson.lesson.exercises.length - 1
      : true;

    // Check if this is the last exercise of the last lesson of the last phase
    const isCourseComplete = isLastExercise && currentLesson &&
      currentLesson.phase.id === URDU_COURSE.phases[URDU_COURSE.phases.length - 1].id &&
      currentLesson.lesson.id === currentLesson.phase.lessons[currentLesson.phase.lessons.length - 1].id;

    return (
      <div className="tutor-card">
        <div className="tutor-main">
          <ResultScreen
            metrics={currentMetrics}
            passed={passed}
            requirements={{
              accuracy: currentExercise.minimumAccuracy,
              wpm: currentExercise.minimumWpm,
            }}
            onNext={() => {
              if (isCourseComplete) {
                completeCertificationTest(currentMetrics);
                setShowCertification(true);
                setViewState("dashboard");
              } else {
                handleNext();
              }
            }}
            onRetry={handleRetry}
            isLastExercise={isLastExercise}
          />
        </div>
        <ProgressPanel
          progress={currentLesson ? (currentExerciseIndex / currentLesson.lesson.exercises.length) * 100 : 0}
          totalSteps={currentLesson?.lesson.exercises.length || 1}
          currentStep={currentExerciseIndex + 1}
          wpm={currentMetrics.wpm}
          accuracy={currentMetrics.accuracy}
          errors={currentMetrics.errors}
          timeElapsed={timeElapsed}
          isActive={false}
          isCompleted={true}
          onNext={() => {
            if (isCourseComplete) {
              completeCertificationTest(currentMetrics);
              setShowCertification(true);
              setViewState("dashboard");
            } else {
              handleNext();
            }
          }}
          onCancel={handleCancel}
          onRetry={handleRetry}
          title={currentExercise.title}
          subtitle={currentLesson?.lesson.title || ""}
        />
      </div>
    );
  }

  if (viewState === "exercise" && currentExercise && currentLesson) {
    const exerciseType = currentExercise.type;
    const isKeyDrill = exerciseType === "key-drill" || exerciseType === "key-sequence";
    const isTextDrill = ["word-drill", "sentence-drill", "paragraph-drill", "text-drill", "fun-phrase", "common-words", "final-test"].includes(exerciseType);
    const isInstruction = ["instruction", "tip", "completion"].includes(exerciseType);

    if (isKeyDrill) {
      return (
        <KeyDrill
          exercise={currentExercise}
          isActive={isPlaying}
          onComplete={handleExerciseComplete}
          onWrongKey={handleWrongKey}
          onCancel={handleCancel}
          onNext={handleNext}
          lessonTitle={currentLesson.lesson.title}
          exerciseIndex={currentExerciseIndex}
          totalExercises={currentLesson.lesson.exercises.length}
          language="urdu"
        />
      );
    }

    if (isTextDrill) {
      return (
        <TextDrill
          exercise={currentExercise}
          isActive={isPlaying}
          onComplete={handleExerciseComplete}
          onCancel={handleCancel}
          onNext={handleNext}
          lessonTitle={currentLesson.lesson.title}
          exerciseIndex={currentExerciseIndex}
          totalExercises={currentLesson.lesson.exercises.length}
          language="urdu"
        />
      );
    }

    if (isInstruction) {
      return (
        <div className="tutor-card">
          <div className="tutor-main">
            <InstructionScreen
              title={
                (() => {
                  try {
                    const parsed = JSON.parse(currentExercise.content);
                    return parsed.title || currentExercise.title;
                  } catch {
                    return currentExercise.title;
                  }
                })()
              }
              paragraphs={
                (() => {
                  try {
                    const parsed = JSON.parse(currentExercise.content);
                    return parsed.paragraphs || [currentExercise.content];
                  } catch {
                    return [currentExercise.content];
                  }
                })()
              }
              tip={
                (() => {
                  try {
                    const parsed = JSON.parse(currentExercise.content);
                    return parsed.tip;
                  } catch {
                    return undefined;
                  }
                })()
              }
              fingerKeys={currentExercise.targetKeys}
              onNext={handleNext}
            />
          </div>
          <ProgressPanel
            progress={(currentExerciseIndex / currentLesson.lesson.exercises.length) * 100}
            totalSteps={currentLesson.lesson.exercises.length}
            currentStep={currentExerciseIndex + 1}
            wpm={0}
            accuracy={100}
            errors={0}
            timeElapsed={0}
            isActive={false}
            isCompleted={false}
            onNext={handleNext}
            onCancel={handleCancel}
            onRetry={handleRetry}
            title={currentExercise.title}
            subtitle={currentLesson.lesson.title}
          />
        </div>
      );
    }

    return null;
  }

  return null;
}
