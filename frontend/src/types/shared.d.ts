/**
 * The shared JS module, served to the browser via the `@shared` alias.
 *
 * `server/src/shared/` is outside the frontend's TypeScript root, so this
 * declaration teaches the compiler about the module imported from there.
 * Without it, `import ... from "@shared/bots.js"` fails typecheck even though it
 * resolves perfectly at runtime.
 */

declare module "@shared/bots.js" {
  export interface BotState {
    id: string;
    nickname: string;
    skin: string;
    isBot: true;
    targetWpm: number;
    currentWpm: number;
    charsPerSec: number;
    correctChars: number;
    typedChars: number;
    errors: number;
    finished: boolean;
    finishedAtMs: number;
    /** Chance per character of a typo. */
    errorRate: number;
    /** "letter" makes a typo cost the bot a moment. */
    stopOnError: boolean;
    /** Expected character -> times missed. */
    keyErrors: Map<string, number>;
    _burstRemaining: number;
    _pauseRemaining: number;
    _pauseTypos: number;
    _carry: number;
  }

  export const BOT_NAMES: string[];
  export const DIFFICULTIES: Record<
    string,
    { id: string; label: string; wpm: number; errorRate: number }
  >;
  export const MIN_BOT_WPM: number;
  export const MAX_BOT_WPM: number;

  export function createBot(opts: {
    id: string;
    targetWpm: number;
    freeSkins: string[];
    random: () => number;
    takenNames?: string[];
    nickname?: string;
    errorRate?: number;
    stopOnError?: boolean;
  }): BotState;

  export function stepBot(
    bot: BotState,
    dtMs: number,
    elapsedMs: number,
    totalChars: number,
    random: () => number,
    opts?: { text?: string },
  ): BotState;

  export function tickBotOneSecond(
    bot: BotState,
    elapsedMs: number,
    totalChars: number,
    random: () => number,
    opts?: { text?: string },
  ): BotState;

  export function botReport(
    bot: BotState,
    elapsedMs: number,
  ): {
    wpm: number;
    rawWpm: number;
    accuracy: number;
    progress: number;
    errors: number;
    finished: boolean;
  };

  export function botProblemKeys(
    bot: BotState,
    limit?: number,
  ): Array<{ key: string; count: number }>;

  export function clampWpm(wpm: number): number;
  export function pickName(random: () => number, taken?: string[]): string;
  export function resolveBotWpm(
    difficulty: string,
    playerAvgWpm: number,
    random: () => number,
  ): number;
  export function botNamePool(): string[];
  export function mulberry32(seed: number): () => number;
}

