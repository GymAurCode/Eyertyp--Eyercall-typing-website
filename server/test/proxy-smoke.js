/**
 * Cross-process smoke test: a real browser-like client pair against the running
 * dev server and the Vite proxy.
 *
 * Verifies the parts a unit test cannot: that Vite's `/race` proxy upgrades to a
 * WebSocket, and that two clients see each other through the proxy.
 */

import { io } from "socket.io-client";

/*
 * Same origin as the app, with Socket.IO's own `path` pointing at the mounted
 * engine. Putting "/race" in the URL instead would be read by socket.io-client
 * as a *namespace*, and the handshake would fail with "Invalid namespace".
 */
const URL = process.env.FRONTEND_ORIGIN ?? "http://localhost:5173";
const PATH = "/race/socket.io/";

const results = [];
let failed = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failed += 1;
  // eslint-disable-next-line no-console
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function client(nickname) {
  const socket = io(URL, {
    path: PATH,
    transports: ["websocket"],
    forceNew: true,
  });
  const seen = [];
  const record = (evt) => (p) => seen.push({ evt, p, at: Date.now() });
  for (const e of [
    "hello",
    "nicknameSet",
    "roomCreated",
    "roomJoined",
    "roomUpdate",
    "raceState",
    "raceResults",
    "progress",
    "carRace:roomCreated",
    "carRace:roomJoined",
    "error",
  ]) {
    socket.on(e, record(e));
  }
  return {
    socket,
    seen,
    nickname,
    last: (evt) => [...seen].reverse().find((x) => x.evt === evt)?.p,
    wait: (evt, ms = 8000) =>
      new Promise((res, rej) => {
        const hit = seen.find((x) => x.evt === evt);
        if (hit) return res(hit.p);
        const t = setTimeout(() => rej(new Error(`${nickname}: timeout ${evt}`)), ms);
        socket.once(evt, (p) => {
          clearTimeout(t);
          res(p);
        });
      }),
  };
}

// eslint-disable-next-line no-console
console.log(`\nproxy smoke test (${URL} -> race server :3001)\n`);

const a = client("Ana");
const b = client("Ben");

try {
  await a.wait("hello");
  check("websocket connects through the Vite proxy", true);

  a.socket.emit("setNickname", { nickname: "Ana" });
  b.socket.emit("setNickname", { nickname: "Ben" });
  await a.wait("nicknameSet");
  await b.wait("nicknameSet");
  check("nickname accepted", a.last("nicknameSet").nickname === "Ana");

  a.socket.emit("createRoom", { maxPlayers: 2, language: "en" });
  const created = await a.wait("roomCreated");
  check("room created via proxy", Boolean(created.room?.id), created.room?.id);

  b.socket.emit("joinRoom", { roomId: created.room.id, nickname: "Ben" });
  const joined = await b.wait("roomJoined");
  check("second client joined", joined.room.players.length === 2);

  const race = await a.wait("raceState");
  check("race started", race.state === "countdown", race.state);
  check("text generated", typeof race.text === "string" && race.text.length > 100);
  check("start timestamp shared", race.startAt > 0);

  // Both clients must be handed byte-identical text.
  const raceB = await b.wait("raceState");
  check(
    "both clients get identical text",
    raceB.text === race.text,
    raceB.text === race.text ? "" : "text differed",
  );

  a.socket.close();
  b.socket.close();
} catch (err) {
  check(`typing race: unexpected failure: ${err.message}`, false);
  a.socket.close();
  b.socket.close();
}

/* ── Car race over the same proxy ────────────────────────────── */

// eslint-disable-next-line no-console
console.log("\ncar race over the proxy\n");

const c = client("Cara");
const d = client("Dev");

try {
  await c.wait("hello");
  check("car race connects through the same proxy", true);

  c.socket.emit("setNickname", { nickname: "Cara" });
  d.socket.emit("setNickname", { nickname: "Dev" });
  await c.wait("nicknameSet");
  await d.wait("nicknameSet");

  /*
 * Created without bots on purpose.
 *
 * Bots are added *after* the second human joins, because a human joining a room
 * makes the bots yield their seats — that is the behaviour under test in the
 * server suite, and creating them up front would just have them cleared again.
 */
  c.socket.emit("carRace:createRoom", {
    language: "en",
    maxPlayers: 8,
    allowBots: true,
    duration: 30,
  });
  const carRoom = await c.wait("carRace:roomCreated");
  check("car race room created via proxy", Boolean(carRoom.room?.id), carRoom.room?.id);
  check(
    "car race room is typed as a car race",
    carRoom.room?.gameType === "carRace",
    carRoom.room?.gameType,
  );

  d.socket.emit("carRace:join", { roomId: carRoom.room.id });
  const carJoined = await d.wait("carRace:roomJoined");
  check(
    "second client joined the car race",
    carJoined.room.players.length === 2,
    `players=${carJoined.room.players.length}`,
  );

  // Now top the grid up. The host is the only client allowed to do this.
  c.socket.emit("carRace:addBots", { count: 2, difficulty: "medium" });
  await new Promise((r) => setTimeout(r, 400));

  const afterBots = c.seen
    .filter((x) => x.evt === "roomUpdate")
    .map((x) => x.p.room.players);
  const grid = afterBots[afterBots.length - 1] ?? carJoined.room.players;
  const allSkins = grid.map((p) => p.skin);
  check(
    "every racer got a different car",
    new Set(allSkins).size === allSkins.length,
    allSkins.join(","),
  );
  check("bots joined the grid", grid.filter((p) => p.isBot).length === 2, `bots=${grid.filter((p) => p.isBot).length}`);

  c.socket.emit("carRace:startRace");
  const carState = await c.wait("raceState");
  check("car race opened in a countdown", carState.state === "countdown", carState.state);
  check("car race text generated", typeof carState.text === "string" && carState.text.length > 50);

  const carStateD = await d.wait("raceState");
  check("both car racers get identical text", carStateD.text === carState.text);

  /*
   * Bots step in whole seconds of *race* time, so nothing can arrive until the
   * countdown has fully elapsed. The room clock transitions on a 250ms tick, so
   * the first batch lands a little after `CAR_COUNTDOWN_MS` — hence the margin.
   */
  await new Promise((r) => setTimeout(r, 9000));

  // `wait` resolves on a buffered event, so read from the recording directly.
  const botProgress = c.seen
    .filter((x) => x.evt === "progress")
    .flatMap((x) => x.p.players ?? []);
  check("bots report progress through the proxy", botProgress.length > 0);
  check(
    "bots actually advanced",
    botProgress.some((u) => u.isBot && u.progress > 0),
  );
  check(
    "bot speed stayed inside the anti-cheat ceiling",
    botProgress.every((u) => !u.isBot || u.wpm <= 300),
    `max=${Math.max(0, ...botProgress.filter((u) => u.isBot).map((u) => u.wpm))}`,
  );

  c.socket.close();
  d.socket.close();
} catch (err) {
  check(`car race: unexpected failure: ${err.message}`, false);
  c.socket.close();
  d.socket.close();
}

// eslint-disable-next-line no-console
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
