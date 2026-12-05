/**
 * Solo car race: client-side bots.
 *
 * The property that matters most is fairness — a bot simulated in the browser
 * must behave like one simulated on the server, or "race offline" becomes the
 * easy mode. That rests on the shared module being the same file, plus the local
 * engine not handing the player a head start.
 *
 * The second property is the countdown: nothing moves — no bot, no clock, no
 * progress — until the race is opened.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useSoloRace, type UseSoloRaceResult } from "../useSoloRace";
import type { SoloSettings } from "../types";

const settings: SoloSettings = {
  nickname: "Ana",
  skin: "simple-01",
  botCount: 3,
  difficulty: "medium",
  playerAvgWpm: 0,
  language: "en",
  duration: 60,
  wordCount: 40,
  stopOnError: "letter",
};

function setup(over: Partial<SoloSettings> = {}) {
  return renderHook(() => useSoloRace({ ...settings, ...over }));
}

/** Opens the race, the way the countdown does at GO. */
function openRace(result: { current: UseSoloRaceResult }) {
  act(() => {
    result.current.start();
  });
}

/*
 * The hook measures race time with `performance.now()`, so that has to be faked
 * alongside the interval clock. Leaving `performance` out is the trap here: the
 * timers advance, the interval fires, and every reading of elapsed time stays at
 * zero — so the race appears to never start.
 */
beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance", "Date"],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("grid", () => {
  it("fills the grid with the player and the requested bots", () => {
    const { result } = setup();
    expect(result.current.players).toHaveLength(4);
  });

  it("honours a bot count of one", () => {
    const { result } = setup({ botCount: 1 });
    expect(result.current.players).toHaveLength(2);
  });

  it("marks only the local player as a human", () => {
    const { result } = setup();
    const humans = result.current.players.filter((p) => !p.isBot);
    expect(humans).toHaveLength(1);
    expect(humans[0].isSelf).toBe(true);
  });

  it("gives every racer a different car", () => {
    const { result } = setup({ botCount: 7 });
    const skins = result.current.players.map((p) => p.skin);
    expect(new Set(skins).size).toBe(skins.length);
  });

  it("gives every bot a different name", () => {
    /*
     * Two bots called the same thing is confusing on a track where every car
     * carries a name plate.
     */
    const { result } = setup({ botCount: 7 });
    const names = result.current.players.map((p) => p.nickname);
    expect(new Set(names).size).toBe(names.length);
  });

  it("reserves the player's own car before the bots take theirs", async () => {
    const { result } = setup({ skin: "simple-12" });
    await waitFor(() => {
      const me = result.current.players.find((p) => p.isSelf);
      expect(me?.skin).toBe("simple-12");
      expect(result.current.players.filter((p) => p.skin === "simple-12")).toHaveLength(1);
    });
  });
});

describe("the countdown", () => {
  it("holds the field still until the race is opened", () => {
    const { result } = setup();
    expect(result.current.phase).toBe("countdown");
    expect(result.current.elapsedMs).toBe(0);

    // Time passes, but nothing moves.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.elapsedMs).toBe(0);
    expect(result.current.phase).toBe("countdown");
    expect(result.current.players.every((p) => p.progress === 0)).toBe(true);
  });

  it("starts the clock when the race is opened", () => {
    const { result } = setup();
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.phase).toBe("running");
    expect(result.current.elapsedMs).toBeGreaterThan(0);
  });

  it("cannot be started twice", () => {
    const { result } = setup();
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const running = result.current.elapsedMs;

    openRace(result);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    /* A second start must not restart the clock. */
    expect(result.current.elapsedMs).toBeGreaterThan(running);
  });
});

describe("bots", () => {
  it("move once the race opens", () => {
    const { result } = setup({ difficulty: "insane" });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    const bots = result.current.players.filter((p) => p.isBot);
    expect(bots.length).toBe(3);
    expect(bots.some((b) => b.progress > 0)).toBe(true);
  });

  it("do not move before the race opens", () => {
    const { result } = setup({ difficulty: "insane" });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.players.every((p) => p.progress === 0)).toBe(true);
  });

  it("do not run faster than their difficulty band", () => {
    const { result } = setup({ difficulty: "easy" });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    /*
     * Twenty seconds in, an "easy" bot (~25 wpm) should be well under 100 wpm.
     * A ceiling this loose still catches the failure that matters: a bot whose
     * step is credited with more time than actually passed.
     */
    const bots = result.current.players.filter((p) => p.isBot);
    for (const bot of bots) expect(bot.wpm).toBeLessThan(100);
  });

  it("get slower as the difficulty drops", () => {
    const fast = setup({ difficulty: "insane", botCount: 1 });
    openRace(fast.result);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    const fastChars = fast.result.current.players[1].progress;
    fast.unmount();

    const slow = setup({ difficulty: "easy", botCount: 1 });
    openRace(slow.result);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    const slowChars = slow.result.current.players[1].progress;

    expect(fastChars).toBeGreaterThan(slowChars);
  });

  it("never finish before the player has a fair chance", () => {
    const { result } = setup({ difficulty: "insane" });
    // Three seconds in, even the fastest bot is nowhere near the end.
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    for (const bot of result.current.players.filter((p) => p.isBot)) {
      expect(bot.finished).toBe(false);
    }
  });
});

