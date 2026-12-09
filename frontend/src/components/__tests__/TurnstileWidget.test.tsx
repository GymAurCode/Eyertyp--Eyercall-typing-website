import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as turnstileLib from "../../lib/turnstile";
import { TurnstileWidget } from "../auth/TurnstileWidget";

type RenderOptions = Parameters<NonNullable<Window["turnstile"]>["render"]>[1];

function fakeTurnstile() {
  const renders: RenderOptions[] = [];
  const api = {
    render: vi.fn((_el: HTMLElement, opts: RenderOptions) => {
      renders.push(opts);
      return `widget-${renders.length}`;
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
  (window as unknown as { turnstile: typeof api }).turnstile = api;
  return { api, renders };
}

describe("TurnstileWidget", () => {
  beforeEach(() => {
    // The widget renders only when a site key is configured; the key itself is
    // read from the build env, so stub the module contract instead.
    vi.spyOn(turnstileLib, "isTurnstileEnabled", "get").mockReturnValue(true);
    vi.spyOn(turnstileLib, "isTurnstileRequired", "get").mockReturnValue(true);
    vi.spyOn(turnstileLib, "turnstileSiteKey").mockReturnValue("1x00000000000000000000AA");
    vi.spyOn(turnstileLib, "loadTurnstileScript").mockResolvedValue(undefined);
    delete (window as unknown as { turnstile?: unknown }).turnstile;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as { turnstile?: unknown }).turnstile;
  });

  it("renders with the site key and the given action", async () => {
    const { api, renders } = fakeTurnstile();
    render(<TurnstileWidget action="login" onToken={() => {}} />);

    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1));
    expect(renders[0].sitekey).toBe("1x00000000000000000000AA");
    expect(renders[0].action).toBe("login");
    expect(renders[0].size).toBe("flexible");
  });

  it("forwards the token and clears it when the challenge expires", async () => {
    const { renders } = fakeTurnstile();
    const onToken = vi.fn();
    render(<TurnstileWidget action="register" onToken={onToken} />);

    await waitFor(() => expect(renders.length).toBe(1));
    renders[0].callback?.("token-abc");
    expect(onToken).toHaveBeenCalledWith("token-abc");

    renders[0]["expired-callback"]?.();
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired/i);
  });

  it("resets the widget after a consumed token", async () => {
    const { api, renders } = fakeTurnstile();
    const onToken = vi.fn();
    const { rerender } = render(
      <TurnstileWidget action="login" onToken={onToken} resetSignal={0} />,
    );
    await waitFor(() => expect(renders.length).toBe(1));

    rerender(<TurnstileWidget action="login" onToken={onToken} resetSignal={1} />);
    await waitFor(() => expect(api.reset).toHaveBeenCalledWith("widget-1"));
    expect(onToken).toHaveBeenLastCalledWith(null);
  });

  it("does not rebuild the challenge when the parent re-renders", async () => {
    const { api, renders } = fakeTurnstile();
    const { rerender } = render(<TurnstileWidget action="login" onToken={() => {}} />);
    await waitFor(() => expect(renders.length).toBe(1));

    // A fresh callback identity on every render must not destroy the widget,
    // which would throw away the token the visitor just earned.
    rerender(<TurnstileWidget action="login" onToken={() => {}} />);
    rerender(<TurnstileWidget action="login" onToken={() => {}} />);

    expect(api.render).toHaveBeenCalledTimes(1);
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("shows the failure and lets the visitor retry", async () => {
    const { api, renders } = fakeTurnstile();
    render(<TurnstileWidget action="login" onToken={() => {}} />);
    await waitFor(() => expect(renders.length).toBe(1));

    renders[0]["error-callback"]?.();
    expect(await screen.findByRole("alert")).toHaveTextContent(/failed to load/i);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(2));
  });

  it("offers a retry when the challenge script cannot load", async () => {
    vi.spyOn(turnstileLib, "loadTurnstileScript").mockRejectedValue(new Error("blocked"));
    render(<TurnstileWidget action="login" onToken={() => {}} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be loaded/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeEnabled();
  });

  it("renders nothing when no site key is configured", () => {
    vi.spyOn(turnstileLib, "isTurnstileEnabled", "get").mockReturnValue(false);
    vi.spyOn(turnstileLib, "isTurnstileRequired", "get").mockReturnValue(false);
    const { container } = render(<TurnstileWidget action="login" onToken={() => {}} />);
    expect(container.querySelector(".turnstile")).toBeNull();
  });

  it("fails closed with an error when the production site key is missing", async () => {
    vi.spyOn(turnstileLib, "isTurnstileEnabled", "get").mockReturnValue(false);
    vi.spyOn(turnstileLib, "isTurnstileRequired", "get").mockReturnValue(true);
    render(<TurnstileWidget action="login" onToken={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeEnabled();
  });
});