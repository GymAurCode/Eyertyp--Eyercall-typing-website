import { create } from "zustand";
import { authApi } from "../api/endpoints";
import type { User } from "../lib/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  login: (identifier: string, password: string, turnstileToken?: string | null) => Promise<boolean>;
  googleLogin: (credential: string) => Promise<boolean>;
  register: (
    username: string,
    email: string,
    password: string,
    turnstileToken?: string | null,
  ) => Promise<boolean>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  /** Re-read the account without toggling the global loading flag. */
  refreshUser: () => Promise<User | null>;
  setUser: (user: User | null) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  loading: false,
  initialized: false,
  error: null,

  login: async (identifier, password, turnstileToken) => {
    set({ loading: true, error: null });
    try {
      const token = await authApi.login({
        identifier,
        password,
        turnstile_token: turnstileToken ?? null,
      });
      set({ user: token.user, loading: false, initialized: true });
      return true;
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
      return false;
    }
  },

  googleLogin: async (credential) => {
    set({ loading: true, error: null });
    try {
      const token = await authApi.googleLogin(credential);
      set({ user: token.user, loading: false, initialized: true });
      return true;
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
      return false;
    }
  },

  register: async (username, email, password, turnstileToken) => {
    set({ loading: true, error: null });
    try {
      const token = await authApi.register({
        username,
        email,
        password,
        turnstile_token: turnstileToken ?? null,
      });
      set({ user: token.user, loading: false, initialized: true });
      return true;
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
      return false;
    }
  },

  logout: async () => {
    await authApi.logout();
    set({ user: null });
  },

  fetchMe: async () => {
    set({ loading: true });
    try {
      const user = await authApi.me();
      set({ user, loading: false, initialized: true });
    } catch {
      set({ user: null, loading: false, initialized: true });
    }
  },

  refreshUser: async () => {
    try {
      const user = await authApi.me();
      set({ user });
      return user;
    } catch {
      return get().user;
    }
  },

  setUser: (user) => set({ user }),
  clearError: () => set({ error: null }),
}));
