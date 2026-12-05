import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Gauge,
  GraduationCap,
  Keyboard,
  Lock,
  Play,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { COURSE } from "../courseData";
import { URDU_COURSE } from "../urdu/urduCourseData";
import { useLearningStore } from "../store";
import { useUrduLearningStore } from "../urdu/urduStore";
import type { Lesson, Phase } from "../types";

interface LearningDashboardProps {
  onStartLesson: (lessonId: string) => void;
  onContinue: () => void;
  language?: "english" | "urdu";
}

type LessonStatus = "completed" | "available" | "locked" | "in-progress";
type PhaseStatus = "completed" | "available" | "locked" | "in-progress";

const PHASE_ICONS: LucideIcon[] = [BookOpen, Gauge, Trophy];

function exercisesMinutes(lesson: Lesson): number {
  const seconds = lesson.exercises.reduce((total, exercise) => total + exercise.duration, 0);
  return Math.max(1, Math.round(seconds / 60));
}

function lessonStatusLabel(status: LessonStatus): string {
  if (status === "completed") return "Completed";
  if (status === "in-progress") return "In progress";
  if (status === "locked") return "Locked";
  return "Ready";
}

function StatusIcon({ status }: { status: LessonStatus }) {
  if (status === "completed") return <Check size={13} aria-hidden="true" />;
  if (status === "locked") return <Lock size={12} aria-hidden="true" />;
  return <Play size={12} aria-hidden="true" />;
}

