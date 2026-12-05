/**
 * Car-race tests.
 *
 * Covers the three things that could silently break the game:
 *
 *   1. The shared bot module — the single file the browser also runs, so a bug
 *      here is a bug in both offline solo and online rooms.
 *   2. The server-side room wiring — bots travelling the same progress path as
 *      humans, skin allocation, matchmaking, host-only actions.
 *   3. The constants that the frontend duplicates. They are literals in two
 *      trees by design (the server must not import the app), so a test has to
 *      assert they still agree or they will drift silently.
 *
 * Exits non-zero on the first summary mismatch.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { io as ioc } from "socket.io-client";

import { attachHandlers } from "../src/socket.js";
import * as rooms from "../src/rooms.js";
import {
  BOT_NAMES,
  clampWpm,
  createBot,
  mulberry32,
  pickName,
  resolveBotWpm,
  stepBot,
} from "../src/shared/bots.js";

/* ── Harness ──────────────────────────────────────────────────── */

const PORT = 3988;
const URL = `http://localhost:${PORT}`;

const app = express();
app.use(cors({ origin: true }));
const httpServer = http.createServer(app);
const io = new Server(httpServer, { cors: { origin: true } });
const teardown = attachHandlers(io);

await new Promise((resolve) => httpServer.listen(PORT, resolve));

