import { useState } from "react";

/**
 * Round avatar.
 *
 * Falls back to coloured initials when there is no image, or when the image
 * fails to load — a broken avatar icon in a race lane looks like a bug. The
 * background is derived from the name so the same player is always the same
 * colour across every client.
 */

/** Eight hues, spaced around the wheel, that stay distinguishable in both themes. */
const PALETTE = [
  "var(--accent)",
  "var(--correct)",
  "var(--warning)",
  "var(--extra)",
  "var(--kb-ring)",
  "var(--kb-thumb)",
  "var(--kb-pinky)",
  "var(--kb-index)",
] as const;

/** Stable colour from a string, so it never flickers between renders. */
function colorFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(h) % PALETTE.length];
}

function initialsFor(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  // Works for Latin and takes the first codepoint, so Urdu names are handled.
  const chars = Array.from(trimmed);
  if (chars.length === 1) return chars[0].toUpperCase();
  return (chars[0] + chars[chars.length - 1]).toUpperCase();
}

export interface PlayerAvatarProps {
  nickname: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
}

export default function PlayerAvatar({
  nickname,
  avatarUrl,
  size = "md",
}: PlayerAvatarProps) {
  const [broken, setBroken] = useState(false);

  if (avatarUrl && !broken) {
    return (
      <span className="mp-avatar" data-size={size}>
        <img src={avatarUrl} alt="" onError={() => setBroken(true)} />
      </span>
    );
  }

  return (
    <span
      className="mp-avatar"
      data-size={size}
      style={{ background: `color-mix(in srgb, ${colorFor(nickname)} 22%, transparent)` }}
      aria-hidden="true"
    >
      {initialsFor(nickname)}
    </span>
  );
}

/** Exposed for tests and for lane tinting. */
export { colorFor, initialsFor };
