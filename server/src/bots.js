/**
 * Bot racers inside a car-race room.
 *
 * The simulation itself lives in `shared/bots.js`, which the browser also
 * executes, so a solo bot and an online bot behave identically. This module is
 * only the glue: it creates bots into a room's player map, steps them on the
 * server's tick, and puts their results through the same progress path humans
 * use.
 *
 * Bots are ordinary players with `isBot: true`. They are validated by the same
 * `applyProgress`, batched by the same broadcast, and ranked by the same
 * `standings` — which is the point: there is no separate, softer path for them.
 */

import { createBot, resolveBotWpm, stepBot } from "./shared/bots.js";
import {
  CAR_SKIN_IDS,
  applyFinish,
  applyProgress,
  emptyProgress,
  pickFreeSkin,
} from "./rooms.js";

/**
 * Race time a bot is advanced by per step.
 *
 * The speed model's jitter, bursts and pauses are all defined per second, so a
 * step is a whole second. The room clock ticks four times faster than that, so
 * `stepRoomBots` accumulates and only steps once this much race time has passed.
 */
const BOT_STEP_MS = 1000;

/** Deterministic per-room seed so a race replays identically if needed. */
function roomRandom(room) {
  let seed = room.seq * 2654435761;
  return function next() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every skin currently in use, humans included. */
function takenSkins(room) {
  const out = [];
  for (const p of room.players.values()) if (p.skin) out.push(p.skin);
  return out;
}

function takenNicknames(room) {
  return [...room.players.values()].map((p) => p.nickname);
}

/**
 * Fills `room` with bots until it holds `target` racers.
 *
 * No-op for a non-car room, or when the room is already full. Returns how many
 * were added so the caller can tell the player what happened.
 */
export function addBots(room, count, { targetWpm = 45, difficulty = "medium" } = {}) {
  if (room.gameType !== "carRace") return 0;

  const random = roomRandom(room);
  let added = 0;

  for (let i = 0; i < count; i += 1) {
    if (room.players.size >= room.maxPlayers) break;

    const id = `b${(room.seq += 1)}`;
    const wpm = resolveBotWpm(difficulty, targetWpm, random);

    const bot = createBot({
      id,
      targetWpm: wpm,
      freeSkins: [pickFreeSkin(takenSkins(room), i)],
      takenNames: takenNicknames(room),
      random,
    });

    const player = {
      id,
      socketId: null,
      nickname: bot.nickname,
      avatarUrl: null,
      userId: null,
      isHost: false,
      isBot: true,
      connected: true,
      skin: bot.skin,
      joinedAt: Date.now(),
      disconnectedAt: 0,
      resumeToken: null,
      progress: emptyProgress(),
      finishedReported: false,
      /** The simulation state, hidden from every payload. */
      _bot: bot,
    };

    room.players.set(id, player);
    room.bots.set(id, bot);
    added += 1;
  }

  return added;
}

/**
 * Advances every bot and records the result on the room.
 *
 * Called from the process tick while the room is running. The bot's cursor is
 * applied through `applyProgress`, so a bot is subject to the same WPM ceiling and
 * the same no-going-backwards rule as a human — there is no privileged writer.
 */
export function stepRoomBots(room, now) {
  if (room.bots.size === 0) return;

  const totalChars = room.text.length || 1;
  const elapsedMs = Math.max(0, now - room.startAt);
  const random = roomRandom(room);

  /*
   * The room clock ticks far faster than the bot speed model is defined for, so
   * a bot is only advanced once a whole second of race time has passed. The
   * carry is kept on the room rather than the bot so every bot in the room
   * steps on the same tick — otherwise their bursts and pauses would drift out
   * of phase and the field would look synchronised in a way real racers are not.
   */
  if (elapsedMs < room.botCarryMs + BOT_STEP_MS) return;
  room.botCarryMs += BOT_STEP_MS;

  /*
   * The time reported alongside the step is the end of the interval just
   * simulated, not `elapsedMs`.
   *
   * This matters: the first tick lands ~60ms after the start, and applying a
   * full second of typing against 60ms of elapsed time reads as several hundred
   * WPM. That trips the shared anti-cheat ceiling and the bot is then rejected
   * on every subsequent report, so it silently stops moving. Charging the step
   * to the interval it represents keeps measured speed equal to simulated speed.
   */
  const creditedMs = room.botCarryMs;

  for (const [id, bot] of room.bots) {
    const player = room.players.get(id);
    if (!player) continue;

    if (bot.finished) {
      if (!player.finishedReported) applyFinish(room, player, now);
      continue;
    }

    stepBot(bot, BOT_STEP_MS, creditedMs, totalChars, random);

    const verdict = applyProgress(
      room,
      player,
      {
        typedChars: bot.typedChars,
        correctChars: bot.correctChars,
        position: bot.correctChars,
        errors: bot.errors,
        backspaces: 0,
      },
      now,
    );

    /*
     * A rejected report is not fatal: it means the bot tripped a limit, which
     * would be a bug in the simulation rather than an attack. Dropping the step
     * is the safe response — the bot simply types nothing for that second rather
     * than being allowed to exceed the ceiling.
     */
    if (!verdict.ok) continue;

    if (bot.finished && bot.correctChars >= totalChars) {
      applyFinish(room, player, now);
    }

    // Queue for the next batched broadcast, exactly as a human's report is.
    room.pendingProgress.set(player.id, {
      id: player.id,
      nickname: player.nickname,
      skin: player.skin,
      isBot: true,
      progress: player.progress.progress,
      wpm: player.progress.wpm,
      accuracy: player.progress.accuracy,
      errors: player.progress.errors,
      finished: player.progress.finished,
      connected: true,
    });
  }
}

/**
 * Removes every bot from a room.
 *
 * Used when a human joins a matchmaking room: a bot must never occupy a seat a
 * person was waiting for, and "random players" mode specifically promises the
 * player a real opponent if one is available.
 */
export function clearBots(room) {
  let removed = 0;
  for (const id of room.bots.keys()) {
    if (!room.players.delete(id)) continue;
    room.pendingProgress.delete(id);
    removed += 1;
  }
  room.bots.clear();
  return removed;
}

/** Number of human racers, i.e. seats not taken by a bot. */
export function humanCount(room) {
  let n = 0;
  for (const p of room.players.values()) if (!p.isBot) n += 1;
  return n;
}

/** Skins currently held by bots, for the free-skin allocator. */
export function botSkins(room) {
  return [...room.bots.keys()].map((id) => room.players.get(id)?.skin).filter(Boolean);
}

export { CAR_SKIN_IDS };
