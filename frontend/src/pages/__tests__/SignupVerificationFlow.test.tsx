import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { authApi } from "../../api/endpoints";
import type { User } from "../../lib/types";
import { useAuthStore } from "../../stores/authStore";
import RegisterPage from "../RegisterPage";
import VerifyEmailPage from "../VerifyEmailPage";

vi.mock("../../lib/turnstile", () => ({
  isTurnstileEnabled: false,
  isTurnstileRequired: false,
  loadTurnstileScript: vi.fn(),
  turnstileSiteKey: vi.fn(),
  turnstileTheme: vi.fn(),
}));

vi.mock("../../components/auth/GoogleAuthButton", () => ({
  GoogleAuthButton: ({
    onCredential,
    busy,
  }: {
    onCredential: (credential: string) => void;
    busy?: boolean;
  }) => (
    <button type="button" disabled={busy} onClick={() => onCredential("google-id-token")}>
      Continue with Google
    </button>
  ),
}));
vi.mock("../../components/auth/TurnstileWidget", () => ({
  TurnstileWidget: ({ onToken }: { onToken: (token: string) => void }) => (
    <button type="button" onClick={() => onToken("turnstile-token")}>Complete security check</button>
  ),
}));

const user: User = {
  id: "user-1",
  username: "typist",
  email: "typist@example.com",
  role: "user",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  is_email_verified: false,
};

function DashboardProbe() {
  const location = useLocation();
  return (
    <>
      <h1>Dashboard</h1>
      <p>{location.search}</p>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.setState({ user: null, error: null });
});

it("sends a new registrant to the inbox screen and preserves the return path", async () => {
  const register = vi.spyOn(useAuthStore.getState(), "register").mockImplementation(async () => {
    useAuthStore.setState({ user });
    return true;
  });
  vi.spyOn(authApi, "verificationStatus").mockResolvedValue({
    email: user.email,
    is_email_verified: false,
    email_verified_at: null,
    resend_available_seconds: 45,
  });

  render(
    <MemoryRouter
      initialEntries={[
        { pathname: "/register", state: { returnTo: "/dashboard?tab=stats" } },
      ]}
    >
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/dashboard" element={<DashboardProbe />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: "typist" },
  });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: user.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "strong-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: "strong-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

  expect(register).toHaveBeenCalledWith(
    "typist",
    user.email,
    "strong-password",
    "turnstile-token",
  );
  expect(await screen.findByRole("heading", { name: "Check your inbox" })).toBeInTheDocument();
  expect(screen.getByText("t••••t@example.com")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Skip for now" }));
  expect(await screen.findByRole("heading", { name: "Dashboard" }, { timeout: 3500 })).toBeInTheDocument();
  expect(screen.getByText("?tab=stats")).toBeInTheDocument();
});

it("completes Google sign-up only after the backend confirms a verified account", async () => {
  const googleLogin = vi.spyOn(useAuthStore.getState(), "googleLogin").mockResolvedValue({
    access_token: "access",
    refresh_token: "refresh",
    token_type: "bearer",
    user: { ...user, is_email_verified: true },
  });
  render(
    <MemoryRouter initialEntries={[{ pathname: "/register", state: { returnTo: "/dashboard?tab=stats" } }]}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<DashboardProbe />} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

  expect(googleLogin).toHaveBeenCalledWith("google-id-token", "turnstile-token");
  expect(await screen.findByText("Your verified Google account is ready. Welcome to EyerType.")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Dashboard" }, { timeout: 3500 })).toBeInTheDocument();
  expect(screen.getByText("?tab=stats")).toBeInTheDocument();
});

it("routes a new Google account to inbox verification without an authenticated session", async () => {
  vi.spyOn(useAuthStore.getState(), "googleLogin").mockResolvedValue({
    status: "verification_required",
    message: "Check your email to verify your EyerType account.",
    email: user.email,
    resend_available_seconds: 45,
  });

  render(
    <MemoryRouter initialEntries={["/register"]}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

  expect(await screen.findByRole("heading", { name: "Check your inbox" })).toBeInTheDocument();
  expect(screen.getByText("t••••t@example.com")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Resend in 0:45/ })).toBeDisabled();
  expect(useAuthStore.getState().user).toBeNull();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
});

it("continues to the validated destination after successful email verification", async () => {
  const verifiedUser = { ...user, is_email_verified: true };
  useAuthStore.setState({ user });
  vi.spyOn(authApi, "verifyEmail").mockResolvedValue({
    message: "Email verified successfully",
    is_email_verified: true,
  });
  vi.spyOn(useAuthStore.getState(), "refreshUser").mockImplementation(async () => {
    useAuthStore.setState({ user: verifiedUser });
    return verifiedUser;
  });

  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: "/verify-email",
          search: "?token=verified-token",
          state: { returnTo: "/dashboard?tab=stats" },
        },
      ]}
    >
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/dashboard" element={<DashboardProbe />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByText("Your email address is confirmed. Your EyerType account is ready.")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Dashboard" }, { timeout: 3500 })).toBeInTheDocument();
  expect(screen.getByText("?tab=stats")).toBeInTheDocument();
});

it("keeps an invalid verification response out of the success animation", async () => {
  vi.spyOn(authApi, "verifyEmail").mockRejectedValue(new Error("This verification link is invalid or has expired."));
  render(
    <MemoryRouter initialEntries={["/verify-email?token=expired"]}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/dashboard" element={<DashboardProbe />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent("invalid or has expired");
  expect(screen.queryByText("Your email address is confirmed. Your EyerType account is ready.")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
});
