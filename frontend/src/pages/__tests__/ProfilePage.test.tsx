import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { statsApi, testApi, usersApi } from "../../api/endpoints";
import type { AnalyticsResponse, HistoryItem, HistoryResponse, User } from "../../lib/types";
import { useAuthStore } from "../../stores/authStore";
import ProfilePage from "../ProfilePage";

const user: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: true,
};

function analytics(): AnalyticsResponse {
  return {
    profile: {
      username: "typist",
      avatar_url: null,
      created_at: "2026-01-01T00:00:00Z",
      total_tests: 234,
      total_time_ms: 3_600_000,
      total_time_formatted: "1:00:00",
      total_chars: 20_000,
      total_words: 4_000,
      total_errors: 400,
      avg_wpm: 71.2,
      best_wpm: 98.4,
      avg_accuracy: 96.1,
      best_accuracy: 100,
      last_test_at: "2026-01-02T00:00:00Z",
      title: null,
    },
    leaderboard_ranks: [
      {
        mode: "time",
        duration_seconds: 15,
        word_count: null,
        rank: 1204,
        total_players: 15_000,
        percentile: 8,
        best_wpm: 88.1,
      },
    ],
    mode_bests: [
      {
        mode: "time",
        duration_seconds: 15,
        word_count: null,
        wpm: 88.1,
        accuracy: 97.4,
        updated_at: "2026-01-02T00:00:00Z",
      },
    ],
    heatmap: [],
    summary: {
      total_tests: 234,
      total_time_ms: 3_600_000,
      total_time_formatted: "1:00:00",
      total_chars: 20_000,
      total_words: 4_000,
      total_errors: 400,
      avg_wpm: 71.2,
      best_wpm: 98.4,
      avg_raw_wpm: 74.5,
      best_raw_wpm: 101,
      avg_accuracy: 96.1,
      best_accuracy: 100,
      avg_consistency: 88.2,
      best_consistency: 99,
      estimated_words: 4_000,
      last_10_avg_wpm: 73.5,
      last_10_avg_accuracy: 96.4,
      last_10_avg_raw_wpm: 76.2,
      last_10_avg_consistency: 89.7,
      speed_change_per_hour: 0.4,
    },
    wpm_trend: [],
    acc_consistency_trend: [],
    wpm_raw_trend: [],
    distribution: [],
  };
}

function historyItem(index: number): HistoryItem {
  return {
    id: `result-${index}`,
    created_at: "2026-01-02T10:00:00Z",
    mode: "time",
    duration_seconds: 15,
    word_count: null,
    language: "en",
    punctuation: false,
    numbers: false,
    raw_wpm: 91.2,
    adjusted_wpm: 88.1,
    accuracy: 97.4,
    consistency: 90.2,
    correct_chars: 300,
    incorrect_chars: 3,
    extra_chars: 1,
    missed_chars: 2,
    errors: 4,
    elapsed_ms: 15_000,
    result_status: "valid",
    is_personal_best: false,
    total_words: 120,
  };
}

function historyResponse(page: number): HistoryResponse {
  const total = 234;
  const pageSize = 10;
  return {
    items: Array.from({ length: pageSize }, (_, index) =>
      historyItem((page - 1) * pageSize + index),
    ),
    total,
    page,
    page_size: pageSize,
    pages: Math.ceil(total / pageSize),
  };
}

function renderProfile() {
  return render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user });
  vi.spyOn(statsApi, "analytics").mockResolvedValue(analytics());
  vi.spyOn(testApi, "history").mockImplementation(async ({ page = 1 }) =>
    historyResponse(page),
  );
});

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
});

describe("ProfilePage", () => {
  it("pages the test history ten rows at a time", async () => {
    const { container } = renderProfile();

    await screen.findByText("Personal bests");
    expect(testApi.history).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, page_size: 10 }),
    );
    expect(container.querySelectorAll(".profile-history-row")).toHaveLength(10);
    expect(await screen.findByText("1–10 of 234")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() =>
      expect(testApi.history).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, page_size: 10 }),
      ),
    );
    expect(await screen.findByText("11–20 of 234")).toBeInTheDocument();
  });

  it("merges all-time ranks and best scores into one compact table", async () => {
    renderProfile();

    const table = (await screen.findByText("Personal bests")).closest(".mb-6");
    expect(table).not.toBeNull();
    const row = table!.querySelector("tbody tr");
    expect(row).toHaveTextContent("15 Seconds");
    expect(row).toHaveTextContent("88");
    expect(row).toHaveTextContent("#1,204");
    expect(row).toHaveTextContent("of 15,000");
    expect(screen.queryByText("All-Time Leaderboards")).toBeNull();
    expect(screen.queryByText("Mode Bests")).toBeNull();
    // The twelve-box summary is gone; only the six unique figures remain.
    expect(screen.queryByText("Best Raw WPM")).toBeNull();
    expect(screen.queryByText("Estimated Words")).toBeNull();
  });

  it("uploads a profile picture from the header", async () => {
    const upload = vi.spyOn(usersApi, "uploadAvatar").mockResolvedValue({
      ...user,
      avatar_url: "/api/users/typist/avatar?v=1",
    });
    const { container } = renderProfile();

    await screen.findByText("Personal bests");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "me.png", {
      type: "image/png",
    });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(upload).toHaveBeenCalledWith(file));
    const avatar = await screen.findByAltText("typist profile picture");
    expect(avatar.getAttribute("src")).toBe("https://www.eyertype.com/api/users/typist/avatar?v=1");
    expect(useAuthStore.getState().user?.avatar_url).toBe(
      "/api/users/typist/avatar?v=1",
    );
  });

  it("updates and immediately reflects the display name without changing the username", async () => {
    const updatedUser = { ...user, display_name: "Speed Typist" };
    const update = vi.spyOn(usersApi, "updateDisplayName").mockResolvedValue(updatedUser);
    renderProfile();

    await screen.findByText("Personal bests");
    fireEvent.click(screen.getByRole("button", { name: "Change name" }));
    const input = screen.getByRole("textbox", { name: "Display name" });
    fireEvent.change(input, { target: { value: "  Speed Typist  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(update).toHaveBeenCalledWith("Speed Typist"));
    expect(await screen.findByRole("heading", { name: "Speed Typist" })).toBeInTheDocument();
    expect(screen.getByText("@typist")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Display name updated.");
    expect(useAuthStore.getState().user?.username).toBe("typist");
    expect(useAuthStore.getState().user?.display_name).toBe("Speed Typist");
  });
});
