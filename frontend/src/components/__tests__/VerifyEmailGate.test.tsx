import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { authApi } from "../../api/endpoints";
import type { User } from "../../lib/types";
import { useAuthStore } from "../../stores/authStore";
import { useVerificationPromptStore } from "../../stores/verificationPrompt";
import { VerifyEmailGate } from "../auth/VerifyEmailGate";

const baseUser: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: false,
};

function renderGate(path = "/leaderboard") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <VerifyEmailGate />
    </MemoryRouter>,
  );
}

describe("VerifyEmailGate", () => {
  beforeEach(() => {
    vi.spyOn(authApi, "verificationStatus").mockResolvedValue({
      email: baseUser.email,
      is_email_verified: false,
      email_verified_at: null,
      resend_available_seconds: 42,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null });
    useVerificationPromptStore.getState().reset();
  });

  it("prompts an unverified account on load", async () => {
    useAuthStore.setState({ user: baseUser });
    renderGate();

    expect(await screen.findByText("Verify Your Email Address")).toBeTruthy();
    expect(screen.getByText("typist@example.com")).toBeTruthy();
    expect(await screen.findByText(/Resend in 0:42/)).toBeTruthy();
  });

  it("stays closed for a verified account", () => {
    useAuthStore.setState({ user: { ...baseUser, is_email_verified: true } });
    renderGate();

    expect(screen.queryByText("Verify Your Email Address")).toBeNull();
  });

  it("does not duplicate when a gated action raises it again", async () => {
    useAuthStore.setState({ user: baseUser });
    renderGate();
    await screen.findByText("Verify Your Email Address");

    useVerificationPromptStore.getState().dismiss();
    await waitFor(() =>
      expect(screen.queryByText("Verify Your Email Address")).toBeNull(),
    );

    useVerificationPromptStore.getState().raise();
    await screen.findByText("Verify Your Email Address");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("remembers a dismissed prompt while the tab stays open", async () => {
    useAuthStore.setState({ user: baseUser });
    renderGate();
    await screen.findByText("Verify Your Email Address");

    fireEvent.click(screen.getByLabelText("Close dialog"));

    await waitFor(() =>
      expect(screen.queryByText("Verify Your Email Address")).toBeNull(),
    );
    expect(useVerificationPromptStore.getState().dismissed).toBe(true);
  });

  it("never mounts on the verification landing page", () => {
    useAuthStore.setState({ user: baseUser });
    renderGate("/verify-email");

    expect(screen.queryByText("Verify Your Email Address")).toBeNull();
  });

  it.each([
    "/login",
    "/register",
    "/resend-verification",
    "/forgot-password",
    "/reset-password",
  ])("does not cover the standalone auth route %s", (path) => {
    useAuthStore.setState({ user: baseUser });
    renderGate(path);

    expect(screen.queryByText("Verify Your Email Address")).toBeNull();
  });
});
