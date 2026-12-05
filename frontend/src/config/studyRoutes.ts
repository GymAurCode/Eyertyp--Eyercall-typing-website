/**
 * Routes that own their page frame: a Learn screen or the typing test.
 *
 * These routes use StudyLayout instead of the shared AdLayout rails, so the
 * practice area and the test keep one pair of advertisement columns rather
 * than receiving two overlapping frames.
 */
export function isStudyRoute(pathname: string): boolean {
  const path =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname || "/";
  return path === "/test" || path === "/learn" || path.startsWith("/learn/");
}
