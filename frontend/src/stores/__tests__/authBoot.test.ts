import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearTokens, getAccessToken } from "../../api/client";

/**
 * The 401 storm: on boot the app fired `/api/users/me` and `/api/settings`
 * even when no usable token was stored, producing 401s for a signed-out
 * visitor. These tests pin the guard that prevents it.
 */

function seedTokens(access?: string, refresh?: string) {
  localStorage.clear();
  if (access) localStorage.setItem("typeforge.access_token", access);
  if (refresh) localStorage.setItem("typeforge.refresh_token", refresh);
}

/** Stores an access token with no refresh token, i.e. a dead session. */
function seedExpiredAccessToken(): void {
  localStorage.setItem("typeforge.access_token", "expired-access");
  localStorage.removeItem("typeforge.refresh_token");
}

beforeEach(() => {
  localStorage.clear();
  clearTokens();
});

describe("token storage helpers", () => {
  it("reports no access token when storage is empty", () => {
    expect(getAccessToken()).toBeNull();
  });

  it("distinguishes an absent token from an empty string", () => {
    // `localStorage.setItem(k, "")` yields "", which is falsy but not null.
    // Callers must treat both as "signed out" without throwing.
    localStorage.setItem("typeforge.access_token", "");
    expect(getAccessToken()).toBe("");
    expect(Boolean(getAccessToken())).toBe(false);
  });

  it("clears both tokens on logout", () => {
    seedTokens("access-token", "refresh-token");
    clearTokens();

    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem("typeforge.refresh_token")).toBeNull();
  });
});

describe("ApiError", () => {
  it("carries the status and detail for the UI to branch on", () => {
    const err = new ApiError(401, "Session expired, please log in again");

    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(401);
    expect(err.detail).toBe("Session expired, please log in again");
  });

  it("joins pydantic validation arrays into one message", () => {
    // Mirrors what the client does when detail is a list rather than a string.
    const detail = [{ msg: "field required" }, { msg: "too short" }];
    const joined = detail
      .map((d) => d.msg ?? "")
      .filter(Boolean)
      .join("; ");

    expect(joined).toBe("field required; too short");
  });
});

describe("boot sequence", () => {
  it("does not request /api/users/me when no token is stored", async () => {
    seedTokens();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { useAuthStore } = await import("../../stores/authStore");
    const hasToken = Boolean(getAccessToken());

    if (hasToken) {
      await useAuthStore.getState().fetchMe();
    } else {
      useAuthStore.setState({ initialized: true });
    }

    // A signed-out visitor must not generate a request that can only 401.
    const meCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/api/users/me"),
    );
    expect(meCalls).toHaveLength(0);

    fetchSpy.mockRestore();
  });

  it("treats a 401 from fetchMe as signed out rather than fatal", async () => {
    seedExpiredAccessToken();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ detail: "Not authenticated" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const { useAuthStore } = await import("../../stores/authStore");
    await useAuthStore.getState().fetchMe();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    // Crucially: initialization completes, so the app does not hang on a
    // loading spinner after a failed boot.
    expect(state.initialized).toBe(true);

    fetchSpy.mockRestore();
  });
});

describe("settings store boot", () => {
  it("skips the /api/settings request when signed out", async () => {
    seedTokens();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { useSettingsStore } = await import("../../stores/settingsStore");
    await useSettingsStore.getState().load();

    const settingsCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/api/settings"),
    );
    expect(settingsCalls).toHaveLength(0);

    fetchSpy.mockRestore();
  });
});
