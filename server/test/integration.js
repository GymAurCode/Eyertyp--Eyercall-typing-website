/**
 * End-to-end server test.
 *
 * Runs a real Socket.IO server and drives real client sockets, so the race
 * state machine, the batched progress broadcast and the anti-cheat gates are
 * exercised as players would hit them. Exits non-zero on the first failure.
 */

import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { io as ioc } from "socket.io-client";

import { attachHandlers } from "../src/socket.js";
import * as rooms from "../src/rooms.js";

/* ── Harness ──────────────────────────────────────────────────── */

const PORT = 3987;
const URL = `http://localhost:${PORT}`;

const app = express();
app.use(cors({ origin: true }));
const httpServer = http.createServer(app);
const io = new Server(httpServer, { cors: { origin: true } });
const teardown = attachHandlers(io);

await new Promise((resolve) => httpServer.listen(PORT, resolve));

let passed = 0;
const failures = [];

/** Every client opened, so they can be closed between tests. */
const allClients = [];

async function test(name, fn) {
  // Close any client left behind by a previous test before clearing state.
  // A socket that is still connected would otherwise keep occupying a slot in a
  // room the next test is about to assert on.
  closeAll(allClients.splice(0));
  resetRegistry();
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

/** A client that records every event it receives. */
function makeClient(name) {
  const socket = ioc(URL, { transports: ["websocket"], forceNew: true });
  const events = [];
  const waiters = [];

  for (const evt of [
    "hello",
    "nicknameSet",
    "lobbyList",
    "roomCreated",
    "roomJoined",
    "roomUpdate",
    "raceState",
    "progress",
    "raceResults",
    "playerDisconnected",
    "hostChanged",
    "left",
    "kicked",
    "error",
  ]) {
    socket.on(evt, (payload) => {
      const at = Date.now();
      events.push({ evt, payload, at });
      for (const w of [...waiters]) {
        if (w.evt !== evt) continue;
        // Count this occurrence against the waiter's own floor.
        const seen = events.filter((e) => e.evt === evt && e.at >= w.since).length;
        if (seen >= w.nth) {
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
    /**
     * Waits for an event, resolving with every occurrence from the floor onward.
     *
     * `waitForNth` is used where a test needs the *nth* instance — several of
     * these events fire more than once per interaction, so taking the first
     * match silently asserted against an earlier payload.
     */
    waitFor(evt, timeout = 4000, since = null) {
      return this.waitForNth(evt, 1, timeout, since);
    },

    /**
     * Resolves with the `nth` matching event (1-based).
     *
     * Buffered events after the floor are counted, so a caller that cleared the
     * buffer and then asked for the 2nd update gets the 2nd, not the 1st.
     */
    waitForNth(evt, nth = 1, timeout = 4000, since = null) {
      const floor = since ?? this.t0 ?? 0;

      const matches = events.filter((e) => e.evt === evt && e.at >= floor);
      if (matches.length >= nth) {
        // `nth` is relative to this call's floor, so index the filtered list.
        return Promise.resolve(matches[nth - 1].payload);
      }

      return new Promise((resolve, reject) => {
        const w = { evt, resolve, nth, since: floor };
        w.timer = setTimeout(() => {
          waiters.splice(waiters.indexOf(w), 1);
          reject(new Error(`[${name}] timed out waiting for "${evt}" #${nth}`));
        }, timeout);
        waiters.push(w);
      });
    },
    clear() {
      events.length = 0;
    },
    close() {
      socket.close();
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Clears every room between tests.
 *
 * Rooms are module-level and live for the whole process, so without this a room
 * left over from an earlier test would satisfy the next test's Quick Join and
 * the player counts would be off by whoever was still in it.
 */
function resetRegistry() {
  for (const room of [...rooms.allRooms().values()]) {
    rooms.destroyRoom(room);
  }
}

/**
 * Opens clients, each with a nickname set and connected.
 *
 * `waitFor` searches events already received, so a late event from a previous
 * test in the same file would otherwise satisfy the wait and return stale data.
 * Events are timestamped and only recent ones are reused.
 */
async function openClients(specs) {
  const clients = specs.map((s) => makeClient(s.name));
  allClients.push(...clients);
  const since = Date.now();
  await Promise.all(
    clients.map(async (c) => {
      await c.waitFor("hello");
      c.socket.emit("setNickname", { nickname: c.name });
      await c.waitFor("nicknameSet", 4000, since);
    }),
  );

  /*
   * Drop everything recorded during setup.
   *
   * `lobbyList` is broadcast on connect, so by the time setup finishes each
   * client has a backlog that includes room events from a previous test's
   * leftovers. Without this, `waitFor("roomUpdate")` can resolve against a
   * stale payload and assert against the wrong room. Timestamps alone are not
   * enough because the whole file shares one server.
   */
  await sleep(60);
  for (const c of clients) c.clear();
  // Floor is set *before* the clear, so the two agree: any event arriving after
  // this instant is kept, everything already buffered is discarded.
  for (const c of clients) c.t0 = Date.now();
  return clients;
}

function closeAll(clients) {
  for (const c of clients) c.close();
}

/* ── Tests ────────────────────────────────────────────────────── */

// eslint-disable-next-line no-console
console.log("\nserver integration\n");

await test("a client can set a nickname", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  // openClients clears its buffer, so ask the server again.
  a.socket.emit("setNickname", { nickname: "Ana" });
  const ack = await a.waitFor("nicknameSet");
  assert.equal(ack.nickname, "Ana");
  closeAll([a]);
});

await test("createRoom makes the creator host and assigns a 6-char id", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("createRoom", { roomName: "Test Room", language: "en" });
  const created = await a.waitFor("roomCreated");

  assert.equal(created.room.name, "Test Room");
  assert.equal(created.room.hostId, created.self.playerId);
  assert.equal(created.room.players.length, 1);
  assert.match(created.room.id, /^[ABCDEFGHJKMNPQRTUVWXY34679]{6}$/);
  assert.equal(created.invitePath, `/multiplayer/room/${created.room.id}`);
  closeAll([a]);
});

await test("room ids avoid ambiguous characters", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  const seen = new Set();

  // Room creation is rate limited per connection, so this uses the generator
  // directly rather than burning 12 socket round trips.
  const { generateRoomId } = await import("../src/ids.js");
  const taken = new Set();
  for (let i = 0; i < 500; i += 1) {
    const id = generateRoomId((c) => taken.has(c));
    assert.match(id, /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/, `bad alphabet: ${id}`);
    assert.doesNotMatch(id, /[OILSBZ0125]/, `ambiguous glyph in ${id}`);
    assert.equal(taken.has(id), false, `duplicate room id: ${id}`);
    taken.add(id);
  }
  assert.equal(taken.size, 500, "all ids distinct");

  // And through the socket, for the payload shape.
  a.clear();
  const since = Date.now();
  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated", 4000, since);
  assert.doesNotMatch(created.room.id, /[OILSBZ0125]/);
  assert.match(created.room.id, /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/);

  closeAll([a]);
});

await test("second player joins by room id and both see each other", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  // Capacity for two so the join is the thing under test, not auto-start.
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Ben" });
  const joined = await b.waitFor("roomJoined");

  assert.equal(joined.room.id, created.room.id);
  assert.equal(joined.room.players.length, 2, "joined room player count");
  assert.notEqual(joined.self.playerId, created.self.playerId);

  /*
   * The host receives two roomUpdate broadcasts for one join: the first from
   * `finishJoin`, the second from the auto-start check once the room filled.
   * The assertion is about the post-join state, so it reads the update that
   * follows the join rather than whichever arrives first.
   */
  const update = await a.waitForNth("roomUpdate", 2);
  assert.equal(update.room.players.length, 2, "host roomUpdate player count");
  assert.equal(update.room.id, created.room.id);

  closeAll([a, b]);
});

await test("duplicate nicknames get a numeric suffix", async () => {
  const [a, b] = await openClients([{ name: "Same" }, { name: "Same" }]);
  // Capacity three, so the second arrival does not start the race and lock the
  // third out.
  a.socket.emit("createRoom", { maxPlayers: 3 });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Same" });
  const joined = await b.waitFor("roomJoined");

  assert.ok(joined?.self, "join should carry a self payload");
  // `self` is just the slot id + resume token; the nickname lives on the player
  // record, found by that id.
  const me = joined.room.players.find((p) => p.id === joined.self.playerId);
  assert.ok(me, "self should map to a player in the room");
  assert.equal(me.nickname, "Same2", "second Same is suffixed");
  assert.equal(joined.room.players.length, 2, "joined room player count");
  closeAll([a, b]);
});

await test("a third Same becomes Same3", async () => {
  const [a, b, c] = await openClients([
    { name: "Same" },
    { name: "Same" },
    { name: "Same" },
  ]);
  // Capacity for three, so the room stays joinable after the second arrival.
  a.socket.emit("createRoom", { maxPlayers: 5 });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Same" });
  await b.waitFor("roomJoined");

  c.clear();
  const since = Date.now();
  c.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Same" });
  const joinedC = await c.waitFor("roomJoined", 4000, since);

  const meC = joinedC.room.players.find((p) => p.id === joinedC.self.playerId);
  assert.ok(meC, "third player should be in the room");
  assert.equal(meC.nickname, "Same3", "third Same is suffixed");
  assert.equal(joinedC.room.players.length, 3);

  closeAll([a, b, c]);
});

await test("joining a full room fails with room_full", async () => {
  const clients = await openClients([
    { name: "Host" },
    { name: "P2" },
    { name: "P3" },
  ]);
  const [host, p2, p3] = clients;

  host.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await host.waitFor("roomCreated");

  p2.socket.emit("joinRoom", { roomId: created.room.id });
  await p2.waitFor("roomJoined");

  p3.socket.emit("joinRoom", { roomId: created.room.id });
  const err = await p3.waitFor("error");
  assert.equal(err.code, "room_full");

  closeAll(clients);
});

await test("joining an unknown room fails with not_found", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("joinRoom", { roomId: "ZZZZZZ" });
  const err = await a.waitFor("error");
  assert.equal(err.code, "not_found");
  closeAll([a]);
});

await test("a malformed room id is rejected before lookup", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("joinRoom", { roomId: "abc" });
  const err = await a.waitFor("error");
  assert.equal(err.code, "bad_room_id");
  closeAll([a]);
});

await test("a password-protected room rejects a wrong password", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { privacy: "id", password: "hunter2" });
  const created = await a.waitFor("roomCreated");
  assert.equal(created.hasPassword, true);

  b.socket.emit("joinRoom", { roomId: created.room.id, password: "wrong" });
  const err = await b.waitFor("error");
  assert.equal(err.code, "bad_password");

  b.clear();
  const since = Date.now();
  b.socket.emit("joinRoom", { roomId: created.room.id, password: "hunter2" });
  const joined = await b.waitFor("roomJoined", 4000, since);
  assert.equal(joined.room.id, created.room.id);
  assert.equal(joined.hasPassword, true, "the UI needs to show the lock state");

  closeAll([a, b]);
});

