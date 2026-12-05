import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

/*
 * Shared modules.
 *
 * `@shared` points at server/src/shared, so the browser executes the *same file*
 * the Node server does. That matters for the car-race bot simulation: if the two
 * sides had separate copies they would drift, and offline play would quietly
 * become easier than online play.
 */
const sharedDir = fileURLToPath(new URL("../server/src/shared", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@shared\//, replacement: `${sharedDir}/` }],
  },
  server: {
    watch: {
      /*
       * Editors save changes through a sibling .name.ext.<random>.tmpdir/ directory.
       * On Windows the watcher can hit EBUSY on those transient files, and Vite
       * exits the dev server instead of surviving an edit. They are never part of
       * a build, so leave them out of the watcher.
       */
      ignored: ["**/*.tmpdir/**", "**/.*.tmpdir/**"],
    },
    // Vite refuses to serve files outside the project root by default.
    fs: { allow: [".", sharedDir] },
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:8000",
        ws: true,
      },
      /*
       * Multiplayer race server (see /server).
       *
       * The raceKey is bound to the socket's mount path rather than to "/race",
       * which would otherwise also swallow /race/socket.io/... and break the
       * HTTP long-polling fallback (and the handshake itself, if a proxy were
       * involved). Socket.IO's engine sits at /race/socket.io/.
       */
      "^/race/socket.io/": {
        target: "http://localhost:3001",
        changeOrigin: true,
        ws: true,
      },
      // The server's /health check, proxied for convenience.
      "^/race/health": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  build: {
    target: "es2020",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          vendor: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    /*
     * A longer budget than the default five seconds.
     *
     * Several of the game's suites play a whole match on a fake clock — the
     * toss, two overs, the analytics — and the clock is cheap but the React
     * work around it is not. On a loaded machine the default budget was being
     * missed, and a test that timed out failed for a reason that had nothing
     * to do with what it was testing.
     */
    testTimeout: 30000,
    hookTimeout: 30000,
    // Vitest stubs CSS imports to empty strings by default, which would make
    // the stylesheet contract tests vacuous. Processing CSS keeps `?raw`
    // imports readable.
    css: true,
  },
});
