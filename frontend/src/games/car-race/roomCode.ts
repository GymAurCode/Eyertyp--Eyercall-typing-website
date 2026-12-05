/**
 * Turning whatever was pasted into a six-character room code.
 *
 * People paste invite links rather than typing codes, so a URL has to reduce to
 * the code in it. Splitting on `/` alone does not work: the last segment of
 * `/games/car-race?room=ABC123` is `car-race?room=ABC123`, and stripping the
 * non-alphanumerics off *that* yields "CARRAC" — the first six letters of the
 * path, not the code.
 *
 * So: take the `room` query parameter if there is one, then fall back to the
 * final path segment, then to the raw value.
 */

export function normaliseRoomCode(raw: string): string {
  const value = raw.trim();

  const fromQuery = /[?&]room=([A-Za-z0-9]{1,6})/.exec(value);
  if (fromQuery) return fromQuery[1].toUpperCase();

  const lastSegment = value.split(/[/?#]/).filter(Boolean).pop() ?? "";
  const cleaned = lastSegment.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  // A bare code with nothing else in it.
  return (cleaned || value).slice(0, 6);
}
