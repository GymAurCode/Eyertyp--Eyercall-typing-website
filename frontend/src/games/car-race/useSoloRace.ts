/**
 * Local solo car race.
 *
 * Runs the whole race in the browser with bots simulated locally, using the same
 * `@shared/bots` module the server runs. That is what makes this a real fallback
 * rather than a worse second implementation: a solo bot's cadence comes from the
 * identical file the online bots use.
 *
 * Used when the race server is unreachable. When it is up, VS BOTS goes through a
 * real room instead (see `useCarRaceRoom`), so bots are identical there too.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createBot,
  DIFFICULTIES,
  resolveBotWpm,
  stepBot,
  type BotState,
} from "@shared/bots.js";
import { generateWords } from "../../lib/wordlists";
import {
  accuracyFromCounts,
  rawWpmFromElapsed,
  roundTo,
  safeCount,
  wpmFromElapsed,
} from "../../engine/metrics";
import { pickFreeSkin } from "./carSkins";
import { CAR_MAX_CARS } from "./types";
import type { CarPlayer, SoloSettings } from "./types";

/** One sim step. Matches the server's batch cadence. */
const TICK_MS = 100;

export interface UseSoloRaceResult {
  text: string;
  /** Everyone in the race, humans and bots. */
  players: CarPlayer[];
  meId: string;
  finished: boolean;
  /**
   * Where the race is.
   *
   * - `countdown` — the 3-2-1 before the start. Nothing moves, the clock does
   *   not run and the typing is locked.
   * - `running` — the race is under way.
   * - `finished` — somebody reached the end of the passage.
   */
  phase: "countdown" | "running" | "finished";
  /** Race time elapsed in ms, for the clock and for WPM. */
  elapsedMs: number;
  /**
   * When the local player finished the passage, in race time.
   *
   * Null until they do. The race ends when they finish — the same rule the
   * server uses for a room — so this is the player's finishing time.
   */
  playerFinishMs: number | null;
  /**
   * Opens the race.
   *
   * Called when the countdown reaches GO. Until then the clock does not run
   * and the bots do not move.
   */
  start: () => void;
  /**
   * Puts the race back to the start line.
   *
   * The bots are rebuilt, the clock is cleared and the field is back where it
   * began — so "Play again" is a new race and not the last one with its
   * results still on the screen.
   */
  reset: () => void;
  /** Folds the local player's keystrokes into the player list. */
  reportSelf: (live: {
    correctChars: number;
    typedChars: number;
    errors: number;
    position: number;
  }) => void;
}

export interface UseSoloRaceOptions {
  /** Freezes the race. The bots stop and the clock stops with them. */
  paused?: boolean;
}