await test("the password is never sent to clients", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("createRoom", { privacy: "id", password: "hunter2" });
  await a.waitFor("roomCreated");

  const room = rooms.getRoom(a.last("roomCreated").room.id);
  assert.equal(room.passwordHash.startsWith("scrypt$"), true);
  assert.equal(room.passwordHash.includes("hunter2"), false);
  // Only a boolean reaches the client.
  assert.equal(JSON.stringify(a.last("roomCreated").room).includes("scrypt"), false);
  closeAll([a]);
});

await test("private rooms are hidden from the lobby list", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { privacy: "link" });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("lobbyList");
  const list = await b.waitFor("lobbyList");
  const ids = [...list.en, ...list.ur].map((r) => r.id);
  assert.equal(ids.includes(created.room.id), false);

  closeAll([a, b]);
});

await test("quickJoin joins an existing open public room of the same language", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("quickJoin", { language: "en" });
  const first = await a.waitFor("roomJoined");

  b.socket.emit("quickJoin", { language: "en" });
  const second = await b.waitFor("roomJoined");

  assert.equal(second.room.id, first.room.id);
  assert.equal(second.room.players.length, 2);
  closeAll([a, b]);
});

await test("quickJoin will not mix languages", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("quickJoin", { language: "en" });
  const first = await a.waitFor("roomJoined");

  b.socket.emit("quickJoin", { language: "ur" });
  const second = await b.waitFor("roomJoined");

  assert.notEqual(second.room.id, first.room.id);
  assert.equal(second.room.language, "ur");
  closeAll([a, b]);
});

