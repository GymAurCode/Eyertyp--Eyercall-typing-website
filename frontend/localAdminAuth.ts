import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

type AdminTokens = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
};

const COOKIE_NAME = "eyertype_admin_session";
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

function cookieValue(request: IncomingMessage, name: string): string | null {
  const cookies = request.headers.cookie?.split(";") ?? [];
  for (const cookie of cookies) {
    const [key, ...parts] = cookie.trim().split("=");
    if (key === name) return parts.join("=") || null;
  }
  return null;
}

function expiresAt(token: string): number {
  try {
    const payload = token.split(".")[1];
    if (!payload) return 0;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      exp?: number;
    };
    return typeof decoded.exp === "number" ? decoded.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
}

function isAdminApiShape(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const stats = value as Record<string, unknown>;
  return (
    typeof stats.total_users === "number" &&
    typeof stats.active_users_30d === "number" &&
    Array.isArray(stats.available_modes) &&
    Array.isArray(stats.seasons)
  );
}

function isAdminReleaseApiShape(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return Array.isArray(result.items) && typeof result.total === "number";
}

export function localAdminAuth(
  backendUrl: string,
  username: string,
  password: string,
): Plugin {
  const sessions = new Map<string, AdminTokens>();

  return {
    name: "eyertype-local-admin-auth",
    configureServer(server) {
      server.middlewares.use("/__admin/session/login", async (request, response) => {
        if (request.method !== "POST") {
          sendJson(response, 405, { detail: "Method not allowed" });
          return;
        }
        if (!username || !password) {
          sendJson(response, 503, {
            detail: "Set EYERTYPE_ADMIN_USERNAME and EYERTYPE_ADMIN_PASSWORD in admin/.env.local.",
          });
          return;
        }

        try {
          const loginResponse = await fetch(`${backendUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ identifier: username, password }),
          });
          if (!loginResponse.ok) {
            sendJson(response, 401, { detail: "Configured admin credentials were rejected." });
            return;
          }
          const loginData = (await loginResponse.json()) as AdminTokens;
          const systemResponse = await fetch(`${backendUrl}/api/admin/system`, {
            headers: { Authorization: `Bearer ${loginData.access_token}`, Accept: "application/json" },
          });
          if (systemResponse.status === 403) {
            sendJson(response, 403, { detail: "Configured account does not have the admin role." });
            return;
          }
          if (!systemResponse.ok) {
            sendJson(response, 502, { detail: `Railway admin API returned ${systemResponse.status}.` });
            return;
          }
          const system = await systemResponse.json();
          if (!isAdminApiShape(system)) {
            sendJson(response, 503, {
              detail: "Deploy the required Railway admin API update before connecting this panel.",
            });
            return;
          }

          const releaseResponse = await fetch(
            `${backendUrl}/api/admin/releases?page=1&page_size=1`,
            {
              headers: {
                Authorization: `Bearer ${loginData.access_token}`,
                Accept: "application/json",
              },
            },
          );
          if (releaseResponse.status === 404) {
            sendJson(response, 503, {
              detail:
                "The production Railway backend does not have the What's New API yet. Deploy the backend release-update changes first.",
            });
            return;
          }
          if (!releaseResponse.ok) {
            sendJson(response, 502, {
              detail: `Railway release admin API returned ${releaseResponse.status}.`,
            });
            return;
          }
          if (!isAdminReleaseApiShape(await releaseResponse.json())) {
            sendJson(response, 503, {
              detail: "The production Railway release admin API returned an incompatible response.",
            });
            return;
          }

          const sessionId = randomBytes(32).toString("hex");
          sessions.set(sessionId, {
            access_token: loginData.access_token,
            refresh_token: loginData.refresh_token,
            expires_at: expiresAt(loginData.access_token),
          });
          response.setHeader(
            "Set-Cookie",
            `${COOKIE_NAME}=${sessionId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MAX_AGE_SECONDS}`,
          );
          sendJson(response, 200, { authenticated: true });
        } catch {
          sendJson(response, 502, { detail: "Could not connect to the configured Railway backend." });
        }
      });

      server.middlewares.use("/__admin/session/logout", (request, response) => {
        const sessionId = cookieValue(request, COOKIE_NAME);
        if (sessionId) sessions.delete(sessionId);
        response.setHeader(
          "Set-Cookie",
          `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`,
        );
        sendJson(response, 200, { authenticated: false });
      });

      server.middlewares.use("/api", async (request, response, next) => {
        const sessionId = cookieValue(request, COOKIE_NAME);
        const session = sessionId ? sessions.get(sessionId) : undefined;
        delete request.headers.cookie;
        if (!session) {
          next();
          return;
        }

        if (session.expires_at <= Date.now() + 60_000) {
          try {
            const refreshResponse = await fetch(`${backendUrl}/api/auth/refresh`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ refresh_token: session.refresh_token }),
            });
            if (!refreshResponse.ok) {
              sessions.delete(sessionId!);
              response.setHeader(
                "Set-Cookie",
                `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`,
              );
              sendJson(response, 401, { detail: "Admin session expired. Reconnect to continue." });
              return;
            }
            const refreshed = (await refreshResponse.json()) as AdminTokens;
            session.access_token = refreshed.access_token;
            session.refresh_token = refreshed.refresh_token;
            session.expires_at = expiresAt(refreshed.access_token);
          } catch {
            sendJson(response, 502, { detail: "Could not refresh the admin session." });
            return;
          }
        }
        request.headers.authorization = `Bearer ${session.access_token}`;
        next();
      });
    },
  };
}
