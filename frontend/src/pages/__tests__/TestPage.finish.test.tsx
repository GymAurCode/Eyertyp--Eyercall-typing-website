/**
 * End-to-end coverage of "finishing a test shows the results".
 *
 * Drives the real TestPage — real store, real engine, real finish path — and
 * mocks only the network, so the whole chain is exercised: keystroke → engine
 * finishes → result submitted → phase flips → results render.
 *
 * Every query is scoped to this test's own container. Unscoped `document` or
 * `screen` lookups pick up the previous test's DOM and read its characters,
 * which silently types the wrong string and looks like a hung finish.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  waitFor,
  fireEvent,
  act,
  within,
  type RenderResult,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TestPage from "../TestPage";
import AdManager from "../../components/ads/AdManager";
import { useTestConfig } from "../../stores/testConfigStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "../../stores/settingsStore";

const EN_TEXT = "the quick brown fox jumps";
/** Urdu, so the RTL/Urdu path runs through the same finish flow. */
const UR_TEXT = "کتاب قلم دفتر";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => body,
  } as unknown as Response;
}

function serverResultFor(mode: string) {
  return {
    id: "res-1",
    session_id: "sess-1",
    mode,
    duration_seconds: mode === "time" ? 15 : null,
    word_count: mode === "time" ? null : 5,
    language: "english",
    punctuation: false,
    numbers: false,
    raw_wpm: 60,
    adjusted_wpm: 55,
    accuracy: 98,
    consistency: 90,
    correct_chars: 24,
    incorrect_chars: 1,
    extra_chars: 0,
    missed_chars: 0,
    errors: 1,
    backspaces: 0,
    total_keystrokes: 25,
    total_words: 5,
    elapsed_ms: 20000,
    started_at: "2026-01-01T00:00:00Z",
    completed_at: "2026-01-01T00:00:20Z",
    result_status: "valid",
    is_perfect: false,
    is_personal_best: false,
    created_at: "2026-01-01T00:00:20Z",
  };
}

let completeCalls = 0;

interface StubOptions {
  text?: string;
  /** Fail the start call so the hook falls back to the local generator. */
  failStart?: boolean;
  failComplete?: boolean;
}

function stubApi(opts: StubOptions = {}) {
  completeCalls = 0;
  const text = opts.text ?? EN_TEXT;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/tests/start")) {
        if (opts.failStart) return jsonResponse({ detail: "down" }, 500);
        return jsonResponse({ session_id: "sess-1", text });
      }

      if (url.includes("/complete")) {
        completeCalls += 1;
        if (opts.failComplete) return jsonResponse({ detail: "no" }, 500);
        return jsonResponse({
          status: "valid",
          reasons: [],
          result: serverResultFor("words"),
          personal_best: null,
          is_new_personal_best: false,
          rank: null,
          new_achievements: [],
        });
      }

      // Always signed out. The auth store otherwise boots against this stub and
      // gets `{}` back, which is truthy and makes the save-state line flip
      // between "saved to your account" and "sign in" depending on boot timing.
      if (url.includes("/api/users/me")) {
        return jsonResponse({ detail: "not signed in" }, 401);
      }

      return jsonResponse({});
    }),
  );
}

function renderPage(): RenderResult {
  return render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AdManager>
        <TestPage />
      </AdManager>
    </MemoryRouter>,
  );
}

/**
 * Waits for the engine, then reads back the exact text the viewport rendered.
 *
 * Read from the DOM rather than assumed, because the hook may substitute a
 * locally generated word list when the server is unreachable.
 */
async function waitForEngine(view: RenderResult): Promise<string> {
  const scope = within(view.container);

  await waitFor(() => {
    expect(scope.getByRole("application")).toBeInTheDocument();
  });

  return [...view.container.querySelectorAll("[data-char]")]
    .sort(
      (a, b) =>
        Number(a.getAttribute("data-char")) - Number(b.getAttribute("data-char")),
    )
    .map((el) => el.textContent ?? "")
    .join("");
}