await test("quickJoin creates a room when none is open", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("quickJoin", { language: "ur" });
  const joined = await a.waitFor("roomJoined");
  assert.equal(joined.room.language, "ur");
  assert.equal(joined.room.players.length, 1);
  closeAll([a]);
});

await test("the lobby list reports players, capacity and language", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { language: "ur", maxPlayers: 8 });
  const created = await a.waitFor("roomCreated");

  b.clear();
  const since = Date.now();
  b.socket.emit("lobbyList");
  const list = await b.waitFor("lobbyList", 4000, since);
  const summary = list.ur.find((r) => r.id === created.room.id);

  assert.ok(summary, "room should be listed under ur");
  assert.equal(summary.players, 1);
  assert.equal(summary.maxPlayers, 8);
  assert.equal(summary.state, "waiting");
  assert.equal(summary.language, "ur");
  assert.equal(typeof list.online, "number");

  closeAll([a, b]);
});

await test("a full room auto-starts a countdown with identical text", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  // maxPlayers 2 so filling the room is what triggers the start.
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");

  const raceA = await a.waitFor("raceState");
  const raceB = await b.waitFor("raceState");

  assert.equal(raceA.state, "countdown");
  assert.equal(raceA.text, raceB.text, "both clients must get the same text");
  assert.ok(raceA.text.length > 100, "text should be a full 75 words");
  assert.equal(raceA.startAt, raceB.startAt, "shared start timestamp");
  assert.equal(raceA.wordCount, 75);
  assert.equal(raceA.durationSeconds, 60);

  closeAll([a, b]);
});

