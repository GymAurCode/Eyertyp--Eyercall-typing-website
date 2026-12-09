import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { GoogleAuthButton } from "../GoogleAuthButton";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
  delete window.google;
});

it("clearly reports Google sign-in unavailable without a configured client ID", () => {
  render(<GoogleAuthButton onCredential={vi.fn()} />);

  expect(screen.getByRole("status")).toHaveTextContent(/Google sign-in is not configured/);
  expect(document.querySelector('script[src="https://accounts.google.com/gsi/client"]')).toBeNull();
});

it("uses the configured client ID and Google's branded Continue with Google button", async () => {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "public-web-client-id");
  vi.resetModules();
  const renderButton = vi.fn();
  const initialize = vi.fn();
  window.google = {
    accounts: {
      id: { initialize, renderButton },
    },
  };
  const { GoogleAuthButton: ConfiguredGoogleAuthButton } = await import("../GoogleAuthButton");
  render(<ConfiguredGoogleAuthButton onCredential={vi.fn()} />);

  await waitFor(() => expect(renderButton).toHaveBeenCalledTimes(1));
  expect(initialize).toHaveBeenCalledWith(
    expect.objectContaining({ client_id: "public-web-client-id" }),
  );
  expect(renderButton.mock.calls[0][1]).toEqual(
    expect.objectContaining({
      theme: "outline",
      text: "continue_with",
      shape: "pill",
    }),
  );
});

it("does not submit a credential when the Google prompt is cancelled", async () => {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "public-web-client-id");
  vi.resetModules();
  const initialize = vi.fn();
  const onCredential = vi.fn();
  window.google = {
    accounts: {
      id: { initialize, renderButton: vi.fn() },
    },
  };
  const { GoogleAuthButton: ConfiguredGoogleAuthButton } = await import("../GoogleAuthButton");
  render(<ConfiguredGoogleAuthButton onCredential={onCredential} />);

  await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
  initialize.mock.calls[0][0].callback({});
  expect(onCredential).not.toHaveBeenCalled();
});
