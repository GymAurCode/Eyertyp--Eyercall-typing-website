import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { authApi } from "../../api/endpoints";
import ForgotPasswordPage from "../ForgotPasswordPage";
import ResetPasswordPage from "../ResetPasswordPage";

vi.mock("../../lib/turnstile", () => ({
  isTurnstileEnabled: false,
  isTurnstileRequired: false,
  loadTurnstileScript: vi.fn(),
  turnstileSiteKey: vi.fn(),
  turnstileTheme: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("submits a password reset request and shows the generic inbox state", async () => {
  const request = vi
    .spyOn(authApi, "requestPasswordReset")
    .mockResolvedValue({ message: "If an account matches that email, a link will be sent." });

  render(
    <MemoryRouter initialEntries={["/forgot-password"]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "typist@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

  expect(
    await screen.findByText(/If an account matches that email/),
  ).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith({
    email: "typist@example.com",
    turnstile_token: null,
  });
});

it("resets a password with the email token and exposes password visibility", async () => {
  const reset = vi.spyOn(authApi, "resetPassword").mockResolvedValue({
    message: "Password updated",
  });

  render(
    <MemoryRouter initialEntries={["/reset-password?token=valid-token"]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Routes>
    </MemoryRouter>,
  );

  const password = screen.getByLabelText("New password");
  fireEvent.change(password, { target: { value: "new-password" } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "new-password" },
  });
  fireEvent.click(screen.getAllByRole("button", { name: "Show password" })[0]);
  expect(password).toHaveAttribute("type", "text");

  fireEvent.click(screen.getByRole("button", { name: "Update password" }));
  expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
  expect(reset).toHaveBeenCalledWith({
    token: "valid-token",
    password: "new-password",
  });
});

it("offers a fresh link when the reset token is expired", async () => {
  vi.spyOn(authApi, "resetPassword").mockRejectedValue(
    new Error("This password reset link is invalid or has expired."),
  );

  render(
    <MemoryRouter initialEntries={["/reset-password?token=expired-token"]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/forgot-password" element={<h1>Forgot password</h1>} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText("New password"), {
    target: { value: "new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Update password" }));
  fireEvent.click(await screen.findByRole("link", { name: "Request a fresh reset link" }));
  expect(await screen.findByRole("heading", { name: "Forgot password" })).toBeInTheDocument();
});