await test("a room below capacity keeps waiting for more players", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 20 });
  const created = await a.waitFor("roomCreated");

  b.socket.emit("joinRoom", { roomId: created.room.id });
  const joined = await b.waitFor("roomJoined");

  // Two players in a 20-slot room must NOT start the race, or maxPlayers would
  // be meaningless and no one could ever join later.
  assert.equal(joined.room.state, "waiting");
  assert.equal(b.all("raceState").length, 0);

  closeAll([a, b]);
});

await test("the host can start early below capacity", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 20 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");

  a.clear();
  a.socket.emit("startRace");
  const race = await b.waitFor("raceState");

  assert.equal(race.state, "countdown");
  closeAll([a, b]);
});

await test("only the host can start the race", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState"); // auto-start already fired

  b.clear();
  b.socket.emit("startRace");
  const err = await b.waitFor("error");
  assert.equal(err.code, "not_host");
  closeAll([a, b]);
});

await test("progress is rejected before the countdown reaches zero", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  const player = [...room.players.values()].find((p) => p.socketId === b.socket.id);

  // Direct server call while the state is still COUNTDOWN.
  const verdict = rooms.applyProgress(
    room,
    player,
    { typedChars: 50, correctChars: 50, position: 50 },
    Date.now(),
  );
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "not_running");
  assert.equal(player.progress.progress, 0, "progress must not move");

  closeAll([a, b]);
});

await test("progress is accepted while running and broadcast in a batch", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Ben" });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  // Jump the room to RUNNING with the countdown already elapsed.
  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  room.startAt = Date.now() - 10_000;
  room.endAt = Date.now() + 50_000;

  a.clear();
  b.clear();

  // 20 rapid reports; the server must batch these, not emit 20 times.
  for (let i = 1; i <= 20; i += 1) {
    a.socket.emit("progress", {
      typedChars: i * 5,
      correctChars: i * 5,
      position: i * 5,
      errors: 0,
      backspaces: 0,
      wpm: 60,
    });
  }

  const progress = await b.waitFor("progress");
  const mine = progress.players.find((p) => p.nickname === "Ana");

  assert.ok(mine, "Ana should appear in the batch");
  assert.equal(mine.progress > 0, true);
  assert.equal(mine.rank, 1, "the only typer leads");

  await sleep(300);
  const batches = b.all("progress").length;
  assert.ok(batches <= 3, `expected batching, got ${batches} broadcasts`);

  closeAll(clients);
});

await test("progress above the WPM ceiling is rejected", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  room.startAt = Date.now() - 5_000;
  room.endAt = Date.now() + 55_000;

  const player = [...room.players.values()].find((p) => p.socketId === a.socket.id);
  // 3000 correct chars in 5s is ~3600 WPM.
  const verdict = rooms.applyProgress(
    room,
    player,
    { typedChars: 3000, correctChars: 3000, position: 3000 },
    Date.now(),
  );
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "wpm_ceiling");
  assert.equal(player.progress.progress, 0);

  closeAll([a, b]);
});