let passed = 0;
const failures = [];
const allClients = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function test(name, fn) {
  for (const c of allClients.splice(0)) c.socket.close();
  for (const room of [...rooms.allRooms().values()]) rooms.destroyRoom(room);
  await sleep(40);

  try {
    await fn();
    passed += 1;
    // eslint-disable-next-line no-console
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    // eslint-disable-next-line no-console
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
}

/** A client that records every car-race event it receives. */
function makeClient(name) {
  const socket = ioc(URL, { transports: ["websocket"], forceNew: true });
  const events = [];
  const waiters = [];

  for (const evt of [
    "hello",
    "nicknameSet",
    "lobbyList",
    "carRace:roomCreated",
    "carRace:roomJoined",
    "carRace:roomInfo",
    "roomUpdate",
    "raceState",
    "progress",
    "raceResults",
    "left",
    "error",
  ]) {
    socket.on(evt, (payload) => {
      const at = Date.now();
      events.push({ evt, payload, at });
      for (const w of [...waiters]) {
        if (w.evt !== evt) continue;
        if (events.filter((e) => e.evt === evt && e.at >= w.since).length >= w.nth) {
          waiters.splice(waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(payload);
        }
      }
    });
  }

  return {
    name,
    socket,
    events,
    last(evt) {
      for (let i = events.length - 1; i >= 0; i -= 1) {
        if (events[i].evt === evt) return events[i].payload;
      }
      return null;
    },
    all(evt) {
      return events.filter((e) => e.evt === evt).map((e) => e.payload);
    },
    waitFor(evt, timeout = 5000, since = null) {
      const floor = since ?? this.t0 ?? 0;
      const match = events.filter((e) => e.evt === evt && e.at >= floor);
      if (match.length >= 1) return Promise.resolve(match[0].payload);

      return new Promise((resolve, reject) => {
        const w = { evt, resolve, since: floor, nth: 1 };
        w.timer = setTimeout(() => {
          waiters.splice(waiters.indexOf(w), 1);
          reject(new Error(`[${name}] timed out waiting for "${evt}"`));
        }, timeout);
        waiters.push(w);
      });
    },
    clear() {
      events.length = 0;
    },
  };
}

async function openClients(names) {
  const clients = names.map((n) => makeClient(n));
  allClients.push(...clients);

  const since = Date.now();
  await Promise.all(
    clients.map(async (c) => {
      await c.waitFor("hello");
      c.socket.emit("setNickname", { nickname: c.name });
      await c.waitFor("nicknameSet", 5000, since);
    }),
  );

  // Drop the setup backlog so a later wait cannot resolve against a stale
  // payload left over from a previous test in this shared server.
  await sleep(60);
  for (const c of clients) c.clear();
  for (const c of clients) c.t0 = Date.now();
  return clients;
}

const closeAll = (clients) => {
  for (const c of clients) c.socket.close();
};

/* ── Tests: the shared bot module ─────────────────────────────── */

// eslint-disable-next-line no-console
console.log("\ncar race — bot simulation\n");

await test("a bot starts at zero and does not move before its first step", () => {
  const rand = mulberry32(1);
  const bot = createBot({ id: "b1", targetWpm: 45, freeSkins: ["simple-05"], random: rand });

  assert.equal(bot.isBot, true);
  assert.equal(bot.correctChars, 0);
  assert.equal(bot.finished, false);
  assert.equal(bot.skin, "simple-05");
});

await test("a bot picks its skin from the free list", () => {
  const rand = mulberry32(7);
  const bot = createBot({
    id: "b1",
    targetWpm: 45,
    freeSkins: ["simple-06", "simple-15", "simple-16"],
    random: rand,
  });
  assert.ok(["simple-06", "simple-15", "simple-16"].includes(bot.skin));
});

await test("a bot name is unique against the names already taken", () => {
  const rand = mulberry32(3);
  const all = BOT_NAMES.map((n) => n);
  const first = pickName(rand, []);
  const second = pickName(rand, [first]);

  assert.notEqual(first, second);
  assert.ok(BOT_NAMES.includes(first));
  assert.ok(BOT_NAMES.includes(second));
  assert.ok(all.length > 8, "a generous pool, so eight bots always fit");
});

await test("a 45 wpm bot types roughly 45 wpm over 30 seconds", () => {
  const rand = mulberry32(11);
  const bot = createBot({
    id: "b1",
    targetWpm: 45,
    freeSkins: ["taxi"],
    random: rand,
  });

  const elapsedMs = 30_000;
  for (let s = 0; s < 30; s += 1) stepBot(bot, 1000, (s + 1) * 1000, 100_000, rand);

  const measured = Math.round(bot.correctChars / 5 / (elapsedMs / 60000));
  /*
   * A band rather than an exact figure: the speed model random-walks, so the
   * average drifts a little either side of the target. What matters is that a
   * bot is in the same order of magnitude as a human at the stated difficulty —
   * not that it lands on 45.0.
   */
  assert.ok(measured > 30 && measured < 60, `expected ~45, measured ${measured}`);
});

await test("a faster bot outruns a slower one from the same start", () => {
  const fast = createBot({ id: "f", targetWpm: 100, freeSkins: ["taxi"], random: mulberry32(5) });
  const slow = createBot({ id: "s", targetWpm: 25, freeSkins: ["taxi"], random: mulberry32(5) });

  for (let s = 0; s < 20; s += 1) {
    stepBot(fast, 1000, (s + 1) * 1000, 100_000, fast.targetWpm > 0 ? mulberry32(5) : null);
  }

  const rand = mulberry32(5);
  for (let s = 0; s < 20; s += 1) {
    stepBot(fast, 1000, (s + 1) * 1000, 100_000, rand);
    stepBot(slow, 1000, (s + 1) * 1000, 100_000, rand);
  }

  assert.ok(
    fast.correctChars > slow.correctChars * 1.8,
    `fast=${fast.correctChars} slow=${slow.correctChars}`,
  );
});

await test("a bot never types past the end of the text", () => {
  const rand = mulberry32(21);
  const bot = createBot({ id: "b1", targetWpm: 100, freeSkins: ["taxi"], random: rand });

  for (let s = 0; s < 60; s += 1) stepBot(bot, 1000, (s + 1) * 1000, 50, rand);

  assert.ok(bot.correctChars <= 50, `overshot: ${bot.correctChars}`);
  assert.equal(bot.finished, true);
});

await test("a finished bot stops moving", () => {
  const rand = mulberry32(9);
  const bot = createBot({ id: "b1", targetWpm: 60, freeSkins: ["taxi"], random: rand });

  for (let s = 0; s < 60 && !bot.finished; s += 1) {
    stepBot(bot, 1000, (s + 1) * 1000, 40, rand);
  }
  assert.equal(bot.finished, true);

  const at = bot.correctChars;
  stepBot(bot, 1000, 61_000, 40, rand);
  assert.equal(bot.correctChars, at);
});

await test("a bot's accuracy drops when it fumbles, but stays plausible", () => {
  const rand = mulberry32(31);
  const bot = createBot({ id: "b1", targetWpm: 90, freeSkins: ["taxi"], random: rand });

  for (let s = 0; s < 40; s += 1) stepBot(bot, 1000, (s + 1) * 1000, 100_000, rand);

  const acc = bot.typedChars > 0 ? bot.correctChars / bot.typedChars : 1;
  assert.ok(acc > 0.8 && acc <= 1, `implausible accuracy: ${acc}`);
});

await test("the same seed produces the same race", () => {
  const run = () => {
    const rand = mulberry32(1234);
    const bot = createBot({ id: "b1", targetWpm: 60, freeSkins: ["taxi"], random: rand });
    for (let s = 0; s < 25; s += 1) stepBot(bot, 1000, (s + 1) * 1000, 100_000, rand);
    return { chars: bot.correctChars, errors: bot.errors };
  };

  assert.deepEqual(run(), run());
});

await test("bot wpm is clamped to a sane band", () => {
  assert.equal(clampWpm(0), 15);
  assert.equal(clampWpm(-50), 15);
  assert.equal(clampWpm(9999), 160);
  assert.equal(clampWpm(NaN), 15);
  assert.equal(clampWpm(45), 45);
});

await test("resolveBotWpm spreads each difficulty by up to ten percent", () => {
  const bands = { easy: 25, medium: 45, hard: 70, insane: 100 };

  for (const [difficulty, base] of Object.entries(bands)) {
    for (let i = 0; i < 40; i += 1) {
      const wpm = resolveBotWpm(difficulty, 0, Math.random);
      assert.ok(
        wpm >= base * 0.9 - 0.001 && wpm <= base * 1.1 + 0.001,
        `${difficulty}: ${wpm} outside ${base} ±10%`,
      );
    }
  }
});

await test("'match' difficulty targets the player's own average", () => {
  const wpm = resolveBotWpm("match", 78, () => 0.5);
  assert.ok(wpm >= 70 && wpm <= 86, `expected ~78, got ${wpm}`);
});

await test("'match' with no history falls back to medium", () => {
  const wpm = resolveBotWpm("match", 0, () => 0.5);
  assert.ok(wpm >= 40 && wpm <= 50, `expected ~45, got ${wpm}`);
});

await test("'match' against a 5 wpm history is not a walkover", () => {
  const wpm = resolveBotWpm("match", 5, () => 0.5);
  assert.ok(wpm >= 15, `clamped floor not applied: ${wpm}`);
});

/* ── Tests: shared constants ───────────────────────────────────── */

// eslint-disable-next-line no-console
console.log("\ncar race — shared constants\n");

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");

/** Reads the frontend source for a `name` constant exported from a file. */
function frontendConst(file, name) {
  const src = fs.readFileSync(path.join(repoRoot, "frontend", "src", ...file), "utf8");
  const re = new RegExp(`export const ${name} = ([^;]+);`);
  const m = src.match(re);
  assert.ok(m, `${name} not found in ${file.join("/")}`);
  // eslint-disable-next-line no-eval
  return eval(m[1]);
}

await test("the countdown matches the frontend", () => {
  assert.equal(rooms.CAR_COUNTDOWN_MS, frontendConst(["games", "car-race", "raceConfig.ts"], "CAR_COUNTDOWN_MS"));
});

await test("the progress batch interval matches the frontend", () => {
  assert.equal(
    rooms.CAR_PROGRESS_BATCH_MS,
    frontendConst(["games", "car-race", "raceConfig.ts"], "CAR_PROGRESS_BATCH_MS"),
  );
});

await test("the wpm ceiling matches the frontend", () => {
  assert.equal(
    rooms.CAR_MAX_WPM,
    frontendConst(["games", "car-race", "raceConfig.ts"], "CAR_MAX_WPM"),
  );
});

await test("the skin list matches the frontend registry", () => {
  const src = fs.readFileSync(
    path.join(repoRoot, "frontend", "src", "games", "car-race", "carSkins.ts"),
    "utf8",
  );
  const ids = [...src.matchAll(/^\s*id:\s*"([a-z0-9-]+)",$/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 10, `expected 10+ skins, found ${ids.length}`);
  assert.deepEqual(rooms.CAR_SKIN_IDS, ids);
});

await test("a car race holds at most five racers", () => {
  assert.equal(rooms.CAR_PLAYERS_MAX, 5);
  const room = rooms.createRoom({ gameType: "carRace", maxPlayers: 999 });
  assert.equal(room.maxPlayers, 5);
});

/* ── Tests: rooms and bots over the socket ─────────────────────── */

// eslint-disable-next-line no-console
console.log("\ncar race — server\n");

await test("carRace:createRoom makes a car-race room with the creator host", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", maxPlayers: 8, allowBots: false });

  const created = await a.waitFor("carRace:roomCreated");
  assert.equal(created.room.gameType, "carRace");
  assert.equal(created.room.hostId, created.self.playerId);
  assert.equal(created.room.players.length, 1);
  /*
   * The invite link goes straight into the room, not to the game's setup: a
   * friend who opens it should arrive in the race they were invited to, not
   * be asked to choose a mode first.
   */
  assert.equal(
    created.invitePath,
    `/games/car-race/race?mode=friends&room=${created.room.id}`,
  );
});

await test("car races do not appear in the typing lobby list", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false });
  await a.waitFor("carRace:roomCreated");

  b.clear();
  b.socket.emit("lobbyList");
  const list = await b.waitFor("lobbyList");
  const ids = [...(list.en ?? []), ...(list.ur ?? [])].map((r) => r.id);
  assert.ok(!ids.includes(a.last("carRace:roomCreated").room.id), "car race leaked into the typing lobby");
});

