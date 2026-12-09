import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useTurnstileToken } from "../useTurnstileToken";

it("invalidates the previous token and resolves only with the next challenge token", async () => {
  const { result } = renderHook(() => useTurnstileToken());
  act(() => result.current.onToken("previous-token"));

  let pending!: Promise<string>;
  act(() => {
    pending = result.current.getFreshToken();
  });
  expect(result.current.token).toBeNull();
  expect(result.current.resetSignal).toBe(1);

  let freshToken = "";
  await act(async () => {
    result.current.onToken("fresh-token");
    freshToken = await pending;
  });

  expect(freshToken).toBe("fresh-token");
  expect(result.current.token).toBe("fresh-token");
});

it("does not start a refresh when there is no completed challenge token", async () => {
  const { result } = renderHook(() => useTurnstileToken());

  await expect(result.current.getFreshToken()).rejects.toThrow(
    "Complete the security check first.",
  );
  expect(result.current.resetSignal).toBe(0);
});
