import { create } from "zustand";
import { authApi } from "../api/endpoints";
import type { User } from "../lib/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  login: (identifier: string, password: string) => Promise<boolean>;
  register: (username: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  setUser: (user: User | null) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  initialized: false,
  error: null,

  login: async (identifier, password) => {
    set({ loading: true, error: null });
    try {
      const token = await authApi.login({ identifier, password });
      set({ user: token.user, loading: false, initialized: true });
      return true;
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
      return false;
    }
  },

  register: async (username, email, password) => {
    set({ loading: true, error: null });
    try {
      const token = await authApi.register({ username, email, password });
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

  setUser: (user) => set({ user }),
  clearError: () => set({ error: null }),
}));