export default function LearningDashboard({
  onStartLesson,
  onContinue,
  language = "english",
}: LearningDashboardProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCategory(null);
  }, [language]);
  const englishStore = useLearningStore();
  const urduStore = useUrduLearningStore();
  const store = language === "urdu" ? urduStore : englishStore;
  const course = language === "urdu" ? URDU_COURSE : COURSE;

  const { courseProgress, isLessonUnlocked, isPhaseUnlocked, getLessonProgress, getResumePoint } =
    store;

  const resumePoint = getResumePoint();
  const resumeLesson = resumePoint
    ? course.phases.flatMap((phase) => phase.lessons).find((lesson) => lesson.id === resumePoint.lessonId)
    : undefined;

  const getLessonStatus = (lesson: Lesson): LessonStatus => {
    if (!isLessonUnlocked(lesson.id)) return "locked";
    const progress = getLessonProgress(lesson.id);
    if (progress.completed) return "completed";
    const hasStarted = lesson.exercises.some(
      (exercise) => progress.exerciseProgress[exercise.id]?.completed,
    );
    return hasStarted ? "in-progress" : "available";
  };

  const getPhaseStatus = (phase: Phase): PhaseStatus => {
    if (!isPhaseUnlocked(phase.id)) return "locked";
    const phaseProgress = courseProgress.phaseProgress[phase.id];
    if (phaseProgress?.completed) return "completed";
    const hasStarted = phase.lessons.some((lesson) => {
      const progress = phaseProgress?.lessonProgress[lesson.id];
      return Boolean(progress?.completed || Object.keys(progress?.exerciseProgress ?? {}).length);
    });
    return hasStarted ? "in-progress" : "available";
  };

  const getPhaseProgress = (phase: Phase): number => {
    const phaseProgress = courseProgress.phaseProgress[phase.id];
    const totalExercises = phase.lessons.reduce((sum, lesson) => sum + lesson.exercises.length, 0);
    if (!phaseProgress || totalExercises === 0) return 0;
    const completedExercises = phase.lessons.reduce((sum, lesson) => {
      const progress = phaseProgress.lessonProgress[lesson.id];
      if (!progress) return sum;
      return (
        sum +
        lesson.exercises.filter((exercise) => progress.exerciseProgress[exercise.id]?.completed)
          .length
      );
    }, 0);
    return Math.round((completedExercises / totalExercises) * 100);
  };

  const totalLessons = course.phases.reduce((sum, phase) => sum + phase.lessons.length, 0);
  const completedLessons = course.phases.reduce(
    (sum, phase) =>
      sum + phase.lessons.filter((lesson) => getLessonProgress(lesson.id).completed).length,
    0,
  );
  const overallPercent = totalLessons ? Math.round((completedLessons / totalLessons) * 100) : 0;
  const certificationPhaseId = language === "urdu" ? "urdu-phase-2" : "phase-2";
  const certificationUnlocked = Boolean(
    courseProgress.phaseProgress[certificationPhaseId]?.completed,
  );

  const selectedPhase = course.phases.find((phase) => phase.id === selectedCategory);
  const practiceSelected = selectedCategory === "practice";
  const selectedTitle = practiceSelected
    ? "Practice & certification"
    : (selectedPhase?.title ?? "");

  return (
    <div
      className="learn-dashboard"
      dir={language === "urdu" ? "rtl" : "ltr"}
      data-language={language}
    >
      <header className="learn-dashboard__header">
        <div className="learn-dashboard__intro">
          <span className="learn-eyebrow">
            <GraduationCap size={14} aria-hidden="true" />
            Learning Academy
          </span>
          <h1 className="learn-dashboard__title">
            {language === "urdu" ? "اردو ٹائپنگ کورس" : "Learn touch typing"}
          </h1>
          <p className="learn-dashboard__description">
            {language === "urdu"
              ? "بنیادی اصولوں سے روانی تک، قدم بہ قدم اردو ٹائپنگ سیکھیں۔"
              : "Structured tutorials and short practice drills, from the home row to confident, accurate typing."}
          </p>
        </div>

        <nav className="learn-language-switch" aria-label="Course language">
          <Link
            to="/learn"
            className={language === "english" ? "is-active" : undefined}
            aria-current={language === "english" ? "page" : undefined}
          >
            English
          </Link>
          <Link
            to="/learn/urdu"
            className={language === "urdu" ? "is-active" : undefined}
            aria-current={language === "urdu" ? "page" : undefined}
          >
            اردو
          </Link>
        </nav>
      </header>

      <div className="learn-progress-strip">
        <div className="learn-progress-strip__copy">
          <span className="learn-progress-strip__label">Course progress</span>
          <strong>
            {completedLessons} of {totalLessons} lessons complete
          </strong>
          <div
            className="learn-progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallPercent}
            aria-label="Course progress"
          >
            <span style={{ width: `${overallPercent}%` }} />
          </div>
        </div>
        <span className="learn-progress-strip__percent">{overallPercent}%</span>
        {resumePoint && resumeLesson ? (
          <button type="button" className="learn-resume-btn" onClick={onContinue}>
            <span className="learn-resume-btn__copy">
              <small>Continue learning</small>
              <strong>{resumeLesson.title}</strong>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <section className="learn-section" aria-labelledby="learn-categories-heading">
        <div className="learn-section__head">
          <div>
            <span className="learn-section__kicker">Learning categories</span>
            <h2 id="learn-categories-heading">Choose a track</h2>
          </div>
          <span className="learn-section__note">3 categories</span>
        </div>

        <div className="learn-category-grid">
          {course.phases.map((phase, index) => {
            const status = getPhaseStatus(phase);
            const progress = getPhaseProgress(phase);
            const Icon = PHASE_ICONS[index] ?? BookOpen;
            return (
              <button
                key={phase.id}
                type="button"
                className={`learn-category-card is-${status}${selectedCategory === phase.id ? " is-selected" : ""}`}
                aria-pressed={selectedCategory === phase.id}
                aria-controls="learn-category-content"
                onClick={() => setSelectedCategory(phase.id)}
              >
                <span className="learn-category-card__icon">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className="learn-category-card__body">
                  <span className="learn-category-card__title-row">
                    <strong>{phase.title}</strong>
                    <em>{progress}%</em>
                  </span>
                  <span className="learn-category-card__description">{phase.description}</span>
                  <span className="learn-category-card__meta">
                    {phase.lessons.length} lessons
                    <span aria-hidden="true">·</span>
                    {status === "completed" ? "Completed" : status === "in-progress" ? "In progress" : "Not started"}
                  </span>
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            );
          })}

          <button
            type="button"
            className={`learn-category-card is-available${practiceSelected ? " is-selected" : ""}`}
            aria-pressed={practiceSelected}
            aria-controls="learn-category-content"
            onClick={() => setSelectedCategory("practice")}
          >
            <span className="learn-category-card__icon">
              <Trophy size={17} aria-hidden="true" />
            </span>
            <span className="learn-category-card__body">
              <span className="learn-category-card__title-row">
                <strong>Practice & certification</strong>
                <em>{certificationUnlocked ? "Open" : "Final"}</em>
              </span>
              <span className="learn-category-card__description">
                Apply what you have learned in a timed test, a typing game, or
                the final assessment.
              </span>
              <span className="learn-category-card__meta">
                Practice & final test
                <span aria-hidden="true">·</span>
                {certificationUnlocked ? "Certification available" : "Lessons first"}
              </span>
            </span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </section>

      {selectedCategory && (
        <div id="learn-category-content" className="learn-category-content">
          <div className="learn-category-toolbar">
            <nav className="learn-breadcrumb" aria-label="Learning path">
              <button
                type="button"
                className="learn-breadcrumb__root"
                onClick={() => setSelectedCategory(null)}
              >
                All categories
              </button>
              <ChevronRight size={13} aria-hidden="true" />
              <span aria-current="page">{selectedTitle}</span>
            </nav>
            <button
              type="button"
              className="learn-back-btn"
              onClick={() => setSelectedCategory(null)}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Back to categories
            </button>
          </div>

          {selectedPhase && (
            <div className="learn-modules">
        {course.phases.filter((phase) => phase.id === selectedCategory).map((phase) => {
          const status = getPhaseStatus(phase);
          const progress = getPhaseProgress(phase);
          const headingId = `${phase.id}-heading`;
          return (
            <section
              key={phase.id}
              id={phase.id}
              className={`learn-module is-${status}`}
              aria-labelledby={headingId}
            >
              <div className="learn-module__head">
                <div className="learn-module__title-wrap">
                  <span className="learn-module__number">Module {phase.order}</span>
                  <h2 id={headingId}>{phase.title}</h2>
                  <p>{phase.description}</p>
                </div>
                <div className="learn-module__progress">
                  <span>{progress}%</span>
                  <div className="learn-progress-track" aria-hidden="true">
                    <span style={{ width: `${progress}%` }} />
                  </div>
                </div>
              </div>

              <div className="learn-lesson-grid">
                {phase.lessons.map((lesson) => {
                  const lessonState = getLessonStatus(lesson);
                  const lessonProgress = getLessonProgress(lesson.id);
                  const completedExercises = lesson.exercises.filter(
                    (exercise) => lessonProgress.exerciseProgress[exercise.id]?.completed,
                  ).length;
                  const percent = lesson.exercises.length
                    ? Math.round((completedExercises / lesson.exercises.length) * 100)
                    : 0;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      className={`learn-lesson-card is-${lessonState}`}
                      onClick={() => {
                        if (lessonState !== "locked") onStartLesson(lesson.id);
                      }}
                      disabled={lessonState === "locked"}
                      aria-label={`${lesson.title}: ${lesson.subtitle}. ${lessonStatusLabel(lessonState)}`}
                    >
                      <span className="learn-lesson-card__top">
                        <span className="learn-lesson-card__number">
                          {String(lesson.order).padStart(2, "0")}
                        </span>
                        <span className="learn-lesson-card__status">
                          <StatusIcon status={lessonState} />
                          {lessonStatusLabel(lessonState)}
                        </span>
                      </span>
                      <span className="learn-lesson-card__title">{lesson.title}</span>
                      <span className="learn-lesson-card__subtitle">{lesson.subtitle}</span>
                      <span className="learn-lesson-card__meta">
                        <Keyboard size={12} aria-hidden="true" />
                        {lesson.exercises.length} exercises
                        <Clock3 size={12} aria-hidden="true" />
                        {exercisesMinutes(lesson)} min
                      </span>
                      {lessonState !== "locked" ? (
                        <span className="learn-lesson-card__progress">
                          <span className="learn-progress-track" aria-hidden="true">
                            <span
                              className={lessonState === "completed" ? "is-complete" : undefined}
                              style={{ width: `${percent}%` }}
                            />
                          </span>
                          <small>
                            {completedExercises}/{lesson.exercises.length}
                          </small>
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
            </div>
          )}

          {practiceSelected && (
            <>
      <section className="learn-practice-cta" aria-labelledby="learn-practice-heading">
        <div className="learn-practice-cta__icon">
          <Keyboard size={19} aria-hidden="true" />
        </div>
        <div className="learn-practice-cta__copy">
          <span className="learn-section__kicker">Practice exercises</span>
          <h2 id="learn-practice-heading">Put your new skills to work</h2>
          <p>Take a timed typing test, or reinforce accuracy with a typing game.</p>
        </div>
        <div className="learn-practice-cta__actions">
          <Link to="/test" className="learn-practice-link is-primary">
            Typing test
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <Link to="/games" className="learn-practice-link">
            Typing games
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section
        id="certification"
        className={`learn-cert-card${certificationUnlocked ? " is-unlocked" : " is-locked"}`}
        aria-labelledby="learn-cert-heading"
      >
        <span className="learn-cert-card__icon">
          <Trophy size={18} aria-hidden="true" />
        </span>
        <div className="learn-cert-card__copy">
          <span className="learn-section__kicker">Final module</span>
          <h2 id="learn-cert-heading">Final certification test</h2>
          <p>
            {courseProgress.certificationAwarded
              ? `Certified at ${courseProgress.certificationWpm} WPM and ${courseProgress.certificationAccuracy}% accuracy.`
              : "Complete both modules, then take the final assessment to earn your certificate."}
          </p>
        </div>
        <span className="learn-cert-card__state">
          {courseProgress.certificationAwarded
            ? "Certified"
            : certificationUnlocked
              ? "Available"
              : "Complete module 2"}
        </span>
      </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
