/**
 * HTTP + Socket.IO entry point.
 *
 * Express exists only to serve `/health` and to give Socket.IO an HTTP server to
 * attach to; no API routes are needed because the game travels over the socket.
 */

import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";

import { attachHandlers } from "./socket.js";
import { getOnlineCount } from "./rooms.js";

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_ORIGINS = (process.env.CLIENT_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.use(cors({ origin: CLIENT_ORIGINS, credentials: true }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, online: getOnlineCount(), uptime: process.uptime() });
});

const server = http.createServer(app);

const io = new Server(server, {
  /*
   * Mounted under /race rather than the default /. The Vite dev proxy forwards
   * /race to this server, so the client's upgrade request arrives here as
   * /race/socket.io/ — with the default path the engine would look for
   * /socket.io/ and never match, and the handshake would hang until timeout.
   * Behind a reverse proxy in production the same path keeps working unchanged.
   */
  path: "/race/socket.io/",
  cors: {
    origin: CLIENT_ORIGINS,
    methods: ["GET", "POST"],
    credentials: true,
  },
  // Long enough to survive a brief laptop lid close or a tunnel hiccup, short
  // enough that a genuinely dead client frees its slot promptly.
  pingInterval: 20_000,
  pingTimeout: 20_000,
});

const teardown = attachHandlers(io);

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(
    `[race-server] listening on http://localhost:${PORT} ` +
      `(CORS: ${CLIENT_ORIGINS.join(", ")})\n` +
      `[race-server] rooms are in-memory only — see server/STORAGE.md`,
  );
});

function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`\n[race-server] ${signal} received, shutting down`);
  teardown();
  io.close(() => server.close(() => process.exit(0)));
  // Do not hang forever on a stuck socket.
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