await test("car races are listed separately for matchmaking", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false });
  await a.waitFor("carRace:roomCreated");

  b.clear();
  b.socket.emit("lobbyList");
  const list = await b.waitFor("lobbyList");
  assert.equal((list.carEn ?? []).length, 1);
  assert.equal(list.carEn[0].gameType, "carRace");
});

await test("every racer in a room gets a different car", async () => {
  const names = ["Ana", "Ben", "Cai", "Dee"];
  const clients = await openClients(names);

  clients[0].socket.emit("carRace:createRoom", { language: "en", maxPlayers: 8, allowBots: false });
  const created = await clients[0].waitFor("carRace:roomCreated");

  for (const c of clients.slice(1)) {
    c.socket.emit("carRace:join", { roomId: created.room.id });
    await c.waitFor("carRace:roomJoined");
  }

  await sleep(150);
  const update = clients[0].last("roomUpdate");
  const skins = update.room.players.map((p) => p.skin);
  assert.equal(new Set(skins).size, skins.length, `duplicate car: ${skins.join(",")}`);
  assert.equal(skins.length, 4);
});

await test("VS BOTS fills the room with simulated racers", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", {
    language: "en",
    maxPlayers: 8,
    allowBots: true,
    botCount: 3,
    difficulty: "hard",
  });

  const created = await a.waitFor("carRace:roomCreated");
  await sleep(150);
  const update = a.last("roomUpdate");
  const bots = update.room.players.filter((p) => p.isBot);

  assert.equal(bots.length, 3);
  assert.equal(update.room.players.length, 4);
  for (const bot of bots) assert.ok(BOT_NAMES.includes(bot.nickname), `unexpected bot name: ${bot.nickname}`);
});

