import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import LoginPage from "../LoginPage";

const turnstileMock = vi.hoisted(() => ({ required: false }));

vi.mock("../../lib/turnstile", () => ({
  isTurnstileEnabled: false,
  get isTurnstileRequired() {
    return turnstileMock.required;
  },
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  turnstileMock.required = false;
  useAuthStore.setState({ user: null, error: null });
});

it("takes the user to the dashboard after a successful login", async () => {
  let resolveLogin: (success: boolean) => void = () => {};
  const login = vi.spyOn(useAuthStore.getState(), "login").mockImplementation(
    () => new Promise((resolve) => { resolveLogin = resolve; }),
  );
  let dashboardMounts = 0;
  function Dashboard() {
    dashboardMounts += 1;
    return <h1>Dashboard</h1>;
  }

  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/" element={<h1>Home</h1>} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText("Username or email"), {
    target: { value: "typist" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "correct-horse" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(screen.queryByText("Your account is ready. It’s good to have you back.")).not.toBeInTheDocument();
  await act(async () => { resolveLogin(true); });
  expect(await screen.findByText("Your account is ready. It’s good to have you back.")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Dashboard" }, { timeout: 3500 })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Home" })).not.toBeInTheDocument();
  expect(login).toHaveBeenCalledTimes(1);
  expect(dashboardMounts).toBe(1);
});

it("submits the real Turnstile token with a password login", async () => {
  const login = vi.spyOn(useAuthStore.getState(), "login").mockResolvedValue(true);
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "typist" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  expect(login).toHaveBeenCalledWith("typist", "password123", "turnstile-token");
});

it("shows Google-auth success only after the backend action confirms the session", async () => {
  const googleLogin = vi.spyOn(useAuthStore.getState(), "googleLogin").mockResolvedValue({
    access_token: "access",
    refresh_token: "refresh",
    token_type: "bearer",
    user: {
      id: "user-1",
      username: "typist",
      email: "typist@example.com",
      role: "user",
      avatar_url: null,
      created_at: "2026-01-01T00:00:00Z",
      is_email_verified: true,
    },
  });
  const manualLogin = vi.spyOn(useAuthStore.getState(), "login");

  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

  expect(googleLogin).toHaveBeenCalledWith("google-id-token", "turnstile-token");
  expect(await screen.findByText("Your Google account is securely connected. You’re ready to continue.")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Dashboard" }, { timeout: 3500 })).toBeInTheDocument();
  expect(manualLogin).not.toHaveBeenCalled();
});

it("waits for a fresh Turnstile token before posting Google login", async () => {
  turnstileMock.required = true;
  const googleLogin = vi.spyOn(useAuthStore.getState(), "googleLogin").mockResolvedValue(null);
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  expect(googleLogin).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Complete security check" }));
  await vi.waitFor(() =>
    expect(googleLogin).toHaveBeenCalledWith(
      "google-id-token",
      "turnstile-token",
    ),
  );
});

it("keeps Google authentication failures on the login form without success animation", async () => {
  vi.spyOn(useAuthStore.getState(), "googleLogin").mockResolvedValue(null);
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Google sign-in could not be completed");
  expect(screen.queryByRole("heading", { name: "Welcome to EyerType" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
});

it("does not show success or redirect when manual login is rejected", async () => {
  vi.spyOn(useAuthStore.getState(), "login").mockResolvedValue(false);

  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "typist" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "incorrect" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText("Welcome to EyerType")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
});
