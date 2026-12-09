import { api, clearTokens, getRefreshToken, setTokens } from "./client";
import type { AchievementListResponse, AnalyticsResponse, AppSettings, HistoryResponse, LeaderboardResponse, PrestigeHistoryItem, PrestigeInfo, PrestigeTierDef, ProfileResponse, PublicPlayerProfile, SeasonListResponse, StatsHistoryResponse, TestCompleteResponse, TestResult, TestStartResponse, TokenResponse, User, UserTitlesResponse } from "../lib/types";

// --- auth ---
export interface EmailVerificationStatus {
  email: string;
  is_email_verified: boolean;
  email_verified_at: string | null;
  resend_available_seconds: number;
}

export interface SendVerificationResult {
  message: string;
  email: string;
  resend_available_seconds: number;
}

export interface GoogleVerificationRequired {
  status: "verification_required";
  message: string;
  email: string;
  resend_available_seconds: number;
}

export type GoogleAuthResult = TokenResponse | GoogleVerificationRequired;

export const authApi = {
  register: (data: {
    username: string;
    email: string;
    password: string;
    turnstile_token?: string | null;
  }) =>
    api.post<TokenResponse>("/api/auth/register", data).then((t) => {
      setTokens(t.access_token, t.refresh_token);
      return t;
    }),
  login: (data: {
    identifier: string;
    password: string;
    turnstile_token?: string | null;
  }) =>
    api.post<TokenResponse>("/api/auth/login", data).then((t) => {
      setTokens(t.access_token, t.refresh_token);
      return t;
    }),
  googleLogin: (credential: string, turnstileToken?: string | null) =>
    api.post<GoogleAuthResult>("/api/auth/google", {
      credential,
      turnstile_token: turnstileToken ?? null,
    }).then((result) => {
      if ("access_token" in result) {
        setTokens(result.access_token, result.refresh_token);
      }
      return result;
    }),
  sendVerification: (turnstileToken?: string | null) =>
    api.post<SendVerificationResult>("/api/auth/send-verification", {
      turnstile_token: turnstileToken ?? null,
    }),
  /**
   * Exchange a verification link token. Never authenticated: a visitor opening
   * the link on another device has no session, and a stale one must not turn
   * this into a 401 -> refresh -> retry dance.
   */
  verifyEmail: (token: string, signal?: AbortSignal) =>
    api.get<{
      message: string;
      is_email_verified: boolean;
      access_token?: string;
      refresh_token?: string;
      user?: User;
    }>(
      `/api/auth/verify-email?token=${encodeURIComponent(token)}`,
      { auth: false, signal },
    ).then((result) => {
      if (result.access_token && result.refresh_token) {
        setTokens(result.access_token, result.refresh_token);
      }
      return result;
    }),
  verificationStatus: () =>
    api.get<EmailVerificationStatus>("/api/auth/email-verification-status"),
  changeEmail: (data: {
    email: string;
    password: string;
    turnstile_token?: string | null;
  }) => api.post<SendVerificationResult>("/api/auth/change-email", data),
  requestPasswordReset: (data: {
    email: string;
    turnstile_token?: string | null;
  }) => api.post<{ message: string }>("/api/auth/password-reset/request", data),
  resetPassword: (data: { token: string; password: string }) =>
    api.post<{ message: string }>("/api/auth/password-reset/confirm", data),
  logout: async () => {
    const refresh = getRefreshToken();
    if (refresh) {
      try {
        await api.post("/api/auth/logout", { refresh_token: refresh });
      } catch {
        /* ignore */
      }
    }
    clearTokens();
  },
  me: () => api.get<User>("/api/users/me"),
};

// --- tests ---
export interface TestStartPayload {
  mode: "time" | "words" | "quote" | "custom";
  duration_seconds?: number;
  word_count?: number;
  language?: string;
  punctuation?: boolean;
  numbers?: boolean;
  stop_on_error?: boolean;
}

