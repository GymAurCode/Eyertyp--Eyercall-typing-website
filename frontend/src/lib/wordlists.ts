/**
 * Client-side word lists.
 *
 * `en_1k` is a copy of the backend's `words_en.txt` so the typing test can run
 * (and be saved) even when the API is unreachable. `en_200` is a curated
 * high-frequency subset — the classic "top 200 English words" — for warm-ups and
 * beginners.
 *
 * Urdu lives in `wordlists/urdu.ts` and is registered here so the language
 * switch is a single lookup rather than a branch at every call site. All
 * generation goes through `generateWords({ language, ... })`, which picks the
 * punctuation set, the digits and the quote bank to match the script.
 */

import wordsEnRaw from "./data/words_en.txt?raw";
import {
  URDU_LIST_LABELS,
  URDU_LIST_SIZES,
  URDU_WORD_LISTS,
} from "./wordlists/urdu";
import { normalizeUrdu } from "./urduText";

function parse(raw: string): string[] {
  return raw.split(/\s+/).filter(Boolean);
}

export const EN_1K: string[] = parse(wordsEnRaw);

/**
 * The 200 most frequent English words. Deliberately hand-picked rather than
 * "first 200 of the file": that file is alphabetical, so a prefix would be
 * all a/b/c/d and useless as an easy list.
 */
const EN_200_LIST = `the of and a to in is you that it he was for on are as with his they
at be this have from or one had by word but not what all were we when your can
said there use an each which she do how their if will up other about out many
then them these so some her would make like him into time has look two more
write go see number no way could people my than first water been call who its
now find long down day did get come made may part over new sound take only
little work know place year live me back give most very after thing our just
name good sentence man think say great where help through much before line
right too mean old any same tell boy follow came want show also around form
small set put end does another well large must even such because turn here why
ask went men read need land different home us move try kind hand picture
change off play spell air away animal house point page letter mother answer
found study still learn should world high every near add food between own
below plant last earth school keep never start city eye light thought head
under story saw left few while along might close something seem next hard
open example begin life always those both paper group often run important
until children side feet mile night walk white sea grow took river carry
state once book hear stop without second later miss idea enough eat watch face
wood main question real teacher`;

export const EN_200: string[] = Array.from(
  new Set(EN_200_LIST.split(/\s+/).filter(Boolean)),
);

/* ── Language ─────────────────────────────────────────────────── */

export type TestLanguage = "en" | "ur";

export const TEST_LANGUAGES: { key: TestLanguage; label: string }[] = [
  { key: "en", label: "English" },
  { key: "ur", label: "اردو" },
];

export function isTestLanguage(value: unknown): value is TestLanguage {
  return value === "en" || value === "ur";
}

/* ── Word lists ────────────────────────────────────────────────── */

export type WordListKey =
  | "en_200"
  | "en_1k"
  | "ur_200"
  | "ur_1k"
  | "ur_long";

/** Which lists belong to which language. */
export const WORD_LISTS_BY_LANGUAGE: Record<TestLanguage, WordListKey[]> = {
  en: ["en_200", "en_1k"],
  ur: ["ur_200", "ur_1k", "ur_long"],
};

export interface WordListMeta {
  key: WordListKey;
  label: string;
  description: string;
  size: number;
  language: TestLanguage;
}

export const WORD_LISTS: Record<WordListKey, string[]> = {
  en_200: EN_200,
  en_1k: EN_1K,
  ur_200: [...URDU_WORD_LISTS["200"]],
  ur_1k: [...URDU_WORD_LISTS["1k"]],
  ur_long: [...URDU_WORD_LISTS.long],
};

export const WORD_LIST_META: WordListMeta[] = [
  {
    key: "en_200",
    label: "English 200",
    description: "The 200 most common words. Ideal for warm-ups.",
    size: EN_200.length,
    language: "en",
  },
  {
    key: "en_1k",
    label: "English 1k",
    description: "A broad general-purpose vocabulary.",
    size: EN_1K.length,
    language: "en",
  },
  {
    key: "ur_200",
    label: URDU_LIST_LABELS["200"],
    description: "دو سو پہلے الفاظ — گھریلو اور روزمرہ کے لیے۔",
    size: URDU_LIST_SIZES["200"],
    language: "ur",
  },
  {
    key: "ur_1k",
    label: URDU_LIST_LABELS["1k"],
    description: "چار سو سے زائد عام الفاظ۔",
    size: URDU_LIST_SIZES["1k"],
    language: "ur",
  },
  {
    key: "ur_long",
    label: URDU_LIST_LABELS.long,
    description: "جملے اور لمبے متن کے لیے۔",
    size: URDU_LIST_SIZES.long,
    language: "ur",
  },
];