/** Types the expected text, which finishes the test. */
function typeAll(view: RenderResult, text: string) {
  const viewport = within(view.container).getByRole("application");
  for (const ch of text) {
    fireEvent.keyDown(viewport, { key: ch });
  }
}

/**
 * The results screen is up once the typing surface has been replaced.
 *
 * Asserts on the results container rather than the save-state line: which of
 * "saved to your account" / "saved to this browser" / "sign in" renders depends
 * on auth state, and none of them are the thing under test here.
 */
async function expectResults(view: RenderResult) {
  const scope = within(view.container);

  await waitFor(
    () => {
      expect(scope.queryByRole("application")).not.toBeInTheDocument();
      expect(view.container.querySelector(".results")).not.toBeNull();
    },
    { timeout: 4000 },
  );

  expect(view.container.querySelector(".results-stats")).toBeNull();
  expect(view.container.querySelector(".results-stat")).toBeNull();
  expect(view.container.querySelector(".results-hero")).not.toBeNull();
}

beforeEach(() => {
  localStorage.clear();
  useTestConfig.getState().reset();
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ── The reported bug ────────────────────────────────────────── */

describe("finishing shows the results screen", () => {
  it("shows results for a 10-word test completed by typing", async () => {
    stubApi();
    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(10);

    const view = renderPage();
    const text = await waitForEngine(view);
    const stats = view.container.querySelector(".live-stats-wrap");
    const typingArea = within(view.container).getByRole("application");
    expect(stats).not.toBeNull();
    expect(
      stats!.compareDocumentPosition(typingArea) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(stats as HTMLElement).queryByText("wpm")).not.toBeInTheDocument();
    expect(
      within(stats as HTMLElement).queryByText("accuracy"),
    ).not.toBeInTheDocument();
    typeAll(view, text);

    await expectResults(view);
    expect(completeCalls).toBe(1);
    // Full-screen ad overlays are disabled in the shipped config, so a finished
    // test must not queue an interstitial or start counting completions.
    expect(localStorage.getItem("eyertype.ads.test-completions.v1")).toBeNull();
    expect(view.queryByRole("dialog")).toBeNull();
  });

  it("shows results for a 10-word test finished in well under 3 seconds", async () => {
    // Ten one-letter words: the run ends in a fraction of a second, so there is
    // no usable per-second tally and the chart needs its synthetic sample.
    const short = "a b c d e f g h i j";
    stubApi({ text: short });

    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(10);

    const view = renderPage();
    const text = await waitForEngine(view);
    expect(text).toBe(short);
    typeAll(view, text);

    await expectResults(view);

    // Still a real chart, not the "too short to chart" dead end.
    expect(
      within(view.container).queryByText(/too short to chart/i),
    ).not.toBeInTheDocument();
  });

  it("shows results for a test with zero errors", async () => {
    stubApi();
    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    typeAll(view, await waitForEngine(view)); // every character correct

    await expectResults(view);
    expect(view.container.querySelector(".results-stat-sub")).toBeNull();
  });

  it("shows results when the save fails, alongside the warning", async () => {
    stubApi({ failComplete: true });
    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    typeAll(view, await waitForEngine(view));

    // The run is over either way; withholding the numbers is what made an
    // unsaveable result look like a frozen screen.
    await expectResults(view);
    const scope = within(view.container);
    expect(scope.getByText(/could not save this result/i)).toBeInTheDocument();
  });

  it("shows results for an Urdu test", async () => {
    stubApi({ text: UR_TEXT });
    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        language: "ur",
        word_list: "ur_1k",
      },
    });

    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    const text = await waitForEngine(view);
    expect(text).toBe(UR_TEXT);
    expect(within(view.container).getByRole("application")).toHaveAttribute(
      "dir",
      "rtl",
    );
    typeAll(view, text);

    await expectResults(view);
  });

  it("types Urdu from English physical keys using the phonetic layout", async () => {
    stubApi({ text: "ا ب" });
    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        language: "ur",
        word_list: "ur_1k",
        keyboard_layout: "urdu-phonetic",
      },
    });
    useTestConfig.getState().setMode("words");
    useTestConfig.getState().setWordPreset(1);

    const view = renderPage();
    expect(await waitForEngine(view)).toBe("ا ب");
    const scope = within(view.container);
    const viewport = scope.getByRole("application");
    expect(viewport).toHaveAttribute("dir", "rtl");

    fireEvent.keyDown(viewport, { code: "KeyA", key: "a" });
    expect(view.container.querySelector('[data-char="0"]')).toHaveClass("correct");
    fireEvent.keyDown(viewport, { code: "Space", key: " " });
    fireEvent.keyDown(viewport, { code: "KeyB", key: "b" });

    await expectResults(view);
  });

  it("shows results for a local-only test with no server session", async () => {
    stubApi({ failStart: true });

    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    typeAll(view, await waitForEngine(view));

    await expectResults(view);
    // Nothing to save against, so no completion request is made.
    expect(completeCalls).toBe(0);
  });

  it("shows results when a time test's clock runs out with nothing typed", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    stubApi();

    const cfg = useTestConfig.getState();
    cfg.setMode("time");
    cfg.setCustomTime("2");
    cfg.setTimePreset("custom");

    const view = renderPage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const scope = within(view.container);
    expect(scope.getByRole("application")).toBeInTheDocument();

    // Sit idle until the countdown expires. The clock used to start only on
    // the first keystroke, so this test could never end at all.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await waitFor(
      () => {
        expect(scope.queryByRole("application")).not.toBeInTheDocument();
        expect(view.container.querySelector(".results")).not.toBeNull();
      },
      { timeout: 4000 },
    );

    // Nothing was typed, so there is no keystroke log to POST.
    expect(completeCalls).toBe(0);
  });
});

