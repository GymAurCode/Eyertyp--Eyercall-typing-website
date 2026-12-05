/** Pure line-layout helpers for the 3-line typing viewport. */

/**
 * Greedy word-wrap into lines given measured word widths.
 * Returns the char index where each line starts (always includes 0).
 */
export function computeLineStartsFromWidths(
  words: string[],
  wordWidths: number[],
  spaceWidth: number,
  containerWidth: number
): number[] {
  const starts = [0];
  let lineWidth = 0;
  let idx = 0;
  for (let i = 0; i < words.length; i++) {
    const isLast = i === words.length - 1;
    const w = wordWidths[i] ?? 0;
    const sep = isLast ? 0 : spaceWidth;
    if (lineWidth > 0 && lineWidth + w + sep > containerWidth) {
      starts.push(idx);
      lineWidth = w + sep;
    } else {
      lineWidth += w + sep;
    }
    idx += words[i].length + (isLast ? 0 : 1);
  }
  return starts;
}

/** Measure word widths with the browser canvas; returns [0] fallback on failure. */
export function computeLineStarts(
  text: string,
  containerWidth: number,
  font: string
): number[] {
  if (text.length === 0 || containerWidth <= 0) return [0];
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [0];
  ctx.font = font;
  const words = text.split(" ");
  const spaceWidth = ctx.measureText(" ").width;
  return computeLineStartsFromWidths(
    words,
    words.map((w) => ctx.measureText(w).width),
    spaceWidth,
    containerWidth
  );
}

/** Index of the line containing character position `pos`. */
export function lineForPos(starts: number[], pos: number): number {
  let line = 0;
  for (let i = 1; i < starts.length; i++) {
    if (pos >= starts[i]) line = i;
    else break;
  }
  return line;
}

/**
 * Top line of the visible window of `visibleLines` lines, keeping the cursor
 * line comfortably in view (centered when possible).
 */
export function computeVisibleTop(starts: number[], pos: number, visibleLines: number): number {
  const currentLine = lineForPos(starts, pos);
  const maxTop = Math.max(0, starts.length - visibleLines);
  return Math.min(Math.max(currentLine - 1, 0), maxTop);
}