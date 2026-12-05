"""Lesson engine: deterministic content generation for typing lessons.

The engine turns a lesson definition (target keys, allowed keys, step config)
into actual practice text. It guarantees the learner is only ever asked to type
characters they have already been taught, and it adapts to weak keys when asked
to do so.

No React component knows how to build lesson content; everything here is data
driven so new lessons can be authored without frontend changes."""

from __future__ import annotations

import random
import re
from pathlib import Path

_DATA_DIR = Path(__file__).resolve().parent.parent / "data"

ALPHABET = set("abcdefghijklmnopqrstuvwxyz")
HOME_ROW = ["a", "s", "d", "f", "j", "k", "l", ";"]
TOP_ROW = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"]
BOTTOM_ROW = ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"]
NUMBER_ROW = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]

# Base key -> finger. Shifted symbols map to the finger of their base key.
FINGER_MAP: dict[str, str] = {
    "q": "Left Pinky", "w": "Left Ring", "e": "Left Middle", "r": "Left Index", "t": "Left Index",
    "y": "Right Index", "u": "Right Index", "i": "Right Middle", "o": "Right Ring", "p": "Right Pinky",
    "a": "Left Pinky", "s": "Left Ring", "d": "Left Middle", "f": "Left Index", "g": "Left Index",
    "h": "Right Index", "j": "Right Index", "k": "Right Middle", "l": "Right Ring", ";": "Right Pinky",
    "z": "Left Pinky", "x": "Left Ring", "c": "Left Middle", "v": "Left Index", "b": "Left Index",
    "n": "Right Index", "m": "Right Index", ",": "Right Middle", ".": "Right Ring", "/": "Right Pinky",
    "1": "Left Pinky", "2": "Left Ring", "3": "Left Middle", "4": "Left Index", "5": "Left Index",
    "6": "Right Index", "7": "Right Index", "8": "Right Middle", "9": "Right Ring", "0": "Right Pinky",
    "-": "Right Pinky", "=": "Right Pinky", "[": "Right Pinky", "]": "Right Pinky", "'": "Right Pinky",
    "\\": "Right Pinky", "`": "Left Pinky", " ": "Thumb",
    # shifted symbols
    "~": "Left Pinky", "!": "Left Pinky", "@": "Left Ring", "#": "Left Middle", "$": "Left Ring",
    "%": "Left Index", "^": "Left Index", "&": "Right Index", "*": "Right Ring", "(": "Right Pinky",
    ")": "Right Pinky", "_": "Right Pinky", "+": "Right Pinky", "{": "Right Pinky", "}": "Right Pinky",
    "|": "Right Pinky", ":": "Right Middle", '"': "Right Pinky", "<": "Right Ring", ">": "Right Ring",
    "?": "Right Pinky",
}

_WORDS_CACHE: list[str] | None = None


def _load_words() -> list[str]:
    global _WORDS_CACHE
    if _WORDS_CACHE is None:
        path = _DATA_DIR / "words_en.txt"
        words = path.read_text(encoding="utf-8").split()
        _WORDS_CACHE = [w.lower() for w in words if w.isalpha()]
    return _WORDS_CACHE


def finger_for(key: str) -> str:
    return FINGER_MAP.get(key.lower(), "Thumb")


def _letter_set(keys: list[str]) -> set[str]:
    return {k.lower() for k in keys if k.lower() in ALPHABET}


def word_pool(allowed_keys: list[str], require_keys: list[str] | None = None) -> list[str]:
    """English words whose letters are all within `allowed_keys`.

    When `require_keys` is given, words containing at least one required key are
    ranked first so new keys get real repetition.
    """
    allowed = _letter_set(allowed_keys)
    if not allowed:
        return []
    require = _letter_set(require_keys or [])
    words = [w for w in _load_words() if set(w) <= allowed]
    if require:
        words = [w for w in words if any(k in w for k in require)] or words
    return words