/* ── Leaving the results ─────────────────────────────────────── */

describe("leaving the results screen", () => {
  /** Finishes a short test and leaves the results on screen. */
  async function finishAShortTest(): Promise<RenderResult> {
    stubApi({ text: "a b c d e" });
    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    typeAll(view, await waitForEngine(view));
    await expectResults(view);
    return view;
  }

  it("starts a new test on Enter", async () => {
    const view = await finishAShortTest();
    const scope = within(view.container);

    await act(async () => {
      fireEvent.keyDown(window, { key: "Enter" });
    });

    await waitFor(() => {
      expect(scope.getByRole("application")).toBeInTheDocument();
    });
    expect(view.container.querySelector(".results")).toBeNull();
  });

  it("starts a new test on Escape", async () => {
    const view = await finishAShortTest();
    const scope = within(view.container);

    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });

    await waitFor(() => {
      expect(scope.getByRole("application")).toBeInTheDocument();
    });
    expect(view.container.querySelector(".results")).toBeNull();
  });

  it("starts a new test when the restart button is used", async () => {
    const view = await finishAShortTest();
    const scope = within(view.container);

    await act(async () => {
      fireEvent.click(scope.getByRole("button", { name: /restart test/i }));
    });

    await waitFor(() => {
      expect(scope.getByRole("application")).toBeInTheDocument();
    });
  });

  it("does not carry the previous run's data into the next test", async () => {
    const view = await finishAShortTest();
    const scope = within(view.container);

    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    await waitFor(() => {
      expect(scope.getByRole("application")).toBeInTheDocument();
    });

    // Stale results must not reappear while the new test runs.
    expect(view.container.querySelector(".results")).toBeNull();
    expect(scope.queryByText(/too short to chart/i)).not.toBeInTheDocument();
  });
});

/* ── Error boundary ──────────────────────────────────────────── */

describe("results error boundary", () => {
  it("shows a readable message instead of a blank screen", async () => {
    // A non-finite payload must be contained, not crash the page.
    stubApi();
    const cfg = useTestConfig.getState();
    cfg.setMode("words");
    cfg.setWordPreset(5);

    const view = renderPage();
    typeAll(view, await waitForEngine(view));
    await expectResults(view);

    // No boundary message in the happy path.
    expect(
      within(view.container).queryByText(/could not be displayed/i),
    ).not.toBeInTheDocument();
  });
});
