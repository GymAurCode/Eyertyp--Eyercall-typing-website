# Storage: in-memory only

**This server keeps every room in the Node process's heap.** That is fine for local
development and a single small instance. It is not safe to deploy as-is.

## What breaks

| Concern | What happens today | Risk |
|---|---|---|
| Restart / deploy | Every room, player and in-flight race is lost | Players mid-race are disconnected with no result |
| More than one instance | Rooms split across processes | Two players told they are in the same room end up in different ones |
| Rolling restart | A brief window where rooms vanish | Same as a hard restart |
| Memory growth | Bounded only by `sweepRooms()` (60s tick, 10min idle-empty) | A room whose players are all connected but idle is never swept |

The second row is the dangerous one: it fails *quietly*. Quick Join tells each
player they joined room `K7M2QP`, and because each request hits a different
process, they never see each other. Nothing errors.

## What to add before deploying

**1. Move rooms to a shared store.**

Redis suits the shape of this data:

```
race:room:{id}            HASH    room metadata + state + startAt/endAt
race:room:{id}:players    HASH    playerId -> progress
race:room:{id}:sockets    HASH    socketId -> playerId
race:rooms                ZSET    scored by createdAt, for the lobby list
```

The counters that need atomicity (`applyProgress`, `rank`) should become Lua
scripts or `WATCH`/`MULTI` transactions, so a 20-player room cannot interleave
two progress updates into an inconsistent ranking.

**2. Publish room events across instances.**

Use the Socket.IO Redis adapter:

```js
import { createAdapter } from "@socket.io/redis-adapter";
io.adapter(createAdapter(pubClient, subClient));
```

Without this, a broadcast from instance A never reaches a socket on instance B.

**3. Move the two clocks off `setInterval`.**

`COUNTDOWN -> RUNNING` and the race deadline currently run off a 250ms process
tick. With more than one instance each process would independently decide a race
ended. Store `startAt`/`endAt` (already done — they are wall-clock timestamps on
the room) and have exactly one authority per room, e.g. a Redis key expiry or a
delayed job, so the transition happens once.

**4. Persist results if you need history.**

Race results are currently broadcast and forgotten. To keep them, write to your
existing Postgres on `raceResults`, behind the same auth the rest of the app
uses. The local `saveLocalResult()` path already covers the signed-out case.

## Rate limiting

`createRoomLimiter()` is per-process and resets on restart. Move the counter to
Redis (`INCR` + `EXPIRE`) if room creation becomes abusable in production.