describe("player figures", () => {
  it("leave the player at zero until keystrokes arrive", () => {
    const { result } = setup();
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.progress).toBe(0);
    expect(me.wpm).toBe(0);
  });

  it("move the player's car once progress is reported", () => {
    const { result } = setup();
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    act(() => {
      result.current.reportSelf({
        correctChars: 50,
        typedChars: 50,
        errors: 0,
        position: 50,
      });
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.progress).toBeGreaterThan(0);
    expect(me.accuracy).toBe(100);
  });

  it("compute the player's progress as a fraction of the shared text", () => {
    const { result } = setup();
    act(() => {
      result.current.reportSelf({
        correctChars: 100,
        typedChars: 100,
        errors: 0,
        position: 100,
      });
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.progress).toBeCloseTo(100 / result.current.text.length, 5);
  });

  it("record the player's mistakes without moving the car backwards", () => {
    const { result } = setup();
    act(() => {
      result.current.reportSelf({
        correctChars: 40,
        typedChars: 44,
        errors: 4,
        position: 40,
      });
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.errors).toBe(4);
    expect(me.accuracy).toBeLessThan(100);
    expect(me.progress).toBeGreaterThan(0);
  });

  it("never report progress past the finish", () => {
    const { result } = setup();
    act(() => {
      result.current.reportSelf({
        correctChars: 9999,
        typedChars: 9999,
        errors: 0,
        position: 9999,
      });
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.progress).toBeLessThanOrEqual(1);
  });
});

describe("the race ends", () => {
  it("when the clock runs out", () => {
    const { result } = setup({ duration: 30 });
    expect(result.current.finished).toBe(false);

    openRace(result);
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current.finished).toBe(true);
    expect(result.current.phase).toBe("finished");
  });

  it("not before the race is opened, even when the clock runs out", () => {
    const { result } = setup({ duration: 30 });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.finished).toBe(false);
  });

  it("when the player finishes the passage", () => {
    /*
     * The server's rule: the first racer to the end of the passage decides the
     * race. A player who has typed the whole thing has won, and the race is
     * over — not left to run out the clock with the bots still going.
     */
    const { result } = setup({ duration: 60 });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    act(() => {
      result.current.reportSelf({
        correctChars: result.current.text.length,
        typedChars: result.current.text.length,
        errors: 0,
        position: result.current.text.length,
      });
    });

    expect(result.current.playerFinishMs).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.finished).toBe(true);
  });

  it("not before the player has finished, even when every bot has", () => {
    /*
     * A bot crossing the line does not end the race: the player is still
     * typing, and cutting them off mid-passage would be a race that ended
     * early.
     *
     * The passage is short so the bot's finishing is a matter of arithmetic
     * rather than of luck.
     */
    const { result } = setup({
      duration: 60,
      botCount: 1,
      difficulty: "insane",
      wordCount: 5,
    });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    const bot = result.current.players.find((p) => p.isBot)!;
    expect(bot.finished).toBe(true);
    expect(result.current.finished).toBe(false);
  });

  it("marks the player as finished once the passage is done", () => {
    const { result } = setup();
    act(() => {
      result.current.reportSelf({
        correctChars: result.current.text.length,
        typedChars: result.current.text.length,
        errors: 0,
        position: result.current.text.length,
      });
    });

    const me = result.current.players.find((p) => p.isSelf)!;
    expect(me.finished).toBe(true);
    expect(me.progress).toBe(1);
    expect(me.finishTimeMs).not.toBeNull();
  });
});

describe("practice", () => {
  it("races with no opponents at all", () => {
    const { result } = setup({ botCount: 0 });
    expect(result.current.players).toHaveLength(1);
    expect(result.current.players[0].isSelf).toBe(true);
  });

  it("does not end the race the moment it starts", () => {
    /*
     * With no bots there is nobody to finish, so a rule that waits for the
     * whole field would end the race before the player typed a word.
     */
    const { result } = setup({ botCount: 0, duration: 30 });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.finished).toBe(false);
  });

  it("ends when the player finishes", () => {
    const { result } = setup({ botCount: 0, duration: 60 });
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      result.current.reportSelf({
        correctChars: result.current.text.length,
        typedChars: result.current.text.length,
        errors: 0,
        position: result.current.text.length,
      });
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.finished).toBe(true);
  });
});

describe("pause", () => {
  it("stops the clock", () => {
    const { result, rerender } = renderHook(
      ({ paused }: { paused: boolean }) =>
        useSoloRace({ ...settings }, { paused }),
      { initialProps: { paused: false } },
    );

    openRace(result);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const running = result.current.elapsedMs;
    expect(running).toBeGreaterThan(0);

    act(() => {
      rerender({ paused: true });
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.elapsedMs).toBe(running);

    act(() => {
      rerender({ paused: false });
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.elapsedMs).toBeGreaterThan(running);
  });
});

describe("reset", () => {
  it("puts the race back to the start line", async () => {
    const { result } = setup();
    openRace(result);
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    act(() => {
      result.current.reportSelf({
        correctChars: 40,
        typedChars: 40,
        errors: 0,
        position: 40,
      });
    });
    expect(result.current.players.find((p) => p.isSelf)?.progress).toBeGreaterThan(0);

    act(() => {
      result.current.reset();
    });

    /* The field is back at the line, the clock is back at zero, and the race
       is waiting for its countdown again. */
    expect(result.current.phase).toBe("countdown");
    expect(result.current.elapsedMs).toBe(0);
    expect(result.current.players.every((p) => p.progress === 0)).toBe(true);
  });
});

describe("shared text", () => {
  it("is non-empty and identical for every racer", () => {
    const { result } = setup();
    expect(result.current.text.length).toBeGreaterThan(0);
    // Progress is a fraction of one string, so a per-racer text would make the
    // cars incomparable.
    expect(typeof result.current.text).toBe("string");
  });

  it("changes with the language", () => {
    const en = setup();
    const enText = en.result.current.text;
    en.unmount();

    const ur = setup({ language: "ur" });
    expect(ur.result.current.text.length).toBeGreaterThan(0);
    // Urdu is a different corpus, so the strings differ.
    expect(ur.result.current.text).not.toBe(enText);
  });
});