export function useSoloRace(
  settings: SoloSettings,
  options: UseSoloRaceOptions = {},
): UseSoloRaceResult {
  const paused = options.paused ?? false;

  const text = useMemo(
    () =>
      generateWords({
        wordList: settings.language === "ur" ? "ur_1k" : "en_1k",
        count: settings.wordCount,
        seconds: settings.duration,
        language: settings.language,
      }),
    [settings.language, settings.duration, settings.wordCount],
  );

  const meId = "me";
  const engineRef = useRef<{
    bots: BotState[];
    /** False until the countdown reaches GO. */
    started: boolean;
    startedAt: number;
    elapsedMs: number;
    finishedAt: number;
    finished: boolean;
    /** When the local player finished the passage, in race time. */
    playerFinishMs: number | null;
    /** When each bot finished, in race time. */
    botFinishMs: Record<string, number>;
  } | null>(null);

  const [players, setPlayers] = useState<CarPlayer[]>([]);
  const [finished, setFinished] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [playerFinishMs, setPlayerFinishMs] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  /**
   * Bumped by `reset()`.
   *
   * It is a dependency of the effect that builds the field, so putting the
   * race back to the start line is the same code path as building it the
   * first time — one implementation, and no way for the two to disagree.
   */
  const [resetKey, setResetKey] = useState(0);
  const [random] = useState(() => Math.random);

  /*
   * Built once per text. Bots need a free skin each, so the allocator walks the
   * list in order — the player's own selection is reserved first, exactly as the
   * server does.
   *
   * The field is capped at five cars, the player included, because that is
   * what the track can show in a lane each.
   */
  const botIds = useMemo(
    () =>
      Array.from(
        { length: Math.max(0, Math.min(CAR_MAX_CARS - 1, settings.botCount)) },
        (_, i) => `bot${i + 1}`,
      ),
    [settings.botCount],
  );

  useEffect(() => {
    const taken = [settings.skin];
    /*
     * The names the bots have taken.
     *
     * Two bots called the same thing is confusing on a track where every car
     * has a name plate, and the shared name picker already avoids names that
     * are in use — it just has to be told which ones.
     */
    const takenNames: string[] = [];
    // A bot's typo rate comes from its difficulty, so an Easy field makes
    // roughly one slip for every four an Insane field makes.
    const errorRate = DIFFICULTIES[settings.difficulty]?.errorRate ?? 0.022;

    const bots = botIds.map((id, i) => {
      const wpm = resolveBotWpm(settings.difficulty, settings.playerAvgWpm, random);
      const bot = createBot({
        id,
        targetWpm: wpm,
        freeSkins: [pickFreeSkin(taken, i)],
        random,
        takenNames,
        errorRate,
        stopOnError: settings.stopOnError === "letter",
      });
      taken.push(bot.skin);
      takenNames.push(bot.nickname);
      return bot;
    });

    /*
     * The countdown is part of the race, not a separate pre-step: bots must not
     * start moving before the player can type, or a slow start would hand them an
     * unearned lead. The clock therefore does not exist until `start()` is
     * called, which the countdown does when it reaches GO.
     */
    engineRef.current = {
      bots,
      started: false,
      startedAt: 0,
      elapsedMs: 0,
      finishedAt: 0,
      finished: false,
      playerFinishMs: null,
      botFinishMs: {},
    };

    setFinished(false);
    setPlayerFinishMs(null);
    setStarted(false);
    setElapsedMs(0);
    setPlayers([
      {
        id: meId,
        nickname: settings.nickname,
        skin: settings.skin,
        isBot: false,
        isSelf: true,
        connected: true,
        wpm: 0,
        rawWpm: 0,
        accuracy: 100,
        progress: 0,
        errors: 0,
        finished: false,
      },
      ...bots.map((b) => ({
        id: b.id,
        nickname: b.nickname,
        skin: b.skin,
        isBot: true,
        isSelf: false,
        connected: true,
        wpm: 0,
        rawWpm: 0,
        accuracy: 100,
        progress: 0,
        errors: 0,
        finished: false,
      })),
    ]);

    return () => {
      engineRef.current = null;
    };
  }, [
    botIds,
    random,
    resetKey,
    settings.difficulty,
    settings.playerAvgWpm,
    settings.skin,
    settings.nickname,
    settings.stopOnError,
  ]);

  /**
   * Pausing.
   *
   * A pause has to stop the *clock*, not just the bots: the race is timed, and a
   * pause that let the timer run would hand the pause to the opponents. So the
   * start of the race is pushed forward by however long the pause lasted, which
   * stops both the countdown and the race clock at the same place.
   */
  const pausedRef = useRef(false);
  const pausedAtRef = useRef(0);

  if (pausedRef.current !== paused) {
    pausedRef.current = paused;
    const state = engineRef.current;
    if (paused) {
      pausedAtRef.current = performance.now();
    } else if (state && state.started) {
      state.startedAt += performance.now() - pausedAtRef.current;
    }
  }

  /**
   * Opens the race.
   *
   * Called by the countdown when it reaches GO. Before this the clock does not
   * exist, so neither the bots nor the timer can move.
   */
  const start = useCallback(() => {
    const state = engineRef.current;
    if (!state || state.started) return;
    state.started = true;
    state.startedAt = performance.now();
    setStarted(true);
  }, []);

  /** Puts the race back to the start line. */
  const reset = useCallback(() => {
    setResetKey((n) => n + 1);
  }, []);

  /**
   * Sim step.
   *
   * Bots advance in whole-second chunks because their speed model is defined per
   * second; the player's figures are read straight off the typing engine by the
   * caller, which pushes them in through `reportSelf`.
   */
  useEffect(() => {
    const timer = window.setInterval(() => {
      const state = engineRef.current;
      if (!state || state.finished) return;

      /* A paused race does not move: no bots, no clock, no finish. */
      if (paused) return;

      /*
       * The countdown has not finished: no bot moves, no clock runs and no
       * progress accrues. The cars stay on the start line.
       */
      if (!state.started) return;

      const now = performance.now();

      const dt = now - state.startedAt - state.elapsedMs;
      if (dt < TICK_MS) return;

      state.elapsedMs += dt;

      const totalChars = text.length;
      for (const bot of state.bots) {
        // `text` lets the bot attribute a typo to the character it missed,
        // which is what fills the "top problem keys" column in the results.
        stepBot(bot, dt, state.elapsedMs, totalChars, random, { text });

        /*
         * The moment a bot crossed the line.
         *
         * The results rank the finishers by it, so a bot that finished early
         * has to keep its own time and not the time the race happened to end.
         */
        if (bot.finished && state.botFinishMs[bot.id] === undefined) {
          state.botFinishMs[bot.id] = state.elapsedMs;
        }
      }

      // The player has finished, or the clock ran out.
      //
      // The rule is the server's: the first racer to the end of the passage
      // decides the race, and everybody else is placed where they are. A bot
      // finishing does not end it — the player is still typing, and cutting
      // them off mid-passage would be a race that ended early.
      const playerDone = state.playerFinishMs !== null;
      if (playerDone || state.elapsedMs >= settings.duration * 1000) {
        state.finished = true;
        state.finishedAt = now;
        setFinished(true);
      }

      setPlayers((prev) =>
        prev.map((p) => {
          if (p.isSelf || !p.isBot) return p;
          const bot = state.bots.find((b) => b.id === p.id);
          if (!bot) return p;

          const minutes = Math.max(state.elapsedMs, 1) / 60000;
          return {
            ...p,
            wpm: Math.max(0, Math.round(bot.correctChars / 5 / minutes)),
            rawWpm: Math.max(0, Math.round(bot.typedChars / 5 / minutes)),
            accuracy:
              bot.typedChars > 0
                ? Math.round((bot.correctChars / bot.typedChars) * 100)
                : 100,
            progress:
              totalChars > 0
                ? Math.min(1, bot.correctChars / totalChars)
                : 0,
            errors: bot.errors,
            finished: bot.finished,
            finishTimeMs: bot.finished
              ? Math.round(state.botFinishMs[bot.id] ?? state.elapsedMs)
              : null,
          };
        }),
      );

      setElapsedMs(state.elapsedMs);
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [random, settings.duration, text, text.length, paused]);

  /**
   * Folds the local player's figures into the shared player list.
   *
   * Called from the typing hook rather than reading the engine here, so the
   * player's progress and their keystrokes can never disagree about the same tick.
   */
  const reportSelf = useCallback(
    (live: {
      correctChars: number;
      typedChars: number;
      errors: number;
      position: number;
    }) => {
      const state = engineRef.current;
      const elapsed = state?.elapsedMs ?? 0;

      /*
       * The player has finished when the engine has consumed the whole
       * passage. The race ends then, which is the rule the server uses for a
       * room: the first racer to the end decides the race, and everybody else
       * is placed where they are.
       */
      const done = text.length > 0 && live.position >= text.length;
      if (done && state && state.playerFinishMs === null) {
        state.playerFinishMs = state.elapsedMs;
        setPlayerFinishMs(state.elapsedMs);
      }

      /* Progress can never exceed the finish. */
      const progress =
        text.length > 0 ? Math.min(1, live.position / text.length) : 0;

      setPlayers((prev) =>
        prev.map((p) => {
          if (!p.isSelf) return p;
          return {
            ...p,
            wpm: roundTo(wpmFromElapsed(live.correctChars, elapsed)),
            rawWpm: roundTo(rawWpmFromElapsed(live.typedChars, elapsed)),
            accuracy: roundTo(
              accuracyFromCounts(live.correctChars, live.typedChars),
            ),
            progress,
            errors: safeCount(live.errors),
            finished: p.finished || done,
            finishTimeMs: p.finished
              ? p.finishTimeMs
              : done
                ? Math.round(state?.playerFinishMs ?? elapsed)
                : null,
          };
        }),
      );
    },
    [text.length],
  );

  return {
    text,
    players,
    meId,
    finished,
    elapsedMs,
    playerFinishMs,
    start,
    reset,
    reportSelf,
    phase: finished ? "finished" : started ? "running" : "countdown",
  };
}
