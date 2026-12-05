import { Crown, Sparkles, Star, Trophy } from "lucide-react";
import type { TitleVisualInfo } from "../lib/types";

const TIER_ICONS: Record<string, typeof Crown> = {
  global_rank1: Crown,
  global_rank2: Trophy,
  global_rank3: Trophy,
  mythical: Sparkles,
  season_global_rank1: Star,
  season_champion: Crown,
  season_podium: Trophy,
  season_top10: Trophy,
};

export function TitleBadge({
  title,
  size = "sm",
  showIcon = true,
  className = "",
}: {
  title: TitleVisualInfo;
  size?: "xs" | "sm" | "md";
  showIcon?: boolean;
  className?: string;
}) {
  const Icon = TIER_ICONS[title.tier] ?? Trophy;
  const hasParticles = [
    "global_rank1",
    "season_global_rank1",
    "season_champion",
    "mythical",
  ].includes(title.tier);
  return (
    <span
      className={`title-badge title-badge--${size} ${className}`.trim()}
      data-tier={title.tier}
      style={{
        ["--title-color" as string]: title.color,
        ["--title-secondary" as string]: title.secondary_color ?? title.color,
        ["--title-glow" as string]: title.glow ?? "transparent",
      }}
      title={title.name}
    >
      <span className="title-badge__shine" aria-hidden="true" />
      {hasParticles && (
        <span className="title-badge__particles" aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <i
              key={index}
              style={{
                ["--particle-x" as string]: `${18 + index * 21}%`,
                ["--particle-delay" as string]: `${index * 420}ms`,
              }}
            />
          ))}
        </span>
      )}
      {showIcon && (
        <Icon size={size === "md" ? 12 : size === "xs" ? 9 : 10} aria-hidden="true" />
      )}
      <span className="title-badge__label">{title.name}</span>
      {title.is_synthetic && (
        <span className="title-badge__synthetic" aria-label="Synthetic seeded title">
          Seeded
        </span>
      )}
    </span>
  );
}

/** Profile cards get a living aura for the two highest seasonal titles. */
function prestigeVariant(
  title?: TitleVisualInfo | null,
): "champion" | "season" | null {
  if (title?.tier === "season_champion") return "champion";
  if (title?.tier === "season_global_rank1") return "season";
  return null;
}

export function profilePrestigeClass(title?: TitleVisualInfo | null): string {
  const variant = prestigeVariant(title);
  return variant
    ? `profile-card--prestige profile-card--prestige--${variant}`
    : "";
}

export function ProfilePrestigeAura({
  title,
}: {
  title?: TitleVisualInfo | null;
}) {
  const variant = prestigeVariant(title);
  if (!variant) return null;

  return (
    <span
      className={`profile-prestige-aura profile-prestige-aura--${variant}`}
      aria-hidden="true"
    >
      <span className="profile-prestige-aura__orbit" />
      <span className="profile-prestige-aura__sparkles" />
    </span>
  );
}

export function PlayerNameWithTitle({
  username,
  title,
  size = "sm",
  className = "",
  usernameClassName = "",
}: {
  username: string;
  title?: TitleVisualInfo | null;
  size?: "xs" | "sm" | "md";
  className?: string;
  usernameClassName?: string;
}) {
  return (
    <span className={`player-name ${className}`.trim()}>
      <span className={`player-name__text ${usernameClassName}`.trim()}>{username}</span>
      {title && <TitleBadge title={title} size={size} className="player-name__badge" />}
    </span>
  );
}

export function TitleUnlockBurst({ title }: { title: TitleVisualInfo }) {
  return (
    <span
      className="title-unlock-burst"
      aria-hidden="true"
      style={{ ["--title-color" as string]: title.color }}
    >
      {Array.from({ length: 14 }, (_, index) => (
        <i
          key={index}
          style={{
            ["--particle-angle" as string]: `${(index * 360) / 14}deg`,
            ["--particle-distance" as string]: `${38 + (index % 4) * 12}px`,
            ["--particle-delay" as string]: `${(index % 3) * 60}ms`,
          }}
        />
      ))}
    </span>
  );
}
