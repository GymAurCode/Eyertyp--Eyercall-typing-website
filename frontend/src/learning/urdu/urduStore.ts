import { create } from "zustand";
import { persist } from "zustand/middleware";
import { URDU_COURSE, URDU_FINAL_TEST } from "./urduCourseData";
import type {
  CourseProgress,
  PhaseProgress,
  LessonProgress,
  ExerciseProgress,
  TypingMetrics,
} from "../types";

interface UrduLearningState {
  courseProgress: CourseProgress;
  currentExerciseIndex: number;
  isPlaying: boolean;
  isPaused: boolean;

  // Actions
  initializeProgress: () => void;
  startExercise: (exerciseIndex: number) => void;
  completeExercise: (exerciseId: string, metrics: TypingMetrics) => void;
  nextExercise: () => void;
  prevExercise: () => void;
  retryExercise: () => void;
  pauseExercise: () => void;
  resumeExercise: () => void;
  resetProgress: () => void;
  completePhase: (phaseId: string) => void;
  completeLesson: (lessonId: string) => void;
  getPhaseProgress: (phaseId: string) => PhaseProgress;
  getLessonProgress: (lessonId: string) => LessonProgress;
  getExerciseProgress: (exerciseId: string) => ExerciseProgress | null;
  isLessonUnlocked: (lessonId: string) => boolean;
  isPhaseUnlocked: (phaseId: string) => boolean;
  getCurrentLesson: () => { lesson: any; phase: any } | null;
  getResumePoint: () => { lessonId: string; exerciseIndex: number } | null;
  completeCertificationTest: (metrics: TypingMetrics) => void;
  setCertificationResult: (wpm: number, accuracy: number, score: number) => void;
}

function createDefaultProgress(): CourseProgress {
  return {
    courseId: URDU_COURSE.id,
    phaseProgress: {},
    currentPhaseId: "urdu-phase-1",
    currentLessonId: null,
    currentExerciseIndex: 0,
    startedAt: null,
    completedAt: null,
    certificationAwarded: false,
    certificationWpm: 0,
    certificationAccuracy: 0,
    certificationScore: 0,
  };
}

function initPhaseProgress(phaseId: string): PhaseProgress {
  return {
    phaseId,
    completed: false,
    lessonProgress: {},
  };
}

function initLessonProgress(lessonId: string): LessonProgress {
  return {
    lessonId,
    completed: false,
    currentExerciseIndex: 0,
    exerciseProgress: {},
    startedAt: null,
    completedAt: null,
  };
}

function initExerciseProgress(exerciseId: string): ExerciseProgress {
  return {
    exerciseId,
    completed: false,
    bestWpm: 0,
    bestAccuracy: 0,
    bestScore: 0,
    attempts: 0,
    lastAttemptAt: null,
    errors: 0,
    timeSpent: 0,
  };
}

