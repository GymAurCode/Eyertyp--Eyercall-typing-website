/**
 * Progression for car races: which car is selected, which are owned, the
 * credits the shop spends, and the counts the unlock rules are evaluated
 * against.
 *
 * ## Persistence
 *
 * Persisted in localStorage by zustand's `persist` middleware, which is the
 * project's existing persistence architecture for this game — the same store
 * that has always held the unlock list and the selected car. A purchase, an
 * equipped car and the credit balance therefore survive a refresh, and a
 * signed-out visitor gets exactly the same behaviour as a signed-in one.
 *
 * ## The economy
 *
 * The project has no currency of its own, so this store defines the smallest
 * one that makes the shop real:
 *
 *   - a race pays out **credits**: a base amount, a bonus for winning, and a
 *     bonus for the speed;
 *   - the **simple** cars are earned by racing and cost nothing;
 *   - the **premium** cars are bought with credits and are never free.
 *
 * There is no payment integration and no server-side wallet: credits are
 * earned in the browser and spent in the browser, and they are the only
 * currency in the game.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CAR_SKINS, getSkin, isUnlocked, type UnlockProgress } from "./carSkins";

const KEY = "typemaster.car-race";

/* ── The economy ───────────────────────────────────────────────── */

/** Every race pays this, whatever happened in it. */
export const CAR_CREDITS_BASE = 40;

/** Extra for winning. */
export const CAR_CREDITS_WIN = 50;

/** Extra per WPM, up to the cap below. */
export const CAR_CREDITS_PER_WPM = 2;

/** The speed bonus cannot run away with the price of a premium car. */
export const CAR_CREDITS_SPEED_CAP = 60;

/**
 * What a race pays out.
 *
 * Kept in one place so the shop's prices and the race's payout cannot drift
 * apart, and so a test can check the arithmetic without running a race.
 */
export function creditsForRace(wpm: number, won: boolean): number {
  const speed = Math.min(
    CAR_CREDITS_SPEED_CAP,
    Math.max(0, Math.round(wpm)) * CAR_CREDITS_PER_WPM,
  );
  return CAR_CREDITS_BASE + (won ? CAR_CREDITS_WIN : 0) + speed;
}

export interface CarRaceProgress {
  /** Every car id earned by racing, so progress is never revoked. */
  unlocked: string[];
  /** Every car id bought with credits. */
  owned: string[];
  selected: string;
  /** The shop's currency. */
  credits: number;
  races: number;
  wins: number;
  bestWpm: number;
  /** Latest settings, so "Race again" can repeat them. */
  lastSettings: CarRaceSettings | null;
  /** Whether the race makes sound. Remembered between visits. */
  soundEnabled: boolean;
}

export interface CarRaceSettings {
  mode: "bots" | "friends" | "random";
  botCount: number;
  difficulty: "easy" | "medium" | "hard" | "insane" | "match";
  language: "en" | "ur";
  duration: number;
  /** How many words the last race was. */
  wordCount?: number;
  allowBots: boolean;
}

const DEFAULTS: CarRaceProgress = {
  unlocked: [],
  owned: [],
  selected: "simple-01",
  credits: 0,
  races: 0,
  wins: 0,
  bestWpm: 0,
  lastSettings: null,
  soundEnabled: true,
};

/** The outcome of a purchase attempt. */
export interface BuyResult {
  ok: boolean;
  /** Why it was refused, in words the shop can print. */
  reason?: string;
}

interface CarRaceStore extends CarRaceProgress {
  /** Progress in the shape the unlock rules read. */
  unlockProgress: () => UnlockProgress;
  /** Equips a car the player owns. False when they do not. */
  equipCar: (carId: string) => boolean;
  /**
   * Buys a car with credits.
   *
   * Refuses a car the player already owns, a car that is earned rather than
   * bought, and a purchase the credit balance cannot cover.
   */
  buyCar: (carId: string) => BuyResult;
  /**
   * Records a finished race: the counters, the credits it paid, and anything
   * the result unlocked.
   */
  recordRace: (result: {
    wpm: number;
    /** 1st place in a race that had opponents. */
    won: boolean;
  }) => { unlocked: string[]; credits: number };
  setLastSettings: (settings: CarRaceSettings) => void;
  /** True when this car can be driven right now. */
  canDrive: (carId: string) => boolean;
  /** True when the car is owned — earned or bought. */
  isOwned: (carId: string) => boolean;
  /** Cars still locked, with the requirement, for the garage tiles. */
  lockedSkins: () => Array<{ id: string; name: string; reason: string }>;
  /** Turns the race sound on or off, and remembers it. */
  setSoundEnabled: (on: boolean) => void;
}

/**
 * The old SVG skins, and the cars that replace them.
 *
 * A player who raced before this upgrade had one of the old ids selected and
 * possibly a list of the old ids unlocked. Both are translated to the nearest
 * car of the same colour rather than thrown away, so nobody loses their
 * progress to an asset swap.
 */
const LEGACY_SKIN_MAP: Record<string, string> = {
  "classic-red": "simple-05",
  "midnight-blue": "simple-04",
  "neon-green": "simple-06",
  "sunset-orange": "simple-08",
  police: "simple-01",
  taxi: "simple-02",
  formula: "simple-03",
  muscle: "simple-07",
  truck: "simple-09",
  golden: "simple-12",
};

