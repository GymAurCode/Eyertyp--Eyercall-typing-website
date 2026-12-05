/**
 * Nickname rules, mirroring the server's `ids.js`.
 *
 * Kept client-side so the UI can show a valid/invalid state as the user types
 * rather than accepting input and having the server reject it on join. The
 * server still validates; this is a convenience, not the authority.
 */

/** Same cap the server enforces. */
export const NICK_MAX = 20;

/**
 * Strips control characters and collapses whitespace.
 *
 * Control characters render as nothing, so leaving them in would let two
 * players appear to share a name.
 */
export function sanitizeNickname(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NICK_MAX);
}

/** True when the nickname can be sent. */
export function isValidNickname(raw: string): boolean {
  return sanitizeNickname(raw).length > 0;
}

/** True when the value would be changed by sanitising. */
export function needsSanitizing(raw: string): boolean {
  return sanitizeNickname(raw) !== raw;
}