await test("progress going backwards is rejected", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  room.startAt = Date.now() - 10_000;

  const player = [...room.players.values()].find((p) => p.socketId === a.socket.id);
  rooms.applyProgress(room, player, { typedChars: 100, correctChars: 100, position: 100 }, Date.now());

  const back = rooms.applyProgress(
    room,
    player,
    { typedChars: 5, correctChars: 5, position: 5 },
    Date.now(),
  );
  assert.equal(back.ok, false);
  assert.equal(back.reason, "backwards");
  assert.equal(player.progress.position, 100, "position must not regress");

  closeAll([a, b]);
});

await test("malformed progress is rejected", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  room.startAt = Date.now() - 10_000;
  const player = [...room.players.values()].find((p) => p.socketId === a.socket.id);

  for (const bad of [
    { typedChars: NaN, correctChars: 1, position: 1 },
    { typedChars: -5, correctChars: -5, position: 0 },
    { typedChars: 10, correctChars: 20, position: 10 }, // correct > typed
    { typedChars: 10, correctChars: 10, position: -1 },
  ]) {
    const verdict = rooms.applyProgress(room, player, bad, Date.now());
    assert.equal(verdict.ok, false, `should reject ${JSON.stringify(bad)}`);
    assert.equal(verdict.reason, "malformed");
  }

  closeAll([a, b]);
});

await test("the race ends when a player finishes and ranks everyone", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { duration: 30, maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  // 20s elapsed, so these figures are a plausible human speed. The anti-cheat
  // ceiling would reject 400 correct characters in 5 seconds as ~950 wpm, and it
  // is right to.
  room.startAt = Date.now() - 20_000;
  room.endAt = Date.now() + 10_000;

  // Ana types a long way, Ben a little.
  b.socket.emit("progress", {
    typedChars: 20, correctChars: 20, position: 20, finished: false,
  });
  await sleep(150);

  b.clear();
  const since = Date.now();
  a.socket.emit("progress", {
    typedChars: 200, correctChars: 195, position: 200, finished: true,
  });

  // The finish is published on the batch after a short grace period, so this
  // waits rather than assuming an instant response.
  const results = await b.waitFor("raceResults", 5000, since);
  assert.equal(results.standings.length, 2);
  assert.equal(results.standings[0].nickname, "Ana", "the finisher wins");
  assert.equal(results.standings[0].rank, 1);
  assert.equal(results.standings[0].finished, true);
  assert.equal(results.standings[1].rank, 2);
  assert.ok(results.standings[0].finishTimeMs > 0);

  closeAll(clients);
});

await test("the race ends when the clock runs out", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  room.state = "running";
  room.startAt = Date.now() - 1_000;
  room.endAt = Date.now() + 200; // expires on the next 250ms tick

  const results = await b.waitFor("raceResults", 5000);
  assert.equal(results.standings.length, 2);
  assert.equal(results.standings.every((s) => s.finished === false), true);
  assert.equal(room.state, "finished");

  closeAll(clients);
});

await test("a disconnect keeps the player's slot for the grace period", async () => {
  const [a, b] = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");

  const room = rooms.getRoom(created.room.id);
  assert.equal(room.players.size, 2);

  b.close();
  await a.waitFor("playerDisconnected");

  // Slot is retained, marked grey.
  assert.equal(room.players.size, 2, "slot held during the grace window");
  const ben = [...room.players.values()].find((p) => p.nickname === "Ben");
  assert.equal(ben.connected, false);

  closeAll([a]);
});

await test("a reconnecting player reclaims their own slot", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  const joined = await b.waitFor("roomJoined");
  const benPlayerId = joined.self.playerId;
  const benToken = joined.self.resumeToken;

  b.close();
  await a.waitFor("playerDisconnected");

  // A brand new socket, same resume token.
  const b2 = makeClient("Ben");
  await b2.waitFor("hello");
  b2.socket.emit("joinRoom", {
    roomId: created.room.id,
    nickname: "Ben",
    resumeToken: benToken,
  });
  const rejoined = await b2.waitFor("roomJoined");

  assert.equal(rejoined.self.playerId, benPlayerId, "same slot id");
  assert.equal(rejoined.resumed, true);
  assert.equal(rejoined.room.players.length, 2, "no duplicate slot");

  closeAll([a, b2]);
});

