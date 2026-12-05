export interface Enemy {
  id: string;
  word: string;
  progress: number;
  speed: number;
  lane: number;
  alive: boolean;
  defeating: boolean;
  defeatTime: number;
}

export interface GameState {
  phase: "menu" | "countdown" | "playing" | "paused" | "gameover";
  score: number;
  health: number;
  maxHealth: number;
  combo: number;
  bestCombo: number;
  enemiesDefeated: number;
  typedPos: number;
  typedErrors: number;
  typedCorrect: number;
  totalKeystrokes: number;
  startTime: number;
  elapsedMs: number;
  difficulty: number;
  spawnTimer: number;
  spawnInterval: number;
  enemies: Enemy[];
  activeEnemyId: string | null;
  personalBest: number;
  savedRun: SavedRun | null;
}

export interface SavedRun {
  score: number;
  health: number;
  combo: number;
  bestCombo: number;
  enemiesDefeated: number;
  typedPos: number;
  typedErrors: number;
  typedCorrect: number;
  totalKeystrokes: number;
  elapsedMs: number;
  difficulty: number;
  activeWord: string;
  typedChars: string;
  enemies: Array<{ word: string; progress: number; speed: number; lane: number }>;
  savedAt: string;
}

export const INITIAL_STATE: GameState = {
  phase: "menu",
  score: 0,
  health: 3,
  maxHealth: 3,
  combo: 0,
  bestCombo: 0,
  enemiesDefeated: 0,
  typedPos: 0,
  typedErrors: 0,
  typedCorrect: 0,
  totalKeystrokes: 0,
  startTime: 0,
  elapsedMs: 0,
  difficulty: 0,
  spawnTimer: 0,
  spawnInterval: 3000,
  enemies: [],
  activeEnemyId: null,
  personalBest: 0,
  savedRun: null,
};
