import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReleaseUpdatesPanel from "./ReleaseUpdatesPanel";

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => body,
  };
}

describe("Admin What's New management", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("previews and saves a manually authored draft", async () => {
    let created: Record<string, unknown> | null = null;
    let published = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (init?.method === "POST" && path.endsWith("/publish")) {
        published = true;
        return jsonResponse({ id: "release-1", status: "published" });
      }
      if (init?.method === "POST") {
        created = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({ id: "release-1", ...created });
      }
      return jsonResponse({
        items: created
          ? [{ id: "release-1", ...created, status: published ? "published" : "draft", updated_at: "2026-12-01T00:00:00Z", created_by: "admin", entries: [{ category: "Bug Fix", description: "Fixed typing results.", display_order: 0 }] }]
          : [],
        total: created ? 1 : 0,
        page: 1,
        page_size: 20,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const setError = vi.fn();

    render(<ReleaseUpdatesPanel setError={setError} />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByRole("button", { name: "Create update" }));
    fireEvent.change(screen.getByPlaceholderText("EyerType Performance Improvements"), {
      target: { value: "EyerType Improvements" },
    });
    fireEvent.change(screen.getByPlaceholderText("1.2.0"), {
      target: { value: "2.1.0" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Describe this change. Use - for bullet points."),
      { target: { value: "Fixed typing results." } },
    );

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("heading", { name: "Release preview" })).toBeTruthy();
    expect(screen.getByText("EyerType Improvements")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to editor" }));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => {
      expect(created).not.toBeNull();
    });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
    expect(created).toMatchObject({
      title: "EyerType Improvements",
      version: "2.1.0",
      entries: [{ category: "General Update", description: "Fixed typing results." }],
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Publish EyerType Improvements" }),
    );
    await waitFor(() => {
      expect(screen.getByText("published")).toBeTruthy();
    });
    expect(setError).not.toHaveBeenCalled();
  });
});