export const useUrduLearningStore = create<UrduLearningState>()(
  persist(
    (set, get) => ({
      courseProgress: createDefaultProgress(),
      currentExerciseIndex: 0,
      isPlaying: false,
      isPaused: false,

      initializeProgress: () => {
        const state = get();
        if (!state.courseProgress.startedAt) {
          set({
            courseProgress: {
              ...createDefaultProgress(),
              startedAt: new Date().toISOString(),
            },
          });
        }
      },

      startExercise: (exerciseIndex: number) => {
        set({ currentExerciseIndex: exerciseIndex, isPlaying: true, isPaused: false });
      },

      completeExercise: (exerciseId: string, metrics: TypingMetrics) => {
        const state = get();
        const progress = { ...state.courseProgress };

        // Find which lesson and phase this exercise belongs to
        let lessonId: string | null = null;
        let phaseId: string | null = null;

        for (const phase of URDU_COURSE.phases) {
          for (const lesson of phase.lessons) {
            const ex = lesson.exercises.find((e) => e.id === exerciseId);
            if (ex) {
              lessonId = lesson.id;
              phaseId = phase.id;
              break;
            }
          }
          if (lessonId) break;
        }

        // Check if it's the final test
        if (exerciseId === URDU_FINAL_TEST.id) {
          lessonId = "urdu-final-test";
          phaseId = "urdu-final-test";
        }

        if (!lessonId || !phaseId) return;

        // Initialize phase progress if needed
        if (!progress.phaseProgress[phaseId]) {
          progress.phaseProgress[phaseId] = initPhaseProgress(phaseId);
        }
        const phaseProg = progress.phaseProgress[phaseId];

        // Initialize lesson progress if needed
        if (!phaseProg.lessonProgress[lessonId]) {
          phaseProg.lessonProgress[lessonId] = initLessonProgress(lessonId);
        }
        const lessonProg = phaseProg.lessonProgress[lessonId];

        // Initialize exercise progress if needed
        if (!lessonProg.exerciseProgress[exerciseId]) {
          lessonProg.exerciseProgress[exerciseId] = initExerciseProgress(exerciseId);
        }
        const exProg = lessonProg.exerciseProgress[exerciseId];

        // Update exercise progress
        exProg.completed = true;
        exProg.attempts += 1;
        exProg.lastAttemptAt = new Date().toISOString();
        exProg.errors = metrics.errors;
        exProg.timeSpent += metrics.time;

        if (metrics.wpm > exProg.bestWpm) exProg.bestWpm = metrics.wpm;
        if (metrics.accuracy > exProg.bestAccuracy) exProg.bestAccuracy = metrics.accuracy;
        if (metrics.score > exProg.bestScore) exProg.bestScore = metrics.score;

        // Check if all exercises in lesson are completed
        const lesson = URDU_COURSE.phases
          .flatMap((p) => p.lessons)
          .find((l) => l.id === lessonId);
        if (lesson) {
          const allCompleted = lesson.exercises.every(
            (e) => lessonProg.exerciseProgress[e.id]?.completed
          );
          if (allCompleted && !lessonProg.completed) {
            lessonProg.completed = true;
            lessonProg.completedAt = new Date().toISOString();
          }
        }

        // Check if all lessons in phase are completed
        const phase = URDU_COURSE.phases.find((p) => p.id === phaseId);
        if (phase) {
          const allLessonsCompleted = phase.lessons.every(
            (l) => phaseProg.lessonProgress[l.id]?.completed
          );
          if (allLessonsCompleted && !phaseProg.completed) {
            phaseProg.completed = true;
          }
        }

        set({
          courseProgress: progress,
          isPlaying: false,
        });
      },

      nextExercise: () => {
        const state = get();
        const { currentExerciseIndex } = state;
        const lesson = get().getCurrentLesson();
        if (!lesson) return;

        const nextIndex = currentExerciseIndex + 1;
        if (nextIndex < lesson.lesson.exercises.length) {
          set({ currentExerciseIndex: nextIndex });
        }
      },

      prevExercise: () => {
        const state = get();
        const { currentExerciseIndex } = state;
        if (currentExerciseIndex > 0) {
          set({ currentExerciseIndex: currentExerciseIndex - 1 });
        }
      },

      retryExercise: () => {
        set({ isPlaying: false, isPaused: false });
      },

      pauseExercise: () => {
        set({ isPaused: true });
      },

      resumeExercise: () => {
        set({ isPaused: false });
      },

      resetProgress: () => {
        set({
          courseProgress: createDefaultProgress(),
          currentExerciseIndex: 0,
          isPlaying: false,
          isPaused: false,
        });
      },

      completePhase: (phaseId: string) => {
        const state = get();
        const progress = { ...state.courseProgress };
        if (progress.phaseProgress[phaseId]) {
          progress.phaseProgress[phaseId].completed = true;
        }
        set({ courseProgress: progress });
      },

      completeLesson: (lessonId: string) => {
        const state = get();
        const progress = { ...state.courseProgress };
        for (const phaseId of Object.keys(progress.phaseProgress)) {
          const lp = progress.phaseProgress[phaseId].lessonProgress[lessonId];
          if (lp) {
            lp.completed = true;
            lp.completedAt = new Date().toISOString();
            break;
          }
        }
        set({ courseProgress: progress });
      },

      getPhaseProgress: (phaseId: string) => {
        const state = get();
        return state.courseProgress.phaseProgress[phaseId] || initPhaseProgress(phaseId);
      },

      getLessonProgress: (lessonId: string) => {
        const state = get();
        for (const phaseProg of Object.values(state.courseProgress.phaseProgress)) {
          if (phaseProg.lessonProgress[lessonId]) {
            return phaseProg.lessonProgress[lessonId];
          }
        }
        return initLessonProgress(lessonId);
      },

      getExerciseProgress: (exerciseId: string) => {
        const state = get();
        for (const phaseProg of Object.values(state.courseProgress.phaseProgress)) {
          for (const lessonProg of Object.values(phaseProg.lessonProgress)) {
            if (lessonProg.exerciseProgress[exerciseId]) {
              return lessonProg.exerciseProgress[exerciseId];
            }
          }
        }
        return null;
      },

      isLessonUnlocked: (lessonId: string) => {
        const state = get();
        const progress = state.courseProgress;

        // Find the lesson in the course
        let targetLesson: any = null;
        let targetPhase: any = null;
        let lessonIndex = -1;

        for (const phase of URDU_COURSE.phases) {
          for (let i = 0; i < phase.lessons.length; i++) {
            if (phase.lessons[i].id === lessonId) {
              targetLesson = phase.lessons[i];
              targetPhase = phase;
              lessonIndex = i;
              break;
            }
          }
          if (targetLesson) break;
        }

        if (!targetLesson || !targetPhase || lessonIndex === -1) return false;

        // First lesson is always unlocked
        if (lessonIndex === 0) {
          // Check if previous phase is completed
          const phaseIndex = URDU_COURSE.phases.indexOf(targetPhase);
          if (phaseIndex === 0) return true;
          const prevPhase = URDU_COURSE.phases[phaseIndex - 1];
          const prevPhaseProg = progress.phaseProgress[prevPhase.id];
          return prevPhaseProg?.completed ?? false;
        }

        // Check if previous lesson is completed
        const prevLesson = targetPhase.lessons[lessonIndex - 1];
        const phaseProg = progress.phaseProgress[targetPhase.id];
        return phaseProg?.lessonProgress[prevLesson.id]?.completed ?? false;
      },

      isPhaseUnlocked: (phaseId: string) => {
        const state = get();
        const phaseIndex = URDU_COURSE.phases.findIndex((p) => p.id === phaseId);
        if (phaseIndex === 0) return true;
        const prevPhase = URDU_COURSE.phases[phaseIndex - 1];
        return state.courseProgress.phaseProgress[prevPhase.id]?.completed ?? false;
      },

      getCurrentLesson: () => {
        const state = get();
        const progress = state.courseProgress;

        // Find the first incomplete lesson in the first incomplete phase
        for (const phase of URDU_COURSE.phases) {
          const phaseProg = progress.phaseProgress[phase.id];
          if (phaseProg?.completed) continue;

          for (const lesson of phase.lessons) {
            const lessonProg = phaseProg?.lessonProgress[lesson.id];
            if (!lessonProg?.completed) {
              return { lesson, phase };
            }
          }
        }

        // All complete, return last lesson
        const lastPhase = URDU_COURSE.phases[URDU_COURSE.phases.length - 1];
        const lastLesson = lastPhase.lessons[lastPhase.lessons.length - 1];
        return { lesson: lastLesson, phase: lastPhase };
      },

      getResumePoint: () => {
        const state = get();
        const progress = state.courseProgress;

        for (const phase of URDU_COURSE.phases) {
          const phaseProg = progress.phaseProgress[phase.id];
          for (const lesson of phase.lessons) {
            const lessonProg = phaseProg?.lessonProgress[lesson.id];
            if (!lessonProg?.completed) {
              // Find first incomplete exercise
              for (let i = 0; i < lesson.exercises.length; i++) {
                const ex = lesson.exercises[i];
                if (!lessonProg?.exerciseProgress[ex.id]?.completed) {
                  return { lessonId: lesson.id, exerciseIndex: i };
                }
              }
            }
          }
        }

        return null;
      },

      completeCertificationTest: (metrics: TypingMetrics) => {
        const state = get();
        const progress = { ...state.courseProgress };
        progress.certificationAwarded = true;
        progress.certificationWpm = metrics.wpm;
        progress.certificationAccuracy = metrics.accuracy;
        progress.certificationScore = metrics.score;
        progress.completedAt = new Date().toISOString();
        set({ courseProgress: progress });
      },

      setCertificationResult: (wpm: number, accuracy: number, score: number) => {
        const state = get();
        const progress = { ...state.courseProgress };
        progress.certificationAwarded = true;
        progress.certificationWpm = wpm;
        progress.certificationAccuracy = accuracy;
        progress.certificationScore = score;
        progress.completedAt = new Date().toISOString();
        set({ courseProgress: progress });
      },
    }),
    {
      name: "urdu-learning-progress",
    }
  )
);