await test("the host leaving promotes the next connected player", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");

  const room = rooms.getRoom(created.room.id);
  const anaId = created.self.playerId;
  assert.equal(room.hostId, anaId, "Ana created the room, so Ana hosts");

  // Explicit leave, which releases the slot immediately.
  a.socket.emit("leaveRoom");
  await b.waitFor("hostChanged");

  assert.equal(room.players.size, 1);
  const remaining = [...room.players.values()][0];
  assert.equal(remaining.nickname, "Ben");
  assert.equal(remaining.isHost, true, "Ben is promoted");
  assert.equal(room.hostId, remaining.id);

  closeAll([b]);
});

await test("an empty room is destroyed rather than left as a ghost", async () => {
  const [a] = await openClients([{ name: "Ana" }]);
  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated");
  const id = created.room.id;
  assert.ok(rooms.getRoom(id));

  a.socket.emit("leaveRoom");
  await a.waitFor("left");

  assert.equal(rooms.getRoom(id), null, "room should be gone");
  closeAll([a]);
});

await test("a kicked player is removed", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", {});
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  const joined = await b.waitFor("roomJoined");

  a.socket.emit("kickPlayer", { playerId: joined.self.playerId });
  await b.waitFor("kicked");

  const room = rooms.getRoom(created.room.id);
  assert.equal(room.players.size, 1);

  closeAll([a, b]);
});

await test("room creation is rate limited per connection", async () => {
  const [a] = await openClients([{ name: "Ana" }]);

  // The limiter allows 5 per minute; the 6th create must be refused.
  for (let i = 0; i < 5; i += 1) {
    a.clear();
    a.socket.emit("createRoom", {});
    await a.waitFor("roomCreated");
    a.socket.emit("leaveRoom");
    await a.waitFor("left");
  }

  a.clear();
  a.socket.emit("createRoom", {});
  const err = await a.waitFor("error");
  assert.equal(err.code, "rate_limited");

  closeAll([a]);
});

await test("one connection cannot be in two rooms at once", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", {});
  await a.waitFor("roomCreated");
  b.socket.emit("createRoom", {});
  await b.waitFor("roomCreated");

  a.clear();
  a.socket.emit("joinRoom", { roomId: "ZZZZZZ" });
  const err = await a.waitFor("error");
  assert.equal(err.code, "already_in_room");

  closeAll(clients);
});

await test("playAgain resets the race for the same room", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  const room = rooms.getRoom(created.room.id);
  const firstText = room.text;

  a.clear();
  b.clear();
  a.socket.emit("playAgain");

  const race = await b.waitFor("raceState");
  assert.equal(race.state, "countdown");
  assert.notEqual(race.text, firstText, "a new race needs new text");
  assert.equal(race.players.every((p) => p.progress.progress === 0), true);

  closeAll(clients);
});

await test("only the host can playAgain", async () => {
  const clients = await openClients([{ name: "Ana" }, { name: "Ben" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");
  await a.waitFor("raceState");

  b.clear();
  b.socket.emit("playAgain");
  const err = await b.waitFor("error");
  assert.equal(err.code, "not_host");

  closeAll(clients);
});

await test("Urdu rooms carry RTL text", async () => {
  const clients = await openClients([{ name: "احمد" }, { name: "علي" }]);
  const [a, b] = clients;

  a.socket.emit("createRoom", { language: "ur", maxPlayers: 2 });
  const created = await a.waitFor("roomCreated");
  b.socket.emit("joinRoom", { roomId: created.room.id });
  await b.waitFor("roomJoined");

  const race = await a.waitFor("raceState");
  assert.equal(race.language, "ur");

  // Urdu codepoints, not Latin.
  const hasUrdu = /[\u0600-\u06FF]/.test(race.text);
  assert.equal(hasUrdu, true, "text should contain Arabic-script characters");

  closeAll(clients);
});

/* ── Summary ──────────────────────────────────────────────────── */

teardown();
io.close();
httpServer.close();

await sleep(200);

// eslint-disable-next-line no-console
console.log(`\n${passed} passed, ${failures.length} failed\n`);
process.exit(failures.length === 0 ? 0 : 1);
