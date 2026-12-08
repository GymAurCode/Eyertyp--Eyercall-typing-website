import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { seasonsApi } from "../../api/endpoints";
import type { TitleVisualInfo, User, UserTitlesResponse } from "../../lib/types";
import { useAuthStore } from "../../stores/authStore";
import TitleStudio from "../TitleStudio";

const user: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: true,
};

function title(overrides: Partial<TitleVisualInfo>): TitleVisualInfo {
  return {
    title_id: "global_s1_rank1",
    name: "S1 Global Champion",
    description: "Three verified requirements.",
    category: "seasonal",
    rarity: "seasonal",
    tier: "season_champion",
    color: "#ffd166",
    secondary_color: "#fff3b0",
    glow: "rgba(255,196,0,0.58)",
    animation: "gold-shine",
    season_number: 1,
    owned: false,
    expired: false,
    equipped: false,
    ...overrides,
  };
}

const champion = title({
  requirements: [
    {
      key: "season_hold_1",
      label: "Hold Global Rank #1 for 7 consecutive days",
      status: "completed",
      completed: true,
      progress: 7,
      target: 7,
      detail: "7 consecutive verified days at Global #1.",
    },
    {
      key: "season_top10_days",
      label: "Remain in the Global Top 10 for 15 days",
      status: "in_progress",
      completed: false,
      progress: 9,
      target: 15,
      detail: "9 of 15 verified days inside the Global Top 10.",
    },
    {
      key: "season_finish_1",
      label: "Finish the season at Global Rank #1",
      status: "pending",
      completed: false,
      progress: null,
      target: null,
      detail: "Final rank is recorded when the season ends on Dec 31, 2026.",
    },
  ],
  progress_completed: 1,
  progress_total: 3,
  next_check_at: "2026-12-31T00:00:00Z",
  next_check_label: "Season ends",
});

const response: UserTitlesResponse = {
  titles: [],
  catalog: [
    champion,
    title({
      title_id: "global_rank1",
      name: "Global No. 1",
      tier: "global_rank1",
      category: "leaderboard",
      requirements: [
        {
          key: "hold_rank_1",
          label: "Hold Global Rank #1 for 7 consecutive days",
          status: "in_progress",
          completed: false,
          progress: 4,
          target: 7,
          detail: "4 of 7 consecutive verified days at Global #1.",
        },
      ],
      progress_completed: 0,
      progress_total: 1,
      next_check_at: "2026-01-08T00:00:00Z",
      next_check_label: "Earliest award",
    }),
  ],
  equipped_title_id: null,
};

function renderStudio() {
  return render(
    <MemoryRouter>
      <TitleStudio />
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

describe("TitleStudio requirement checklist", () => {
  it("renders read-only checklist state from the server payload", async () => {
    vi.spyOn(seasonsApi, "myTitles").mockResolvedValue(response);

    const { container } = renderStudio();

    expect(
      await screen.findByRole("region", { name: "S1 Global Champion requirements" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("1/3 met").length).toBeGreaterThan(0);

    const completed = container.querySelector('li[data-status="completed"]');
    expect(completed).not.toBeNull();
    expect(completed).toHaveTextContent("Hold Global Rank #1 for 7 consecutive days");
    expect(completed).toHaveTextContent("Met");
    expect(completed!.querySelector("input")).toBeNull();

    const progress = container.querySelector('li[data-status="in_progress"]');
    expect(progress).toHaveTextContent("In progress");

    const pending = container.querySelector('li[data-status="pending"]');
    expect(pending).toHaveTextContent("Pending");

    const bars = screen.getAllByRole("progressbar");
    expect(bars[0]).toHaveAttribute("aria-valuenow", "1");
    expect(bars[0]).toHaveAttribute("aria-valuemax", "3");
    expect(screen.getAllByText(/Season ends/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Earliest award/).length).toBeGreaterThan(0);
  });

  it("shows a locked title with its partial progress", async () => {
    vi.spyOn(seasonsApi, "myTitles").mockResolvedValue(response);

    renderStudio();

    expect(
      await screen.findByRole("region", { name: "Global No. 1 requirements" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("0/1 met").length).toBeGreaterThan(0);
    expect(screen.getAllByText("In progress").length).toBeGreaterThan(0);
  });
});