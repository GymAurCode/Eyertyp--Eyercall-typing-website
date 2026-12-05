export type ExerciseType =
  | "instruction"
  | "key-drill"
  | "key-sequence"
  | "word-drill"
  | "sentence-drill"
  | "paragraph-drill"
  | "text-drill"
  | "tip"
  | "review"
  | "fun-phrase"
  | "common-words"
  | "final-test"
  | "completion";

export interface Exercise {
  id: string;
  lessonId: string;
  title: string;
  type: ExerciseType;
  instruction: string;
  content: string;
  targetKeys: string[];
  allowedKeys: string[];
  duration: number;
  minimumAccuracy: number;
  minimumWpm: number;
  minimumCompletion: number;
  order: number;
}

export interface Lesson {
  id: string;
  phaseId: string;
  title: string;
  subtitle: string;
  exercises: Exercise[];
  order: number;
}

export interface Phase {
  id: string;
  title: string;
  description: string;
  lessons: Lesson[];
  order: number;
}

export interface Course {
  id: string;
  title: string;
  phases: Phase[];
}

export interface ExerciseProgress {
  exerciseId: string;
  completed: boolean;
  bestWpm: number;
  bestAccuracy: number;
  bestScore: number;
  attempts: number;
  lastAttemptAt: string | null;
  errors: number;
  timeSpent: number;
}

export interface LessonProgress {
  lessonId: string;
  completed: boolean;
  currentExerciseIndex: number;
  exerciseProgress: Record<string, ExerciseProgress>;
  startedAt: string | null;
  completedAt: string | null;
}

export interface PhaseProgress {
  phaseId: string;
  completed: boolean;
  lessonProgress: Record<string, LessonProgress>;
}

export interface CourseProgress {
  courseId: string;
  phaseProgress: Record<string, PhaseProgress>;
  currentPhaseId: string | null;
  currentLessonId: string | null;
  currentExerciseIndex: number;
  startedAt: string | null;
  completedAt: string | null;
  certificationAwarded: boolean;
  certificationWpm: number;
  certificationAccuracy: number;
  certificationScore: number;
}

export interface TypingMetrics {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  errors: number;
  completion: number;
  time: number;
  score: number;
}

export type KeyState = "default" | "target" | "active" | "correct" | "incorrect" | "completed";

export interface KeyboardKeyState {
  key: string;
  state: KeyState;
  finger: string;
  hand: "left" | "right";
}

export interface FingerInfo {
  finger: string;
  hand: "left" | "right";
  color: string;
}
