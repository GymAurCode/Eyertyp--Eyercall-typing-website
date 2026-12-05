import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

export interface PrestigeInfo {
  tier: string;
  name: string;
  description: string;
  color: string;
  animation: string;
  earned_at: string;
  stats: {
    consecutive_top3: number;
    consecutive_top10: number;
    consecutive_top100: number;
    total_top3_finishes: number;
    total_top10_finishes: number;
    total_top100_finishes: number;
    best_wpm_streak: number;
  };
}

interface PrestigeTitleProps {
  prestige: PrestigeInfo;
  size?: "sm" | "md" | "lg";
  showAnimation?: boolean;
  className?: string;
}

const sizeClasses = {
  sm: "text-xs px-2 py-0.5",
  md: "text-sm px-3 py-1",
  lg: "text-base px-4 py-1.5",
};

const animationVariants = {
  subtle: {
    initial: { opacity: 0.8 },
    animate: { opacity: [0.8, 1, 0.8], transition: { duration: 2, repeat: Infinity } },
  },
  pulse: {
    initial: { scale: 1 },
    animate: { scale: [1, 1.05, 1], transition: { duration: 1.5, repeat: Infinity } },
  },
  glow: {
    initial: { boxShadow: "0 0 0px currentColor" },
    animate: { boxShadow: ["0 0 0px currentColor", "0 0 8px currentColor", "0 0 0px currentColor"], transition: { duration: 2, repeat: Infinity } },
  },
  sparkle: {
    initial: { filter: "brightness(1)" },
    animate: { filter: ["brightness(1)", "brightness(1.3)", "brightness(1)"], transition: { duration: 1, repeat: Infinity } },
  },
  legendary: {
    initial: { scale: 1, rotate: 0 },
    animate: {
      scale: [1, 1.1, 1],
      rotate: [0, 2, -2, 0],
      transition: { duration: 2, repeat: Infinity },
    },
  },
};

export default function PrestigeTitle({
  prestige,
  size = "md",
  showAnimation = true,
  className = "",
}: PrestigeTitleProps) {
  const [isHovered, setIsHovered] = useState(false);
  const variant = animationVariants[prestige.animation as keyof typeof animationVariants] || animationVariants.subtle;

  return (
    <motion.div
      className={`inline-flex items-center font-semibold rounded-full ${sizeClasses[size]} ${className}`}
      style={{
        color: "var(--accent)",
        backgroundColor: "color-mix(in srgb, var(--accent) 12%, transparent)",
        border: "1px solid color-mix(in srgb, var(--accent) 28%, transparent)",
      }}
      initial={showAnimation ? variant.initial : undefined}
      animate={showAnimation ? variant.animate : undefined}
      whileHover={{ scale: 1.05 }}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
    >
      <span className="mr-1">{getTierIcon(prestige.tier)}</span>
      <span>{prestige.name}</span>

      <AnimatePresence>
        {isHovered && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="absolute z-50 mt-2 p-3 rounded-lg shadow-lg"
            style={{
              backgroundColor: "var(--card-bg)",
              border: "1px solid var(--card-border)",
              minWidth: "200px",
            }}
          >
            <div className="text-sm font-medium mb-1" style={{ color: "var(--accent)" }}>
              {prestige.name}
            </div>
            <div className="text-xs mb-2" style={{ color: "var(--sub)" }}>
              {prestige.description}
            </div>
            <div className="grid grid-cols-2 gap-1 text-xs">
              <div>
                <span style={{ color: "var(--sub)" }}>Top 3:</span>{" "}
                <span style={{ color: "var(--main)" }}>{prestige.stats.total_top3_finishes}</span>
              </div>
              <div>
                <span style={{ color: "var(--sub)" }}>Top 10:</span>{" "}
                <span style={{ color: "var(--main)" }}>{prestige.stats.total_top10_finishes}</span>
              </div>
              <div>
                <span style={{ color: "var(--sub)" }}>Top 100:</span>{" "}
                <span style={{ color: "var(--main)" }}>{prestige.stats.total_top100_finishes}</span>
              </div>
              <div>
                <span style={{ color: "var(--sub)" }}>Best WPM:</span>{" "}
                <span style={{ color: "var(--main)" }}>{Math.round(prestige.stats.best_wpm_streak)}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function getTierIcon(tier: string): string {
  switch (tier) {
    case "dominant":
      return "⬡";
    case "legendary":
      return "◆";
    case "mythical":
      return "★";
    case "transcendent":
      return "✦";
    case "eternal":
      return "♛";
    default:
      return "⬡";
  }
}
