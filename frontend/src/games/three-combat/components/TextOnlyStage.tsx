/**
 * The no-WebGL fallback.
 *
 * The brief asks for a reasonable fallback when advanced 3D is unavailable, and
 * the honest version of that is not "nothing": the encounter is arithmetic, not
 * rendering. Typing still fires, hostiles still die, health still drops and the
 * speed choice still appears — so the roster is shown as a list with its state
 * rather than as figures in a scene.
 *
 * What is lost is the fight you can see. This says so plainly instead of
 * pretending a missing canvas is a loading state.
 */
interface TextOnlyStageProps {
  enemiesRemaining: number;
  enemiesTotal: number;
  encounter: number;
  targetWpm: number;
}

export function TextOnlyStage({
  enemiesRemaining,
  enemiesTotal,
  encounter,
  targetWpm,
}: TextOnlyStageProps) {
  return (
    <section className="dc-fallback" aria-label="Encounter">
      <header className="dc-fallback-head">
        <span className="dc-hud-label">Encounter {String(encounter).padStart(2, "0")}</span>
        <span className="dc-fallback-title">Text-only mode</span>
        <span className="dc-hud-label">Target {targetWpm} wpm</span>
      </header>

      <p className="dc-fallback-note">
        This device cannot render the battlefield, so the hostiles are listed here
        instead. Everything else works exactly as it does on screen.
      </p>

      <div className="dc-fallback-roster">
        {Array.from({ length: Math.min(enemiesTotal, 16) }, (_, i) => {
          const cleared = i < enemiesTotal - enemiesRemaining;
          return (
            <div key={i} className="dc-fallback-slot" data-cleared={cleared}>
              <span className="dc-fallback-slot-mark" aria-hidden="true">
                {cleared ? "✓" : "•"}
              </span>
              <span className="dc-fallback-slot-label">
                {cleared ? `Hostile ${i + 1} down` : `Hostile ${i + 1} in the field`}
              </span>
            </div>
          );
        })}
      </div>

      <p className="dc-fallback-count">
        <strong>{enemiesRemaining}</strong> of {enemiesTotal} remaining
      </p>
    </section>
  );
}