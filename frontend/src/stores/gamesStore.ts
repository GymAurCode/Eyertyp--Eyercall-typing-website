import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GameDefinition } from "../games/gameRegistry";

export interface GameProgress {
  bestScore: number;
  gamesPlayed: number;
  highestScore: number;
  lastPlayed: string | null;
  totalPlayTimeMs: number;
}

export interface GameState {
  currentGame: GameDefinition | null;
  currentScore: number;
  isPlaying: boolean;
  isPaused: boolean;
}

interface GamesState {
  progress: Record<string, GameProgress>;
  gameState: GameState;
  updateProgress: (gameId: string, score: number) => void;
  setCurrentGame: (game: GameDefinition | null) => void;
  setCurrentScore: (score: number) => void;
  setPlaying: (playing: boolean) => void;
  setPaused: (paused: boolean) => void;
  resetGameState: () => void;
  getProgress: (gameId: string) => GameProgress;
}

const initialGameState: GameState = {
  currentGame: null,
  currentScore: 0,
  isPlaying: false,
  isPaused: false,
};

const defaultProgress: GameProgress = {
  bestScore: 0,
  gamesPlayed: 0,
  highestScore: 0,
  lastPlayed: null,
  totalPlayTimeMs: 0,
};

export const useGamesStore = create<GamesState>()(
  persist(
    (set, get) => ({
      progress: {},
      gameState: initialGameState,

      updateProgress: (gameId, score) => {
        const current = get().progress[gameId] || { ...defaultProgress };
        const isNewBest = score > current.bestScore;

        set({
          progress: {
            ...get().progress,
            [gameId]: {
              bestScore: isNewBest ? score : current.bestScore,
              gamesPlayed: current.gamesPlayed + 1,
              highestScore: Math.max(current.highestScore, score),
              lastPlayed: new Date().toISOString(),
              totalPlayTimeMs: current.totalPlayTimeMs,
            },
          },
        });
      },

      setCurrentGame: (game) =>
        set({ gameState: { ...get().gameState, currentGame: game } }),

      setCurrentScore: (score) =>
        set({ gameState: { ...get().gameState, currentScore: score } }),

      setPlaying: (playing) =>
        set({ gameState: { ...get().gameState, isPlaying: playing } }),

      setPaused: (paused) =>
        set({ gameState: { ...get().gameState, isPaused: paused } }),

      resetGameState: () => set({ gameState: initialGameState }),

      getProgress: (gameId) => get().progress[gameId] || { ...defaultProgress },
    }),
    {
      name: "typemaster-games-progress",
      partialize: (state) => ({ progress: state.progress }),
    }
  )
);
