import { api } from "./client";

export const RELEASE_CATEGORIES = [
  "New Feature",
  "Bug Fix",
  "Improvement",
  "Performance",
  "UI/UX Update",
  "Security",
  "General Update",
] as const;

export type ReleaseCategory = (typeof RELEASE_CATEGORIES)[number];

export interface ReleaseEntry {
  id?: number;
  category: ReleaseCategory;
  description: string;
  display_order: number;
}

export interface ReleaseUpdate {
  id: string;
  title: string;
  version: string;
  status: "draft" | "published";
  is_featured: boolean;
  release_date: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  created_by?: string;
  entries: ReleaseEntry[];
  is_read?: boolean;
}

export interface ReleaseHistoryPage {
  items: ReleaseUpdate[];
  total: number;
  page: number;
  page_size: number;
}

export interface ReleaseNotificationState {
  unread_count: number;
  latest_unread: ReleaseUpdate | null;
}

export const releaseUpdatesApi = {
  history: (page = 1, pageSize = 10, signal?: AbortSignal) =>
    api.get<ReleaseHistoryPage>(
      `/api/releases?page=${page}&page_size=${pageSize}`,
      { signal },
    ),
  notificationState: (readIds: string[] = []) =>
    api.post<ReleaseNotificationState>("/api/releases/notifications", {
      read_ids: readIds,
    }),
  markRead: (releaseId: string) =>
    api.post<{ is_read: boolean }>(
      `/api/releases/${encodeURIComponent(releaseId)}/read`,
    ),
};
