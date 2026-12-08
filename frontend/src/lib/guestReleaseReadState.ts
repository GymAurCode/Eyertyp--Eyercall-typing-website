const STORAGE_KEY = "eyertype.releaseUpdates.read.v1";

export function getGuestReleaseReadIds(): string[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}

export function markGuestReleaseRead(releaseId: string): string[] {
  const ids = new Set(getGuestReleaseReadIds());
  ids.add(releaseId);
  const next = [...ids];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
