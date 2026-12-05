import json
import random
import re
from pathlib import Path

from app.config import get_settings

settings = get_settings()

_DATA_DIR = Path(__file__).resolve().parent.parent / "data"

_WORDS_CACHE: dict[str, list[str]] = {}
_QUOTES_CACHE: dict[str, list[dict]] = {}


def _load_words(language: str = "en") -> list[str]:
    key = f"words_{language}"
    if key in _WORDS_CACHE:
        return _WORDS_CACHE[key]
    path = _DATA_DIR / f"words_{language}.txt"
    if not path.exists():
        raise ValueError(f"No word list for language: {language}")
    words = path.read_text(encoding="utf-8").split()
    _WORDS_CACHE[key] = words
    return words


def _load_quotes(language: str = "en") -> list[dict]:
    key = f"quotes_{language}"
    if key in _QUOTES_CACHE:
        return _QUOTES_CACHE[key]
    path = _DATA_DIR / f"quotes_{language}.json"
    if not path.exists():
        raise ValueError(f"No quote dataset for language: {language}")
    data = json.loads(path.read_text(encoding="utf-8"))
    quotes = data["quotes"]
    _QUOTES_CACHE[key] = quotes
    return quotes


_PUNCTUATION = [",", ".", "!", "?", ";", ":", '"', "'", "(", ")", "…", "-"]
_URDU_PUNCTUATION = ["،", "۔", "؟", "!", "؛", ":", '"', "'", "(", ")", "…", "-"]
_URDU_DIGITS = "۰۱۲۳۴۵۶۷۸۹"


def _maybe_punctuate(
    word: str, rng: random.Random, numbers: bool, language: str = "en"
) -> str:
    if numbers and rng.random() < 0.06:
        if language == "ur":
            digits = "".join(rng.choice(_URDU_DIGITS) for _ in range(rng.randint(1, 3)))
            return digits
        return str(rng.randint(1, 999))
    if rng.random() < 0.12:
        marks = _URDU_PUNCTUATION if language == "ur" else _PUNCTUATION
        word += rng.choice(marks)
    return word


def _capitalize_some(word: str, rng: random.Random) -> str:
    if rng.random() < 0.08:
        return word.capitalize()
    return word


def generate_word_text(
    count: int,
    language: str = "en",
    punctuation: bool = False,
    numbers: bool = False,
    difficulty: str = "normal",
    rng: random.Random | None = None,
) -> str:
    rng = rng or random.Random()
    words = _load_words(language)

    if difficulty == "easy":
        pool = [w for w in words if len(w) <= 4] or words
    elif difficulty == "hard":
        pool = [w for w in words if len(w) >= 7] or words
    else:
        pool = words

    selected: list[str] = []
    for _ in range(count):
        word = rng.choice(pool)
        if punctuation:
            word = _maybe_punctuate(word, rng, numbers, language)
        selected.append(word)
    return " ".join(selected)


def generate_quote(language: str = "en", rng: random.Random | None = None) -> str:
    rng = rng or random.Random()
    quotes = _load_quotes(language)
    return rng.choice(quotes)["text"]


def generate_sentence_text(count: int, language: str = "en", rng: random.Random | None = None) -> str:
    rng = rng or random.Random()
    words = _load_words(language)
    sentences: list[str] = []
    for _ in range(count):
        length = rng.randint(6, 14)
        sentence = [rng.choice(words).capitalize() for _ in range(length)]
        sentences.append(" ".join(sentence) + rng.choice([".", "!", "?"]))
    return " ".join(sentences)


def words_needed_for_duration(duration_seconds: int) -> int:
    """Estimate word count so fast typers never run out before the timer ends."""
    return max(duration_seconds * 4, 40)


def generate_test_text(
    mode: str,
    duration_seconds: int | None,
    word_count: int | None,
    language: str = "en",
    punctuation: bool = False,
    numbers: bool = False,
    difficulty: str = "normal",
) -> str:
    """Generate the expected text for a test. Deterministic given a seed."""
    rng = random.Random()
    if mode == "time":
        count = words_needed_for_duration(duration_seconds or 30)
        return generate_word_text(count, language, punctuation, numbers, difficulty, rng)
    if mode == "words":
        return generate_word_text(word_count or 25, language, punctuation, numbers, difficulty, rng)
    if mode == "quote":
        return generate_quote(language, rng)
    if mode == "custom":
        count = word_count or 25
        return generate_word_text(count, language, punctuation, numbers, difficulty, rng)
    raise ValueError(f"Unsupported mode: {mode}")