export const testApi = {
  start: (payload: TestStartPayload) => api.post<TestStartResponse>("/api/tests/start", payload),
  complete: (sessionId: string, keystrokes: Array<{ k: string; t: "c" | "b"; ms: number }>) =>
    api.post<TestCompleteResponse>(`/api/tests/${sessionId}/complete`, {
      keystrokes,
    }),
  history: (params: {
    page?: number;
    page_size?: number;
    mode?: string;
    duration_seconds?: number;
    word_count?: number;
    sort?: string;
    min_wpm?: number;
    max_wpm?: number;
    min_accuracy?: number;
    max_accuracy?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    if (params.mode) qs.set("mode", params.mode);
    if (params.duration_seconds != null) qs.set("duration_seconds", String(params.duration_seconds));
    if (params.word_count != null) qs.set("word_count", String(params.word_count));
    if (params.sort) qs.set("sort", params.sort);
    if (params.min_wpm != null) qs.set("min_wpm", String(params.min_wpm));
    if (params.max_wpm != null) qs.set("max_wpm", String(params.max_wpm));
    if (params.min_accuracy != null) qs.set("min_accuracy", String(params.min_accuracy));
    if (params.max_accuracy != null) qs.set("max_accuracy", String(params.max_accuracy));
    return api.get<HistoryResponse>(`/api/tests/history?${qs.toString()}`);
  },
  detail: (resultId: string) => api.get<TestResult>(`/api/tests/${resultId}`),
};

// --- leaderboards ---
export const leaderboardApi = {
  get: (params: {
    mode: string;
    duration_seconds?: number;
    word_count?: number;
    period: string;
    limit?: number;
    language?: string;
    season_id?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set("mode", params.mode);
    if (params.duration_seconds != null) qs.set("duration_seconds", String(params.duration_seconds));
    if (params.word_count != null) qs.set("word_count", String(params.word_count));
    qs.set("period", params.period);
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.language) qs.set("language", params.language);
    if (params.season_id) qs.set("season_id", params.season_id);
    return api.get<LeaderboardResponse>(`/api/leaderboards/?${qs.toString()}`);
  },
  configs: () => api.get<{ configs: Array<{ mode: string; duration_seconds?: number; word_count?: number }>; periods: string[] }>("/api/leaderboards/configs"),
};

export const seasonsApi = {
  list: () => api.get<SeasonListResponse>("/api/seasons"),
  myTitles: () => api.get<UserTitlesResponse>("/api/seasons/titles/me"),
  equipTitle: (title_id: string | null) =>
    api.patch<{ equipped_title_id: string | null }>("/api/seasons/titles/me/equipped", { title_id }),
};

// --- stats ---
export const statsApi = {
  history: (days = 30) => api.get<StatsHistoryResponse>(`/api/stats/history?days=${days}`),
  summary: () => api.get<StatsHistoryResponse["summary"]>("/api/stats"),
  analytics: (params?: {
    period?: string;
    days?: number;
    mode?: string;
    duration_seconds?: number;
    word_count?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.period) qs.set("period", params.period);
    if (params?.days) qs.set("days", String(params.days));
    if (params?.mode) qs.set("mode", params.mode);
    if (params?.duration_seconds != null) qs.set("duration_seconds", String(params.duration_seconds));
    if (params?.word_count != null) qs.set("word_count", String(params.word_count));
    const q = qs.toString();
    return api.get<AnalyticsResponse>(`/api/stats/analytics${q ? `?${q}` : ""}`);
  },
};

// --- users / profile ---
export const usersApi = {
  profile: (username: string) => api.get<ProfileResponse>(`/api/users/${encodeURIComponent(username)}`),
  updateDisplayName: (display_name: string) =>
    api.patch<User>("/api/users/me/display-name", { display_name }),
  uploadAvatar: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return api.post<User>("/api/users/me/avatar", body);
  },
  removeAvatar: () => api.delete<User>("/api/users/me/avatar"),
};

