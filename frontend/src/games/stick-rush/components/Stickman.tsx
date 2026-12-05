interface StickmanProps {
  isPlayer?: boolean;
  defeated?: boolean;
  className?: string;
}

export function EnemyStickman({ defeated, className }: StickmanProps) {
  return (
    <svg
      width="40"
      height="56"
      viewBox="0 0 40 56"
      fill="none"
      className={className}
      style={{ opacity: defeated ? 0 : 1, transition: "opacity 0.2s" }}
    >
      <circle cx="20" cy="8" r="7" stroke="var(--error, #868686)" strokeWidth="2.5" fill="none" />
      <line x1="20" y1="15" x2="20" y2="35" stroke="var(--error, #868686)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="20" x2="8" y2="28" stroke="var(--error, #868686)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="20" x2="32" y2="28" stroke="var(--error, #868686)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="35" x2="10" y2="50" stroke="var(--error, #868686)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="35" x2="30" y2="50" stroke="var(--error, #868686)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function PlayerStickman({ className }: { className?: string }) {
  return (
    <svg
      width="48"
      height="66"
      viewBox="0 0 40 56"
      fill="none"
      className={className}
    >
      <circle cx="20" cy="8" r="7" stroke="var(--accent, #717171)" strokeWidth="2.5" fill="none" />
      <line x1="20" y1="15" x2="20" y2="35" stroke="var(--accent, #717171)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="20" x2="8" y2="28" stroke="var(--accent, #717171)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="20" x2="32" y2="28" stroke="var(--accent, #717171)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="35" x2="10" y2="50" stroke="var(--accent, #717171)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="20" y1="35" x2="30" y2="50" stroke="var(--accent, #717171)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="20" cy="8" r="4" fill="var(--accent, #717171)" opacity="0.3" />
    </svg>
  );
}