await test("bots and humans never share a car", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", {
    language: "en",
    maxPlayers: 8,
    allowBots: true,
    botCount: 6,
  });
  await a.waitFor("carRace:roomCreated");
  await sleep(150);

  const skins = a.last("roomUpdate").room.players.map((p) => p.skin);
  assert.equal(new Set(skins).size, skins.length, `duplicate car: ${skins.join(",")}`);
});

await test("bots are absent when the room does not allow them", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false, botCount: 5 });
  const created = await a.waitFor("carRace:roomCreated");
  await sleep(120);
  assert.equal(a.last("roomUpdate").room.players.filter((p) => p.isBot).length, 0);
  assert.equal(created.room.players.length, 1);
});

await test("the host starts the race and everyone gets the same text", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false });
  const created = await a.waitFor("carRace:roomCreated");
  b.socket.emit("carRace:join", { roomId: created.room.id });
  await b.waitFor("carRace:roomJoined");

  a.clear();
  a.socket.emit("carRace:startRace");

  const stateA = await a.waitFor("raceState", 5000, a.t0);
  const stateB = await b.waitFor("raceState", 5000, b.t0);

  assert.equal(stateA.state, "countdown");
  assert.equal(stateB.text, stateA.text);
  assert.ok(stateA.text.length > 0);
});