// --- players (leaderboard panel) ---
export const playersApi = {
  publicProfile: (username: string, params?: {
    mode?: string;
    duration_seconds?: number;
    word_count?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.mode) qs.set("mode", params.mode);
    if (params?.duration_seconds != null) qs.set("duration_seconds", String(params.duration_seconds));
    if (params?.word_count != null) qs.set("word_count", String(params.word_count));
    const q = qs.toString();
    return api.get<PublicPlayerProfile>(`/api/users/${encodeURIComponent(username)}/public${q ? `?${q}` : ""}`);
  },
};

// --- settings ---
export const settingsApi = {
  get: () => api.get<AppSettings>("/api/settings"),
  patch: (patch: Partial<AppSettings>) => api.patch<AppSettings>("/api/settings", patch),
};

// --- achievements ---
export const achievementsApi = {
  mine: () => api.get<AchievementListResponse>("/api/achievements"),
};

// --- learning (Typing Academy) ---
export interface TestMetrics {
  wpm: number;
  accuracy: number;
  consistency: number;
  errors: number;
  correct_chars: number;
  incorrect_chars: number;
  extra_chars: number;
  elapsed_ms: number;
}

export const learningApi = {
  dashboard: () => api.get<import("../lib/types").LearningDashboard>("/api/learning/dashboard"),
  lesson: (lessonId: string) => api.get<import("../lib/types").LessonDetail>(`/api/learning/lessons/${lessonId}`),
  regenerate: (lessonId: string, focusKeys: string[]) =>
    api.post<import("../lib/types").LessonDetail>(`/api/learning/lessons/${lessonId}/content`, { focus_keys: focusKeys }),
  submitAttempt: (payload: {
    lesson_id: string;
    test_metrics: TestMetrics;
    key_stats: Array<{ key: string; correct: number; incorrect: number }>;
    total_correct: number;
    total_incorrect: number;
    source?: string;
  }) => api.post<import("../lib/types").LessonAttemptResult>("/api/learning/attempts", payload),
  placement: (metrics: TestMetrics) =>
    api.post<import("../lib/types").PlacementResult>("/api/learning/placement", { metrics }),
  practiceContent: (mode: string, focusKeys: string[]) =>
    api.post<import("../lib/types").PracticeContent>("/api/learning/practice/content", { mode, focus_keys: focusKeys }),
  submitPractice: (payload: {
    mode: string;
    duration_ms: number;
    chars: number;
    errors: number;
    accuracy: number;
    wpm: number;
    focus_keys?: string[];
  }) => api.post<import("../lib/types").PracticeSessionResult>("/api/learning/practice/sessions", payload),
  stats: () => api.get<import("../lib/types").LearningStats>("/api/learning/stats"),
  setGoal: (minutes: number) => api.patch<{ daily_goal_minutes: number }>("/api/learning/goal", { minutes }),
};

// --- prestige ---
export const prestigeApi = {
  myPrestige: () => api.get<PrestigeInfo>("/api/prestige/me"),
  myPrestigeHistory: (limit?: number) =>
    api.get<PrestigeHistoryItem[]>(`/api/prestige/me/history${limit ? `?limit=${limit}` : ""}`),
  userPrestige: (username: string) => api.get<PrestigeInfo>(`/api/prestige/user/${username}`),
  tiers: () => api.get<PrestigeTierDef[]>("/api/prestige/tiers"),
};

// --- games ---
export interface GameProgressData {
  best_score: number;
  games_played: number;
  highest_score: number;
  total_play_time_ms: number;
  last_played_at: string | null;
}

export interface GameProgressResponse {
  progress: Record<string, GameProgressData>;
}

export const gamesApi = {
  getProgress: () => api.get<GameProgressResponse>("/api/games/progress"),
  updateProgress: (gameId: string, score: number) =>
    api.post(`/api/games/progress/${gameId}`, { score }),
};