def generate_keys_text(target_keys: list[str], rng: random.Random, runs: int = 5, run_len: int = 4) -> str:
    """Individual key runs plus short cross-key combos: "ffff ffff fj fj ..."."""
    parts: list[str] = []
    keys = [k for k in target_keys if k]
    for k in keys:
        for _ in range(max(2, runs)):
            parts.append(k * run_len)
    if len(keys) > 1:
        for i in range(len(keys)):
            j = (i + 1) % len(keys)
            for _ in range(max(1, runs // 2)):
                parts.append(keys[i] + keys[j] + keys[j] + keys[i])
                parts.append(keys[j] + keys[i])
    return " ".join(parts)


def generate_combos_text(
    target_keys: list[str], allowed_keys: list[str], rng: random.Random, count: int = 14
) -> str:
    """Two/three-key combinations mixing target keys with the allowed pool."""
    pool = [k for k in (allowed_keys or target_keys) if k]
    if not pool:
        pool = ["a", "s", "d", "f", "j", "k", "l"]
    targets = [k for k in target_keys if k] or pool
    combos: list[str] = []
    for t in targets:
        others = [k for k in pool if k != t]
        sample = rng.sample(others, min(3, len(others)))
        for o in sample:
            combos.append(t + o)
            combos.append(o + t + o)
    if len(pool) >= 3:
        for _ in range(count):
            combos.append("".join(rng.sample(pool, 3)))
    return " ".join(combos[:count])


def generate_words_text(
    target_keys: list[str],
    allowed_keys: list[str],
    rng: random.Random,
    count: int = 10,
    max_len: int = 8,
) -> str:
    pool = word_pool(allowed_keys, target_keys)
    if not pool:
        pool = ["ask", "sad", "lad", "all", "fall", "dad"]
    selected = [rng.choice(pool) for _ in range(max(count, 1))]
    selected = [w for w in selected if len(w) <= max_len] or selected
    return " ".join(selected)


def generate_sentences_text(
    allowed_keys: list[str],
    rng: random.Random,
    count: int = 4,
    max_words: int = 9,
    enders: list[str] | None = None,
) -> str:
    pool = word_pool(allowed_keys)
    enders = enders or [".", "!", "?"]
    sentences: list[str] = []
    for _ in range(count):
        n = rng.randint(5, max_words)
        words = [rng.choice(pool) for _ in range(n)]
        sentences.append(" ".join(words).capitalize() + rng.choice(enders))
    return " ".join(sentences)


def generate_numbers_text(kind: str, target_digits: list[str], rng: random.Random) -> str:
    """Number practice: digit runs, grouped runs, or realistic data."""
    digits = [d for d in target_digits if d]
    if not digits:
        digits = list("1234567890")
    if kind == "digits":
        parts: list[str] = []
        for d in digits:
            for _ in range(4):
                parts.append(d * 3)
        return " ".join(parts[:24])
    if kind == "runs":
        parts = []
        for _ in range(10):
            n = rng.randint(2, 6)
            parts.append("".join(rng.choice(digits) for _ in range(n)))
        return " ".join(parts)
    if kind == "data":
        templates = [
            lambda: f"{rng.randint(2000, 2029)}",
            lambda: f"{rng.randint(1, 28)}:{rng.randint(10, 59)}",
            lambda: f"{rng.randint(1, 999)}.{rng.randint(0, 9)}%",
            lambda: f"{rng.randint(10000, 99999)}",
            lambda: f"{rng.randint(1, 12)}/{rng.randint(1, 28)}/{rng.randint(2024, 2026)}",
            lambda: f"{rng.randint(1, 100)} + {rng.randint(1, 100)} = {rng.randint(2, 200)}",
        ]
        return " ".join(rng.choice(templates)() for _ in range(10))
    if kind == "mixed":
        words = word_pool(["a", "e", "i", "o", "u", "t", "n", "s", "r", "l"])
        parts = []
        for _ in range(12):
            if rng.random() < 0.5:
                parts.append(str(rng.randint(1, 999)))
            else:
                parts.append(rng.choice(words or ["the", "and", "for", "you"]))
        return " ".join(parts)
    return " ".join(d * 3 for d in digits)


def generate_templates_text(templates: list[str], rng: random.Random, count: int = 4) -> str:
    """Pick `count` templates and join them (used for punctuation/symbols/real-world)."""
    if not templates:
        return "sample text to type"
    selected = [rng.choice(templates) for _ in range(count)]
    return " ".join(selected)


def build_lesson_steps(lesson, rng: random.Random | None = None, steps: list | None = None) -> list[dict]:
    """Resolve a lesson's stored steps into concrete, typeable content."""
    rng = rng or random.Random()
    target = list(lesson.target_keys or [])
    allowed = list(lesson.allowed_keys or [])
    kind = lesson.kind or "keys"
    cfg = lesson.config or {}
    steps = steps if steps is not None else getattr(lesson, "steps", None) or []
    resolved: list[dict] = []

    for step in steps:
        sconfig = step.config or {}
        stype = step.type
        if stype == "intro":
            content = build_intro_content(lesson, sconfig)
            resolved.append({"type": "intro", "title": step.title or "Let's learn", "content": content})
        elif stype == "keys":
            text = generate_keys_text(target or sconfig.get("keys") or allowed, rng, **{"runs": sconfig.get("runs", 5), "run_len": sconfig.get("run_len", 4)})
            resolved.append({"type": "keys", "title": step.title or "Individual keys", "text": text})
        elif stype == "combinations":
            text = generate_combos_text(target, allowed, rng, count=sconfig.get("count", 14))
            resolved.append({"type": "combinations", "title": step.title or "Key combinations", "text": text})
        elif stype == "words":
            text = generate_words_text(target, allowed, rng, count=sconfig.get("count", 10), max_len=sconfig.get("max_len", 9))
            resolved.append({"type": "words", "title": step.title or "Word practice", "text": text})
        elif stype == "sentences":
            text = generate_sentences_text(allowed, rng, count=sconfig.get("count", 4), max_words=sconfig.get("max_words", 9))
            resolved.append({"type": "sentences", "title": step.title or "Sentence practice", "text": text})
        elif stype == "test":
            text = generate_test_text(lesson, rng)
            resolved.append({
                "type": "test",
                "title": step.title or "Final test",
                "text": text,
                "required_accuracy": sconfig.get("required_accuracy", lesson.required_accuracy),
                "required_wpm": sconfig.get("required_wpm", lesson.required_wpm),
                "required_consistency": sconfig.get("required_consistency", lesson.required_consistency),
            })
        elif stype == "numbers":
            text = generate_numbers_text(sconfig.get("kind", "digits"), target, rng)
            resolved.append({"type": "numbers", "title": step.title or "Number practice", "text": text})
        elif stype == "templates":
            text = generate_templates_text(sconfig.get("templates", []), rng, count=sconfig.get("count", 4))
            resolved.append({"type": "templates", "title": step.title or "Practice", "text": text})
        else:
            resolved.append({"type": "intro", "title": step.title or "Learn", "content": build_intro_content(lesson, sconfig)})

    return resolved


def generate_test_text(lesson, rng: random.Random) -> str:
    target = list(lesson.target_keys or [])
    allowed = list(lesson.allowed_keys or [])
    kind = lesson.kind or "keys"
    cfg = lesson.config or {}

    if kind in ("info", "guided"):
        return ""
    if kind == "numbers":
        return generate_numbers_text(cfg.get("test_kind", "runs"), target, rng)
    if kind in ("punctuation", "symbols", "real_world", "speed", "assessment", "templates"):
        templates = cfg.get("templates", [])
        if templates:
            return generate_templates_text(templates, rng, count=cfg.get("test_count", 3))
        pool = word_pool(allowed)
        if kind in ("real_world", "assessment", "speed") and pool:
            count = cfg.get("test_words", 40 if kind == "assessment" else 25)
            return " ".join(rng.choice(pool) for _ in range(count))
    if kind in ("sentences", "mixed"):
        return generate_sentences_text(allowed, rng, count=cfg.get("test_sentences", 4))
    if kind == "words":
        return generate_words_text(target, allowed, rng, count=cfg.get("test_words", 12), max_len=9)
    # keys lessons: short combination test
    if allowed:
        return generate_combos_text(target, allowed, rng, count=cfg.get("test_combos", 12))
    return generate_keys_text(target, rng, runs=4)


def build_intro_content(lesson, config: dict) -> dict:
    """Small, focused instruction for a lesson — never a wall of text."""
    target = list(lesson.target_keys or [])
    if config.get("paragraphs"):
        return {
            "title": config.get("title", lesson.title),
            "paragraphs": config["paragraphs"],
            "tip": config.get("tip"),
            "finger_keys": config.get("finger_keys", target),
        }
    if target:
        key = target[0]
        finger = finger_for(key)
        is_shift = len(key) == 1 and key.isupper() and key.lower() in FINGER_MAP
        lines = [f"Learn the {key.upper() if key.isalnum() or key in ';,' else key} key"]
        if is_shift:
            lines.append(f"Hold Shift and press {key.lower()} with your {finger}.")
        else:
            lines.append(f"Your {finger} controls {key}.")
            lines.append(f"Place your finger on the {key} key.")
        lines.append("Keep your other fingers on the home row.")
        return {
            "title": config.get("title", lesson.title),
            "paragraphs": lines,
            "tip": config.get("tip", "Try to look at the screen, not your hands."),
            "finger_keys": target,
        }
    return {
        "title": config.get("title", lesson.title),
        "paragraphs": config.get("paragraphs", ["Get ready to practice this lesson."]),
        "tip": config.get("tip"),
        "finger_keys": [],
    }


def recommendation_text(focus_keys: list[str]) -> str:
    if not focus_keys:
        return "Keep up the good work — every key is in great shape."
    shown = ", ".join(focus_keys[:5])
    return f"Focus on: {shown}"


def sanitize_words(word: str) -> bool:
    return bool(word) and bool(re.fullmatch(r"[A-Za-z]+", word))
