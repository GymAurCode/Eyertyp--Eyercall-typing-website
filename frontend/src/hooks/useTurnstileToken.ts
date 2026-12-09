import { useCallback, useEffect, useRef, useState } from "react";

interface PendingToken {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

export function useTurnstileToken() {
  const [token, setToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingToken | null>(null);

  const onToken = useCallback((value: string | null) => {
    tokenRef.current = value;
    setToken(value);
    if (!value || !pendingRef.current) return;

    const pending = pendingRef.current;
    pendingRef.current = null;
    clearTimeout(pending.timeout);
    pending.resolve(value);
  }, []);

  const reset = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
    setResetSignal((value) => value + 1);
  }, []);

  const getFreshToken = useCallback((): Promise<string> => {
    if (!tokenRef.current) {
      return Promise.reject(new Error("Complete the security check first."));
    }
    if (pendingRef.current) {
      return Promise.reject(new Error("A security check is already in progress."));
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (pendingRef.current?.resolve !== resolve) return;
        pendingRef.current = null;
        reject(new Error("A fresh security token was not received."));
      }, 60_000);
      pendingRef.current = { resolve, reject, timeout };
      reset();
    });
  }, [reset]);

  useEffect(() => () => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    clearTimeout(pending.timeout);
    pending.reject(new Error("Security check was interrupted."));
  }, []);

  return { token, resetSignal, onToken, reset, getFreshToken };
}
