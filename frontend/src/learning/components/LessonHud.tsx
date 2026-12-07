export interface LessonStat {
  label: string;
  value: string;
  /** Highlighted readout — used for the metric the lesson is scored on. */
  tone?: "accent" | "danger";
}

interface LessonHudProps {
  label: string;
  hint?: string;
  stats: LessonStat[];
}

/**
 * The strip above the drill: what this exercise is, and the live readout.
 *
 * The player used to show no numbers at all while typing, so the only feedback
 * was a tile turning green. These four readouts are the ones a learner can act
 * on mid-exercise — time left, speed, accuracy, errors.
 */
export default function LessonHud({ label, hint, stats }: LessonHudProps) {
  return (
    <div className="learn-hud">
      <div className="learn-hud__intro">
        <p className="learn-hud__label">{label}</p>
        {hint ? <p className="learn-hud__hint">{hint}</p> : null}
      </div>
      <dl className="learn-hud__stats">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={`learn-hud__stat${stat.tone ? ` is-${stat.tone}` : ""}`}
          >
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
