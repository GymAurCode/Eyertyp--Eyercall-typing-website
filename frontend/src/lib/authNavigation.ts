const AUTH_PATHS = new Set([
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

/** Accept only an in-app path so auth redirects cannot leave the site. */
export function safeReturnTo(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return "/dashboard";
  }

  try {
    const origin = window.location.origin;
    const destination = new URL(value, origin);
    if (
      destination.origin !== origin ||
      AUTH_PATHS.has(destination.pathname.replace(/\/+$/, "") || "/")
    ) {
      return "/dashboard";
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return "/dashboard";
  }
}

export function authReturnTo(locationState: unknown, search: string): string {
  const state = locationState as { returnTo?: unknown } | null;
  const queryValue = new URLSearchParams(search).get("returnTo");
  return safeReturnTo(state?.returnTo ?? queryValue);
}
