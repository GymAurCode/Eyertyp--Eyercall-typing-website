import { create } from "zustand";

/**
 * Controls the unverified-account prompt.
 *
 * Kept separate from the auth store so any gated action (races, leaderboard
 * submissions) can raise the same dialog without duplicating the gate.
 */
interface VerificationPromptState {
  open: boolean;
  /** Opened by the user rather than by the automatic gate. */
  dismissed: boolean;
  raise: () => void;
  dismiss: () => void;
  close: () => void;
  reset: () => void;
}

export const useVerificationPromptStore = create<VerificationPromptState>((set) => ({
  open: false,
  dismissed: false,
  raise: () => set({ open: true, dismissed: false }),
  dismiss: () => set({ open: false, dismissed: true }),
  close: () => set({ open: false }),
  reset: () => set({ open: false, dismissed: false }),
}));
