import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { statsApi } from "../../api/endpoints";
import type { StatsHistoryResponse, User } from "../../lib/types";
import { useAuthStore } from "../../stores/authStore";
import DashboardPage from "../DashboardPage";

const user: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: true,
};

function historyResponse(
  overrides: Partial<StatsHistoryResponse> = {},
): StatsHistoryResponse {
  return {
    summary: {
      total_tests: 5,
      total_time_ms: 300000,
      total_chars: 1200,
      total_words: 240,
      total_errors: 24,
      avg_wpm: 42.6,
      best_wpm: 58,
      avg_accuracy: 96.7,
      best_accuracy: 100,
      last_test_at: new Date().toISOString(),
    },
    wpm_series: [],
    accuracy_series: [],
    activity: [],
    personal_bests: [],
    current_streak: 2,
    ...overrides,
  };
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user });
});

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
});

describe("DashboardPage", () => {
  it("keeps the dashboard available to guests with login and signup choices", () => {
    useAuthStore.setState({ user: null });
    const history = vi.spyOn(statsApi, "history");

    renderDashboard();

    expect(screen.getByText("Sign in to view your dashboard")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
    expect(history).not.toHaveBeenCalled();
  });

  it("uses saved account statistics and shows the annual activity tooltip", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const history = vi
      .spyOn(statsApi, "history")
      .mockResolvedValue(
        historyResponse({
          activity: [
            { date: yesterday, tests: 3, time_ms: 176000 },
            { date: today, tests: 2, time_ms: 124000 },
          ],
          current_streak: 2,
        }),
      );

    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Welcome back, typist" }),
    ).toBeInTheDocument();
    expect(history).toHaveBeenCalledWith(365);
    expect(screen.getAllByRole("article")).toHaveLength(4);
    const statGrid = screen.getByRole("region", { name: "Typing statistics" });
    expect(screen.getByText("Average WPM").closest("article")).toHaveTextContent(
      /43\s*WPM/,
    );
    expect(within(statGrid).getByText("Accuracy").closest("article")).toHaveTextContent(
      /96\.7\s*%/,
    );
    expect(screen.getByText("Daily streak").closest("article")).toHaveTextContent(
      /2\s*days/,
    );
    expect(screen.getByText("Tests completed").closest("article")).toHaveTextContent(
      /5\s*tests/,
    );
    expect(screen.getByRole("button", { name: /2 tests.*2m 4s typing/ })).toBeInTheDocument();
  });

  it("shows a real empty state when the account has no saved typing history", async () => {
    vi.spyOn(statsApi, "history").mockResolvedValue(
      historyResponse({
        summary: {
          ...historyResponse().summary,
          total_tests: 0,
          total_time_ms: 0,
          avg_wpm: 0,
          avg_accuracy: 0,
        },
        current_streak: 0,
      }),
    );

    renderDashboard();

    expect(await screen.findByText("No typing history yet")).toBeInTheDocument();
    expect(screen.getByText(/No saved tests for/)).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });
});
