const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(
  /\/+$/,
  "",
);

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const STORAGE_KEYS = {
  access: "typeforge.access_token",
  refresh: "typeforge.refresh_token",
};

/**
 * Resolve a server-provided asset path (for example an uploaded avatar) against
 * the API origin. Absolute URLs and data/blob URIs are returned unchanged.
 */
export function apiAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function getAccessToken(): string | null {
  return localStorage.getItem(STORAGE_KEYS.access);
}

export function setTokens(access: string, refresh: string): void {
  localStorage.setItem(STORAGE_KEYS.access, access);
  localStorage.setItem(STORAGE_KEYS.refresh, refresh);
}

export function clearTokens(): void {
  localStorage.removeItem(STORAGE_KEYS.access);
  localStorage.removeItem(STORAGE_KEYS.refresh);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(STORAGE_KEYS.refresh);
}

let refreshing: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const refresh = getRefreshToken();
  if (!refresh) throw new ApiError(401, "Not authenticated");
  const res = await fetch(`${API_BASE}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refresh }),
  });
  if (!res.ok) {
    clearTokens();
    throw new ApiError(401, "Session expired, please log in again");
  }
  const data = await res.json();
  setTokens(data.access_token, data.refresh_token);
  return data.access_token;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, headers = {}, auth = true, signal } = options;
  const isFormBody = typeof FormData !== "undefined" && body instanceof FormData;
  const payload =
    body === undefined ? undefined : isFormBody ? (body as FormData) : JSON.stringify(body);

  const finalHeaders: Record<string, string> = {
    ...headers,
  };
  // FormData must set its own multipart boundary.
  if (body !== undefined && !isFormBody) finalHeaders["Content-Type"] = "application/json";
  if (auth) {
    const token = getAccessToken();
    if (token) finalHeaders["Authorization"] = `Bearer ${token}`;
  }

  // fetch reports a dropped connection as a TypeError as well as an abort; both
  // have to reject this promise or every caller waits forever.
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: finalHeaders,
      body: payload,
      signal,
    });
  } catch (error) {
    if (signal?.aborted || error instanceof TypeError) {
      throw new ApiError(0, "Network request failed. Check your connection and try again.");
    }
    throw error;
  }

  if (res.status === 401 && auth && getRefreshToken()) {
    // Attempt a single token refresh and retry the original request.
    try {
      refreshing = refreshing ?? refreshAccessToken();
      const newToken = await refreshing;
      refreshing = null;
      finalHeaders["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: finalHeaders,
        body: payload,
        signal,
      });
    } catch {
      refreshing = null;
      throw new ApiError(401, "Session expired, please log in again");
    }
  }

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const json = await res.json();
      if (typeof json.detail === "string") detail = json.detail;
      else if (Array.isArray(json.detail)) {
        detail = json.detail
          .map((d: { msg?: string }) => d.msg ?? "")
          .filter(Boolean)
          .join("; ");
      }
    } catch {
      /* non-json error body */
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: "DELETE" }),
};