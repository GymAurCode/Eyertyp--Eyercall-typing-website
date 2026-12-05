import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GlassNavbar from "../GlassNavbar";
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

  it("opens every theme and applies the chosen palette to the page", () => {
    render(
      <MemoryRouter>
        <GlassNavbar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /choose theme/i }));

    const menu = screen.getByRole("menu", { name: "Themes" });
    const options = within(menu).getAllByRole("menuitemradio");
    expect(options).toHaveLength(21);
    expect(within(menu).getByRole("menuitemradio", { name: "Hacker" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Automatic" })).toBeInTheDocument();

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Hacker" }));

    expect(document.documentElement.dataset.theme).toBe("hacker");
    expect(useSettingsStore.getState().settings.theme).toBe("hacker");
    expect(screen.queryByRole("menu", { name: "Themes" })).not.toBeInTheDocument();
  });

  it("keeps theme choices out of the profile menu", () => {
    useAuthStore.setState({ user });
    render(
      <MemoryRouter>
        <GlassNavbar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));

    expect(screen.getByRole("menuitem", { name: /profile/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();
  });
});