/**
 * The car registry and the shop's economy.
 *
 * The registry is data, so the risk is a car that points at a file that does
 * not exist, a rule that cannot be satisfied, or a shop that lets a player buy
 * the same car twice. These cover all three, plus the free-car allocator the
 * server mirrors.
 */

import { describe, expect, it, beforeEach } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  CAR_SKINS,
  SKIN_IDS,
  STARTER_SKINS,
  getSkin,
  isUnlocked,
  pickFreeSkin,
  unlockedSkins,
  type UnlockProgress,
} from "../carSkins";
import {
  CAR_CREDITS_BASE,
  CAR_CREDITS_WIN,
  creditsForRace,
  useCarRaceStore,
} from "../carRaceStore";

const NONE: UnlockProgress = { races: 0, wins: 0, bestWpm: 0 };

function progress(over: Partial<UnlockProgress>): UnlockProgress {
  return { ...NONE, ...over };
}

beforeEach(() => {
  localStorage.clear();
  useCarRaceStore.setState({
    unlocked: [],
    owned: [],
    selected: "simple-01",
    credits: 0,
    races: 0,
    wins: 0,
    bestWpm: 0,
    lastSettings: null,
    soundEnabled: true,
  });
});

describe("the registry", () => {
  it("ships every car the project has", () => {
    /* Sixteen simple cars and twenty-two premium ones. */
    expect(CAR_SKINS.filter((s) => s.tier === "simple")).toHaveLength(16);
    expect(CAR_SKINS.filter((s) => s.tier === "premium")).toHaveLength(22);
  });

  it("has unique ids", () => {
    expect(new Set(SKIN_IDS).size).toBe(SKIN_IDS.length);
  });

  it("points every car at a file that exists", () => {
    /*
     * The cars are the project's own PNG files. A path that 404s would show a
     * broken image in the garage, so the registry is checked against the disk.
     */
    const publicDir = join(process.cwd(), "public");
    for (const skin of CAR_SKINS) {
      const file = join(publicDir, skin.image.replace(/^\//, ""));
      expect(existsSync(file), `${skin.id} → ${skin.image}`).toBe(true);
    }
  });

  it("gives every car a name, a size and a colour", () => {
    for (const skin of CAR_SKINS) {
      expect(skin.name.length).toBeGreaterThan(0);
      expect(skin.width).toBeGreaterThan(0);
      expect(skin.height).toBeGreaterThan(0);
      expect(skin.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("falls back to the first car for an unknown id", () => {
    expect(getSkin("does-not-exist").id).toBe(CAR_SKINS[0].id);
    expect(getSkin(null).id).toBe(CAR_SKINS[0].id);
  });

  it("has four free starters", () => {
    expect(STARTER_SKINS).toHaveLength(4);
    for (const id of STARTER_SKINS) {
      expect(CAR_SKINS.find((s) => s.id === id)?.unlock).toBeNull();
    }
  });

  it("prices the simple tier at nothing and the premium tier at something", () => {
    for (const skin of CAR_SKINS) {
      if (skin.tier === "simple") expect(skin.price).toBe(0);
      else expect(skin.price).toBeGreaterThan(0);
    }
  });
});

describe("unlock rules", () => {
  it("gives a new player exactly the starters", () => {
    expect(unlockedSkins(NONE)).toEqual(STARTER_SKINS);
  });

  it("unlocks the race cars at their thresholds", () => {
    const at3 = unlockedSkins(progress({ races: 3 }));
    expect(at3).toContain("simple-05");

    const at2 = unlockedSkins(progress({ races: 2 }));
    expect(at2).not.toContain("simple-05");
  });

  it("unlocks the speed cars on speed, not on race count", () => {
    expect(unlockedSkins(progress({ races: 100, bestWpm: 49 }))).not.toContain(
      "simple-12",
    );
    expect(unlockedSkins(progress({ races: 0, bestWpm: 50 }))).toContain(
      "simple-12",
    );
  });

  it("unlocks a win car only after a win", () => {
    expect(unlockedSkins(progress({ races: 50, wins: 0 }))).not.toContain(
      "simple-09",
    );
    expect(unlockedSkins(progress({ races: 1, wins: 1 }))).toContain("simple-09");
  });

  it("never unlocks a premium car by racing", () => {
    const all = unlockedSkins(progress({ races: 9999, wins: 9999, bestWpm: 999 }));
    for (const id of all) {
      expect(CAR_SKINS.find((s) => s.id === id)?.tier).toBe("simple");
    }
  });

  it("gives a locked car a readable requirement", () => {
    const locked = CAR_SKINS.filter(
      (s) => s.tier === "simple" && !isUnlocked(s, NONE),
    );
    expect(locked.length).toBeGreaterThan(0);
    for (const skin of locked) {
      expect(skin.unlock).not.toBeNull();
      expect(skin.unlock?.label).toBeTruthy();
    }
  });

  it("leaves the premium cars to the shop", () => {
    for (const skin of CAR_SKINS.filter((s) => s.tier === "premium")) {
      expect(isUnlocked(skin, progress({ races: 9999, wins: 9999, bestWpm: 999 }))).toBe(false);
      expect(skin.price).toBeGreaterThan(0);
    }
  });
});

describe("the credits", () => {
  it("pays a base amount for any race", () => {
    expect(creditsForRace(0, false)).toBe(CAR_CREDITS_BASE);
  });

  it("pays more for a win", () => {
    expect(creditsForRace(0, true)).toBe(CAR_CREDITS_BASE + CAR_CREDITS_WIN);
  });

  it("pays more for a faster race", () => {
    expect(creditsForRace(60, false)).toBeGreaterThan(creditsForRace(10, false));
  });
});

describe("the shop", () => {
  it("refuses to buy a car the player already owns", () => {
    useCarRaceStore.setState({ credits: 10_000 });
    const result = useCarRaceStore.getState().buyCar("premium-01");
    expect(result.ok).toBe(true);

    const again = useCarRaceStore.getState().buyCar("premium-01");
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/already own/i);
  });

  it("refuses to buy a car the player cannot afford", () => {
    useCarRaceStore.setState({ credits: 10 });
    const result = useCarRaceStore.getState().buyCar("premium-01");
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/credits/i);
    expect(useCarRaceStore.getState().credits).toBe(10);
    expect(useCarRaceStore.getState().owned).toHaveLength(0);
  });

  it("refuses to sell a car that is earned by racing", () => {
    useCarRaceStore.setState({ credits: 10_000 });
    const result = useCarRaceStore.getState().buyCar("simple-05");
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/earned by racing/i);
  });

  it("takes the credits and records the car", () => {
    useCarRaceStore.setState({ credits: 1000 });
    const result = useCarRaceStore.getState().buyCar("premium-01");
    expect(result.ok).toBe(true);

    const state = useCarRaceStore.getState();
    expect(state.credits).toBe(1000 - 250);
    expect(state.owned).toContain("premium-01");
    expect(state.canDrive("premium-01")).toBe(true);
  });

  it("will not equip a car the player does not own", () => {
    expect(useCarRaceStore.getState().equipCar("premium-01")).toBe(false);
    expect(useCarRaceStore.getState().selected).toBe("simple-01");
  });

  it("equips a car the player owns", () => {
    useCarRaceStore.setState({ credits: 1000 });
    useCarRaceStore.getState().buyCar("premium-01");
    expect(useCarRaceStore.getState().equipCar("premium-01")).toBe(true);
    expect(useCarRaceStore.getState().selected).toBe("premium-01");
  });
});

describe("store progression", () => {
  it("reports only the cars a fresh player owns", () => {
    const locked = useCarRaceStore.getState().lockedSkins();
    expect(locked.length).toBe(CAR_SKINS.length - STARTER_SKINS.length);
  });

  it("counts races and keeps the best wpm", () => {
    const store = useCarRaceStore.getState();
    store.recordRace({ wpm: 42, won: false });
    expect(useCarRaceStore.getState().races).toBe(1);
    expect(useCarRaceStore.getState().bestWpm).toBe(42);

    useCarRaceStore.getState().recordRace({ wpm: 31, won: true });
    const next = useCarRaceStore.getState();
    expect(next.races).toBe(2);
    expect(next.wins).toBe(1);
    // A slower run must not lower the best.
    expect(next.bestWpm).toBe(42);
  });

  it("pays the credits a race earned", () => {
    const before = useCarRaceStore.getState().credits;
    const result = useCarRaceStore.getState().recordRace({ wpm: 60, won: true });
    expect(result.credits).toBe(creditsForRace(60, true));
    expect(useCarRaceStore.getState().credits).toBe(before + result.credits);
  });

  it("unlocks the cars the earned race qualifies for", () => {
    // 3 races + a 50 wpm run satisfies two rules at once.
    for (let i = 0; i < 2; i += 1) {
      useCarRaceStore.getState().recordRace({ wpm: 30, won: false });
    }
    const fresh = useCarRaceStore
      .getState()
      .recordRace({ wpm: 50, won: true });

    expect(fresh.unlocked).toContain("simple-05"); // 3 races
    expect(fresh.unlocked).toContain("simple-12"); // 50 wpm
  });

  it("reports nothing new on a second identical race", () => {
    for (let i = 0; i < 3; i += 1) {
      useCarRaceStore.getState().recordRace({ wpm: 60, won: true });
    }
    // Everything those races earned is already owned.
    const fresh = useCarRaceStore.getState().recordRace({ wpm: 61, won: true });
    expect(fresh.unlocked).toEqual([]);
  });
});

describe("pickFreeSkin", () => {
  it("never returns a skin already taken", () => {
    const taken = ["simple-01", "simple-02"];
    const skin = pickFreeSkin(taken);
    expect(taken).not.toContain(skin);
  });

  it("hands out distinct skins across a full grid", () => {
    // Eight racers: everyone must get a different car.
    const taken: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const skin = pickFreeSkin(taken, i);
      expect(taken).not.toContain(skin);
      taken.push(skin);
    }
    expect(new Set(taken).size).toBe(8);
  });

  it("always returns something, even when everything is taken", () => {
    const skin = pickFreeSkin(SKIN_IDS, 3);
    expect(SKIN_IDS).toContain(skin);
  });
});
