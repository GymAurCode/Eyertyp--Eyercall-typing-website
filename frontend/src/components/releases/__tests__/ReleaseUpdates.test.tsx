import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ReleaseUpdatesProvider } from "../ReleaseUpdatesProvider";
import { SafeReleaseDescription } from "../ReleaseContent";
import { useAuthStore } from "../../../stores/authStore";
import { clearTokens } from "../../../api/client";

const release = {
  id: "release-1",
  title: "A new release",
  version: "2.0.0",
  status: "published" as const,
  is_featured: false,
  release_date: "2026-12-01T00:00:00Z",
  published_at: "2026-12-01T00:00:00Z",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  entries: [
    {
      category: "Improvement" as const,
      description: "**Faster** typing results.",
      display_order: 0,
    },
  ],
};

describe("What's New rendering", () => {
  beforeEach(() => {
    localStorage.clear();
    clearTokens();
    useAuthStore.setState({ user: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders authored descriptions as safe text and basic formatting", () => {
    const { container } = render(
      <SafeReleaseDescription text={"**Bold**\n- First item\n<script>alert(1)</script>"} />,
    );

    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    expect(container.querySelector("ul li")?.textContent).toBe("First item");
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("shows a guest release once and persists acknowledgement locally", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body ?? "{}")) as {
        read_ids?: string[];
      };
      const read = request.read_ids?.includes(release.id) ?? false;
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => ({
          unread_count: read ? 0 : 1,
          latest_unread: read ? null : release,
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <ReleaseUpdatesProvider>
          <span>Website content</span>
        </ReleaseUpdatesProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "A new release", level: 1 }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(JSON.parse(localStorage.getItem("eyertype.releaseUpdates.read.v1") ?? "[]"))
      .toContain(release.id);
    await waitFor(() => {
      const lastRequest = fetchMock.mock.calls.at(-1);
      expect(JSON.parse(String(lastRequest?.[1]?.body)).read_ids).toContain(release.id);
    });
  });
});
