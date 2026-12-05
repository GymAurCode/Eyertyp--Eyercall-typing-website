import { motion, AnimatePresence } from "framer-motion";
import type { PrestigeUpgrade as PrestigeUpgradeType } from "../lib/types";

interface PrestigeUpgradeProps {
  upgrade: PrestigeUpgradeType | null;
  onClose: () => void;
}

export default function PrestigeUpgrade({ upgrade, onClose }: PrestigeUpgradeProps) {
  return (
    <AnimatePresence>
      {upgrade && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Content */}
          <motion.div
            className="relative z-10 flex flex-col items-center p-8 rounded-2xl max-w-md mx-4"
            style={{
              background: "var(--card-bg)",
              border: "2px solid var(--accent)",
              boxShadow: "0 0 60px color-mix(in srgb, var(--accent) 25%, transparent)",
            }}
            initial={{ scale: 0.5, opacity: 0, y: 50 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.8, opacity: 0, y: -30 }}
            transition={{ type: "spring", damping: 20, stiffness: 200 }}
          >
            {/* Particle effect */}
            <motion.div
              className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
            >
              {Array.from({ length: 20 }).map((_, i) => (
                <motion.div
                  key={i}
                  className="absolute w-1 h-1 rounded-full"
                  style={{
                    backgroundColor: "var(--accent)",
                    left: `${Math.random() * 100}%`,
                    top: `${Math.random() * 100}%`,
                  }}
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{
                    opacity: [0, 1, 0],
                    scale: [0, 1.5, 0],
                    y: [0, -30 - Math.random() * 50],
                  }}
                  transition={{
                    duration: 1.5,
                    delay: 0.3 + Math.random() * 0.5,
                    repeat: Infinity,
                    repeatDelay: Math.random() * 2,
                  }}
                />
              ))}
            </motion.div>

            {/* Icon */}
            <motion.div
              className="text-6xl mb-4"
              style={{ color: "var(--accent)" }}
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", damping: 10, stiffness: 150, delay: 0.2 }}
            >
              {getTierIcon(upgrade.new_tier)}
            </motion.div>

            {/* Title */}
            <motion.div
              className="text-sm uppercase tracking-widest mb-2"
              style={{ color: "var(--sub)" }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              Prestige Title Upgraded!
            </motion.div>

            {/* New tier name */}
            <motion.div
              className="text-3xl font-bold mb-2"
              style={{ color: "var(--accent)" }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.5 }}
            >
              {upgrade.name}
            </motion.div>

            {/* Description */}
            <motion.div
              className="text-sm text-center mb-6"
              style={{ color: "var(--sub)" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
            >
              {upgrade.description}
            </motion.div>

            {/* Close button */}
            <motion.button
              className="px-6 py-2 rounded-lg font-medium transition-all"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-contrast)",
              }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.7 }}
              onClick={onClose}
            >
              Awesome!
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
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
