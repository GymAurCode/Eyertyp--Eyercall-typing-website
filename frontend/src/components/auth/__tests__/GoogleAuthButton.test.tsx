import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GoogleAuthButton } from "../GoogleAuthButton";

afterEach(cleanup);

it("clearly reports Google sign-in unavailable without a configured client ID", () => {
  render(<GoogleAuthButton onCredential={vi.fn()} />);

  expect(screen.getByRole("status")).toHaveTextContent("Google sign-in is currently unavailable.");
  expect(document.querySelector('script[src="https://accounts.google.com/gsi/client"]')).toBeNull();
});