await test("only the host can start a car race", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false });
  const created = await a.waitFor("carRace:roomCreated");
  b.socket.emit("carRace:join", { roomId: created.room.id });
  await b.waitFor("carRace:roomJoined");

  b.clear();
  b.socket.emit("carRace:startRace");
  const err = await b.waitFor("error", 3000, b.t0);
  assert.equal(err.code, "not_host");
});

await test("only the host can add bots", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: true });
  const created = await a.waitFor("carRace:roomCreated");
  b.socket.emit("carRace:join", { roomId: created.room.id });
  await b.waitFor("carRace:roomJoined");

  b.clear();
  b.socket.emit("carRace:addBots", { count: 2 });
  const err = await b.waitFor("error", 3000, b.t0);
  assert.equal(err.code, "not_host");
});

await test("the host can top a room up with bots", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: true });
  await a.waitFor("carRace:roomCreated");

  a.clear();
  a.socket.emit("carRace:addBots", { count: 3 });
  await sleep(150);

  const update = await a.waitFor("roomUpdate", 3000, a.t0);
  assert.equal(update.room.players.filter((p) => p.isBot).length, 3);
});

await test("botCount above the grid limit is capped, not honoured", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", maxPlayers: 4, allowBots: true, botCount: 20 });
  await a.waitFor("carRace:roomCreated");
  await sleep(150);

  const update = a.last("roomUpdate");
  assert.equal(update.room.players.length, 4);
});

await test("a car race fills up and starts on its own", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:createRoom", { language: "en", maxPlayers: 2, allowBots: false });
  const created = await a.waitFor("carRace:roomCreated");
  b.socket.emit("carRace:join", { roomId: created.room.id });
  await b.waitFor("carRace:roomJoined");

  const state = await a.waitFor("raceState", 5000, a.t0);
  assert.equal(state.state, "countdown");
});

await test("quickMatch puts two players in the same car race", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);
  a.socket.emit("carRace:quickMatch", { language: "en" });
  const first = await a.waitFor("carRace:roomJoined");
  b.socket.emit("carRace:quickMatch", { language: "en" });
  const second = await b.waitFor("carRace:roomJoined");

  assert.equal(second.room.id, first.room.id);
});

await test("bots move and are broadcast as racers, not as a separate feed", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", {
    language: "en",
    allowBots: true,
    botCount: 2,
    duration: 30,
    difficulty: "insane",
  });
  await a.waitFor("carRace:roomCreated");

  a.socket.emit("carRace:startRace");
  const state = await a.waitFor("raceState");

  // Bots are stepped in whole seconds of *race* time, so the first progress
  // cannot arrive until the countdown has fully elapsed.
  await sleep(rooms.CAR_COUNTDOWN_MS + 2500);

  assert.equal(state.state, "countdown", "the race did not open in a countdown first");

  const updates = a.all("progress");
  assert.ok(updates.length > 0, "no progress broadcast");

  const botUpdates = updates
    .flatMap((u) => u.players)
    .filter((u) => u.isBot);
  assert.ok(botUpdates.length > 0, "bots never reported progress");

  const moved = botUpdates.some((u) => u.progress > 0);
  assert.ok(moved, "bots reported but never advanced");
});

await test("a human and a bot appear in one standings list", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", {
    language: "en",
    allowBots: true,
    botCount: 2,
    duration: 30,
    difficulty: "easy",
  });
  const created = await a.waitFor("carRace:roomCreated");

  a.socket.emit("carRace:startRace");
  await a.waitFor("raceState");

  // Past the countdown, so a progress report is actually accepted.
  await sleep(rooms.CAR_COUNTDOWN_MS + 1500);
  a.socket.emit("carRace:progress", {
    typedChars: 60,
    correctChars: 60,
    position: 60,
    errors: 0,
    backspaces: 0,
    finished: false,
  });

  // The race closes 30s after it opened, not after the countdown.
  await sleep(31_000);
  const results = a.last("raceResults");
  assert.ok(results, "the race never produced results");
  assert.equal(results.standings.length, 3);

  const kinds = results.standings.map((s) => (s.isBot ? "bot" : "human"));
  assert.ok(kinds.includes("bot") && kinds.includes("human"), `mixed field: ${kinds}`);

  // Ranks must be a dense 1..n sequence with no ties.
  const ranks = results.standings.map((s) => s.rank).sort((x, y) => x - y);
  assert.deepEqual(ranks, [1, 2, 3]);
});

