import type { EngineEvent } from "../engine/typingEngine";

export interface KeyStat {
  key: string;
  correct: number;
  incorrect: number;
}

export function computeKeyStats(text: string, events: EngineEvent[]): { stats: KeyStat[]; totalCorrect: number; totalIncorrect: number } {
  const map = new Map<string, { correct: number; incorrect: number }>();
  let pos = 0;
  const bump = (key: string, ok: boolean) => {
    if (!key) return;
    const entry = map.get(key) ?? { correct: 0, incorrect: 0 };
    if (ok) entry.correct += 1;
    else entry.incorrect += 1;
    map.set(key, entry);
  };

  for (const ev of events) {
    if (ev.t === "b") {
      pos = Math.max(0, pos - 1);
      continue;
    }
    const ch = ev.k;
    if (pos < text.length) {
      const correct = ch === text[pos];
      bump(ch, correct);
      pos += 1;
    } else {
      bump(ch, false);
    }
  }

  const stats: KeyStat[] = [];
  let totalCorrect = 0;
  let totalIncorrect = 0;
  for (const [key, v] of map) {
    stats.push({ key, correct: v.correct, incorrect: v.incorrect });
    totalCorrect += v.correct;
    totalIncorrect += v.incorrect;
  }
  return { stats, totalCorrect, totalIncorrect };
}
