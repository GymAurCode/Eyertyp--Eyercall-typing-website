import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync("vercel.json", "utf8")) as {
  rewrites: Array<{ source: string; destination: string }>;
};

const appSource = readFileSync("src/App.tsx", "utf8");

function matchesSpaRewrite(pathname: string): boolean {
  return config.rewrites.some(({ source }) => new RegExp(`^${source}$`).test(pathname));
}

describe("Vercel SPA routing", () => {
  it("rewrites every existing browser route to index.html", () => {
    for (const pathname of [
      "/",
      "/about",
      "/contact",
      "/learn",
      "/learn/urdu",
      "/leaderboard",
      "/profile",
      "/profile/1umermughal",
      "/settings",
      "/register",
      "/login",
      "/multiplayer",
      "/multiplayer/room/abc",
      "/games/car-race",
      "/games/car-race/race",
    ]) {
      expect(matchesSpaRewrite(pathname), pathname).toBe(true);
    }
    expect(config.rewrites).toContainEqual({
      source: "/((?!api(?:/|$)|ws(?:/|$)|race(?:/|$)|assets/|.*\\.[a-zA-Z0-9]+$).*)",
      destination: "/index.html",
    });
  });

  it("does not rewrite API, websocket, race, or built asset requests", () => {
    for (const pathname of [
      "/api/leaderboards/",
      "/api/seasons/titles/me",
      "/ws",
      "/race/socket.io/",
      "/assets/index-abc123.js",
      "/assets/index-abc123.css",
      "/favicon.png",
      "/3dlogo.glb",
      "/eyertype-assets/illustrations/logo.png",
      "/fonts/inter.woff2",
      "/premium-cars/car.glb",
    ]) {
      expect(matchesSpaRewrite(pathname), pathname).toBe(false);
    }
  });

  it("keeps the requested routes declared in the React router", () => {
    for (const route of [
      "/",
      "/about",
      "/contact",
      "/learn",
      "/learn/urdu",
      "/leaderboard",
      "/profile",
      "/profile/:username",
      "/settings",
      "/register",
      "/login",
      "/multiplayer",
      "room/:roomId",
      "/games",
      "/games/car-race",
    ]) {
      expect(appSource, route).toContain(`path="${route}"`);
    }
  });
});