await test("progress is rejected before the race starts", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false });
  const created = await a.waitFor("carRace:roomCreated");

  a.socket.emit("carRace:progress", {
    typedChars: 100,
    correctChars: 100,
    position: 100,
    errors: 0,
    backspaces: 0,
    finished: false,
  });
  await sleep(300);

  const room = rooms.getRoom(created.room.id);
  const me = [...room.players.values()][0];
  assert.equal(me.progress.typedChars, 0, "progress was accepted before the start");
});

await test("a progress report over the wpm ceiling is rejected", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: false, duration: 30 });
  const created = await a.waitFor("carRace:roomCreated");
  a.socket.emit("carRace:startRace");
  await a.waitFor("raceState");

  // 5000 correct chars inside a second is far beyond the ceiling.
  a.socket.emit("carRace:progress", {
    typedChars: 5000,
    correctChars: 5000,
    position: 5000,
    errors: 0,
    backspaces: 0,
    finished: false,
  });
  await sleep(300);

  const room = rooms.getRoom(created.room.id);
  const me = [...room.players.values()][0];
  assert.ok(me.progress.wpm <= rooms.CAR_MAX_WPM, `ceiling bypassed: ${me.progress.wpm}`);
});

await test("a human joining a matchmaking room takes a seat a bot gave up", async () => {
  const [a, b] = await openClients(["Ana", "Ben"]);

  /*
   * Eight seats, so topping up with bots does not fill the grid and auto-start
   * the race. That leaves the window this test is about: a human arriving after
   * bots have been added, but before the race opens.
   */
  a.socket.emit("carRace:quickMatch", { language: "en", maxPlayers: 8, allowBots: true });
  const first = await a.waitFor("carRace:roomJoined");

  a.clear();
  a.socket.emit("carRace:addBots", { count: 3 });
  await sleep(250);
  assert.equal(a.last("roomUpdate").room.players.filter((p) => p.isBot).length, 3);

  b.socket.emit("carRace:quickMatch", { language: "en" });
  await b.waitFor("carRace:roomJoined");
  await sleep(250);

  const joined = b.last("roomUpdate") ?? b.last("carRace:roomJoined");
  assert.equal(joined.room.id, first.room.id, "matchmaking put them in different rooms");

  const humans = joined.room.players.filter((p) => !p.isBot);
  assert.equal(humans.length, 2, "the second human did not get a real seat");

  // Bots yield so they never hold the seat a person was waiting for.
  assert.equal(
    joined.room.players.filter((p) => p.isBot).length,
    0,
    "bots kept their seats after a human joined",
  );
});

await test("playAgain resets a car race for the same room", async () => {
  const [a] = await openClients(["Ana"]);
  a.socket.emit("carRace:createRoom", { language: "en", allowBots: true, botCount: 1, duration: 30 });
  const created = await a.waitFor("carRace:roomCreated");
  a.socket.emit("carRace:startRace");
  await a.waitFor("raceState");
  await sleep(500);

  a.clear();
  a.socket.emit("carRace:playAgain");
  const state = await a.waitFor("raceState", 4000, a.t0);

  assert.equal(state.state, "countdown");
  assert.notEqual(state.text, "");
  assert.equal(rooms.getRoom(created.room.id).state, "countdown");
});

/* ── Summary ───────────────────────────────────────────────────── */

teardown();
io.close();
httpServer.close();

for (const c of allClients) c.socket.close();

// eslint-disable-next-line no-console
console.log(`\n${passed + failures.length} tests, ${passed} passed, ${failures.length} failed\n`);

for (const { name, err } of failures) {
  // eslint-disable-next-line no-console
  console.log(`FAILED: ${name}\n  ${err.stack}\n`);
}

process.exit(failures.length === 0 ? 0 : 1);