export const DEFAULT_WORD_LIST: Record<TestLanguage, WordListKey> = {
  en: "en_1k",
  // The Urdu 400+ list rather than the 200 one: an Urdu test with 25 words
  // from a 200-word list repeats so often it stops being a test.
  ur: "ur_1k",
};

export function isWordListKey(value: unknown): value is WordListKey {
  return (
    value === "en_200" ||
    value === "en_1k" ||
    value === "ur_200" ||
    value === "ur_1k" ||
    value === "ur_long"
  );
}

export function getWordList(key: WordListKey): string[] {
  return WORD_LISTS[key] ?? EN_1K;
}

export function getWordListMeta(key: WordListKey): WordListMeta | undefined {
  return WORD_LIST_META.find((m) => m.key === key);
}

/** The word lists that belong to a language, for the settings dropdown. */
export function wordListsFor(language: TestLanguage): WordListMeta[] {
  const keys = WORD_LISTS_BY_LANGUAGE[language];
  return WORD_LIST_META.filter((m) => keys.includes(m.key));
}

/**
 * Maps a language's default list onto another language.
 *
 * Used when the user switches language: keeping "the same difficulty" means
 * landing on that language's default rather than on an English key.
 */
export function wordListForLanguage(
  language: TestLanguage,
  current: WordListKey,
): WordListKey {
  if (WORD_LISTS_BY_LANGUAGE[language].includes(current)) return current;
  return DEFAULT_WORD_LIST[language];
}

/* ── Offline text generation ───────────────────────────────────── */

const EN_PUNCTUATION = [",", ".", "!", "?", ";", ":", '"', "'"];
/** Urdu full stop (۔), comma (،), question mark (؟), semicolon (؛). */
const UR_PUNCTUATION = ["۔", "،", "؟", "؛"];

/** Deterministic PRNG so a seed reproduces the same test text. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GenerateOptions {
  wordList: WordListKey;
  /** Word count. Ignored in "time" mode, where `seconds` is used instead. */
  count?: number;
  /** Duration in seconds — used to size a time-mode test. */
  seconds?: number;
  punctuation?: boolean;
  numbers?: boolean;
  /** Picks the script-appropriate punctuation and digits. */
  language?: TestLanguage;
  seed?: number;
}

/**
 * Mirrors the backend's `words_needed_for_duration` (4 words/second, floor of
 * 40) so an offline time-mode test is long enough for fast typists.
 */
export function wordsNeededForDuration(seconds: number): number {
  return Math.max(Math.ceil(seconds * 4), 40);
}

/** ۰۱۲۳۴۵۶۷۸۹, indexed by the ASCII digit. */
const UR_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function generateWords(options: GenerateOptions): string {
  const language = options.language ?? "en";
  const pool = getWordList(options.wordList);
  const rng = mulberry32(options.seed ?? Math.floor(Math.random() * 2 ** 31));
  const count =
    options.count ?? wordsNeededForDuration(options.seconds ?? 30);
  const punctuation =
    language === "ur" ? UR_PUNCTUATION : EN_PUNCTUATION;

  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let word = pool[Math.floor(rng() * pool.length)];

    if (options.numbers && rng() < 0.06) {
      // Urdu digits, so a numbers test matches the layout's number row.
      const value = String(Math.floor(rng() * 999) + 1);
      word =
        language === "ur"
          ? Array.from(value).map((d) => UR_DIGITS[Number(d)]).join("")
          : value;
    } else if (options.punctuation && rng() < 0.12) {
      word += punctuation[Math.floor(rng() * punctuation.length)];
    }

    out.push(word);
  }

  const text = out.join(" ");
  // Normalise once here rather than on every keystroke: the engine compares
  // raw code points, so the *text* has to be in the canonical spelling.
  return language === "ur" ? normalizeUrdu(text) : text;
}

/** Urdu quotes, kept beside the word lists so the two stay in step. */
export { URDU_QUOTES, URDU_QUOTES_BY_LENGTH, pickUrduQuote } from "./urduQuotes";