function migrateSkinId(id: string | null | undefined): string {
  const raw = String(id ?? "");
  return LEGACY_SKIN_MAP[raw] ?? raw;
}

export const useCarRaceStore = create<CarRaceStore>()(
  persist(
    (set, get) => ({
      ...DEFAULTS,

      unlockProgress: () => ({
        races: get().races,
        wins: get().wins,
        bestWpm: get().bestWpm,
      }),

      equipCar: (carId) => {
        if (!get().canDrive(carId)) return false;
        set({ selected: carId });
        return true;
      },

      buyCar: (carId) => {
        const state = get();
        const car = CAR_SKINS.find((c) => c.id === carId);
        if (!car) return { ok: false, reason: "That car does not exist." };

        /* A car that is earned by racing is not for sale. */
        if (car.price <= 0) {
          return {
            ok: false,
            reason: car.unlock?.label
              ? `${car.name} is earned by racing — ${car.unlock.label.toLowerCase()}.`
              : `${car.name} is earned by racing.`,
          };
        }

        if (state.isOwned(carId)) {
          return { ok: false, reason: `You already own the ${car.name}.` };
        }

        if (state.credits < car.price) {
          const short = car.price - state.credits;
          return {
            ok: false,
            reason: `The ${car.name} costs ${car.price} credits — you need ${short} more.`,
          };
        }

        set({
          credits: state.credits - car.price,
          owned: [...state.owned, carId],
        });
        return { ok: true };
      },

      recordRace: ({ wpm, won }) => {
        const state = get();
        const before = new Set(state.unlocked);

        const credits = creditsForRace(wpm, won);

        const next: CarRaceProgress = {
          ...state,
          credits: state.credits + credits,
          races: state.races + 1,
          wins: state.wins + (won ? 1 : 0),
          bestWpm: Math.max(state.bestWpm, Math.round(wpm)),
        };

        // Re-evaluate every rule against the *post-race* numbers, so the race
        // that hit 60 WPM unlocks the 60 WPM car immediately.
        const progress: UnlockProgress = {
          races: next.races,
          wins: next.wins,
          bestWpm: next.bestWpm,
        };

        for (const skin of CAR_SKINS) {
          if (isUnlocked(skin, progress)) before.add(skin.id);
        }

        const unlocked = [...before];
        set({ ...next, unlocked });

        // Only report what this race actually earned.
        const fresh = unlocked.filter(
          (id) => !state.unlocked.includes(id),
        );
        return { unlocked: fresh, credits };
      },

      setLastSettings: (settings) => set({ lastSettings: settings }),

      canDrive: (carId) => {
        const state = get();
        if (state.owned.includes(carId)) return true;
        const skin = CAR_SKINS.find((s) => s.id === carId);
        if (!skin) return false;
        return isUnlocked(skin, state.unlockProgress());
      },

      isOwned: (carId) => get().canDrive(carId),

      lockedSkins: () => {
        const state = get();
        const progress = state.unlockProgress();
        return CAR_SKINS.filter(
          (s) => !state.owned.includes(s.id) && !isUnlocked(s, progress),
        ).map((s) => ({
          id: s.id,
          name: s.name,
          reason: s.unlock?.label ?? `Buy it for ${s.price} credits`,
        }));
      },

      setSoundEnabled: (on) => set({ soundEnabled: on }),
    }),
    {
      name: KEY,
      /**
       * Only the durable fields persist. The actions and the derived figures
       * must not be written out.
       */
      partialize: (state) => ({
        unlocked: state.unlocked,
        owned: state.owned,
        selected: state.selected,
        credits: state.credits,
        races: state.races,
        wins: state.wins,
        bestWpm: state.bestWpm,
        lastSettings: state.lastSettings,
        soundEnabled: state.soundEnabled,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<CarRaceProgress>;

        /* Translate the old SVG skins onto the new cars. */
        const unlocked = Array.from(
          new Set(
            (saved.unlocked ?? []).map(migrateSkinId).filter((id) =>
              CAR_SKINS.some((s) => s.id === id),
            ),
          ),
        );
        const owned = Array.from(
          new Set(
            (saved.owned ?? []).filter((id) =>
              CAR_SKINS.some((s) => s.id === id),
            ),
          ),
        );

        return {
          ...current,
          ...saved,
          unlocked,
          owned,
          credits: Number.isFinite(saved.credits) ? (saved.credits as number) : 0,
          // A car removed from the registry must not leave a stale selection.
          selected: getSkin(migrateSkinId(saved.selected)).id,
          soundEnabled: saved.soundEnabled ?? current.soundEnabled,
        };
      },
    },
  ),
);

/* ── Average WPM, for the "match my average" difficulty ───────── */

/*
 * These live in `lib/playerAverageWpm` because they are a fact about the player's
 * typing rather than about cars — every game that offers the "match my average"
 * difficulty resolves it against the same number. Re-exported here so existing
 * car-race imports keep working unchanged.
 */
export {
  averageWpm,
  refreshAverageWpm,
  resetAverageWpmCache,
  currentUserId,
} from "../../lib/playerAverageWpm";
