import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GlassNavbar, { NAV_ITEMS } from "../GlassNavbar";
import { useAuthStore } from "../../../stores/authStore";
import { useSettingsStore } from "../../../stores/settingsStore";
import type { User } from "../../../lib/types";

const initialSettings = useSettingsStore.getState().settings;

const user: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: true,
};

describe("GlassNavbar theme picker", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ user: null });
    useSettingsStore.setState({
      settings: { ...initialSettings, theme: "monochrome" },
      loaded: true,
    });
    useSettingsStore.getState().apply();
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({ user: null });
    useSettingsStore.setState({ settings: initialSettings });
    useSettingsStore.getState().apply();
  });

  it("applies a theme chosen from the profile menu", () => {
    useAuthStore.setState({ user });
    render(
      <MemoryRouter>
        <GlassNavbar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /theme/i }));

    const group = screen.getByRole("group", { name: "Theme options" });
    const options = within(group).getAllByRole("menuitemradio");
    expect(options).toHaveLength(21);
    expect(within(group).getByRole("menuitemradio", { name: "Hacker" })).toBeInTheDocument();
    expect(within(group).getByRole("menuitemradio", { name: "Automatic" })).toBeInTheDocument();

    fireEvent.click(within(group).getByRole("menuitemradio", { name: "Hacker" }));

    expect(document.documentElement.dataset.theme).toBe("hacker");
    expect(useSettingsStore.getState().settings.theme).toBe("hacker");
  });

  it("moves theme and settings into the profile menu", () => {
    useAuthStore.setState({ user });
    render(
      <MemoryRouter>
        <GlassNavbar />
      </MemoryRouter>,
    );

    // The bar itself keeps only the account control, no standalone theme or
    // settings buttons.
    expect(screen.queryByRole("button", { name: /choose theme/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));

    expect(screen.getByRole("menuitem", { name: /profile/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /theme/i })).toBeInTheDocument();
    // Theme options stay collapsed until the theme row is opened.
    expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();
  });

  it("does not show What's New in desktop or mobile navigation", () => {
    useAuthStore.setState({ user });
    render(
      <MemoryRouter>
        <GlassNavbar />
      </MemoryRouter>,
    );

    expect(NAV_ITEMS.some((item) => item.label === "What's New")).toBe(false);
    expect(screen.queryByRole("link", { name: "What's New" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("navigation", { name: "Mobile" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "What's New" })).not.toBeInTheDocument();
  });
});