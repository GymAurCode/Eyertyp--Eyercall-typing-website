"""Typing Academy curriculum.

Course data is stored as plain configuration and seeded into the database on
startup (idempotently). Levels and lessons are real rows, so administrators can
create/edit/publish lessons later without touching code.

Pedagogy: recognition -> finger placement -> individual keys -> combinations ->
words -> sentences -> punctuation -> numbers -> mixed text -> speed -> mastery.
Content only ever uses keys the learner has already unlocked."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.learning import (
    LearningConfig,
    LearningCourse,
    LearningLevel,
    LearningLesson,
    LessonStep,
)

COURSE_ID = "typing-academy"

# ---------------------------------------------------------------------------
# Intro content for beginner lessons
# ---------------------------------------------------------------------------

LEVEL_1_INTRO = {
    "L1-L1": {
        "paragraphs": [
            "Touch typing means typing without looking at your hands.",
            "Your fingers rest on a row called the home row: A S D F and J K L ;",
            "Feel the small bumps on F and J. Those marks guide your index fingers home.",
            "Every other key is reached from this starting position.",
        ],
        "tip": "Sit up straight with both feet on the floor.",
    },
    "L1-L2": {
        "paragraphs": [
            "The home row is your base. Your fingers live here between keys.",
            "Left hand: A (pinky), S (ring), D (middle), F (index).",
            "Right hand: J (index), K (middle), L (ring), ; (pinky).",
            "The bumps on F and J help you find home without looking.",
        ],
        "tip": "Return to the home row after every key you reach for.",
    },
    "L1-L3": {
        "paragraphs": [
            "Your left hand covers four keys on the home row.",
            "Pinky on A, ring on S, middle on D, index on F.",
            "Your left index finger is the busiest — it also reaches up to T and down to B.",
        ],
        "tip": "Your wrist stays straight and relaxed.",
    },
    "L1-L4": {
        "paragraphs": [
            "Your right hand mirrors the left.",
            "Index on J, middle on K, ring on L, pinky on ;.",
            "Your right index finger also reaches up to Y and down to M.",
        ],
        "tip": "Keep your thumbs near the space bar, not curled under.",
    },
}

LEVEL_1_POSITION = {
    "title": "Home Position",
    "paragraphs": [
        "Now let's feel the home row.",
        "Type each key as it appears. Rest your fingers on A S D F J K L ;",
        "Keep your eyes on the screen. Let your fingers do the walking.",
    ],
    "tip": "Slow and smooth is better than fast and sloppy.",
}

# ---------------------------------------------------------------------------
# Real-world template banks
# ---------------------------------------------------------------------------

PUNCTUATION_TEMPLATES = {
    "L7-L1": [
        "The quick brown fox ran, jumped, and kept going.",
        "Start small. Learn often. Improve every day.",
        "Practice, patience, and progress go hand in hand.",
        "Typing well takes time, but it is worth it.",
    ],
    "L7-L2": [
        "Hello, how are you today?",
        "Did you finish the report yet?",
        "Wow, that was fast!",
        "Can you type without looking at the keys?",
    ],
    "L7-L3": [
        "That's a great idea!",
        "It's time to review your work.",
        "She said, \"Keep practicing every day.\"",
        "Don't forget to take short breaks.",
    ],
    "L7-L4": [
        "The rules are simple: be accurate, then be fast.",
        "Wait; we need to check this first.",
        "He gave one instruction: focus.",
        "Typing is a skill; accuracy comes before speed.",
    ],
    "L7-L5": [
        "We practiced the home row - it felt natural.",
        "The final report (chapter three) is ready.",
        "Speed improves slowly - patience is key.",
        "Our goals (accuracy and consistency) drive the plan.",
    ],
    "L7-L6": [
        "Hello, is everything ready?",
        "That's the last piece - check it now.",
        "We finished early; everyone did well.",
        "The meeting (at three) starts on time.",
        "Don't stop now. Keep going!",
    ],
    "L7-L7": [
        "The quick, brown fox jumps over the lazy dog!",
        "Can you type; accurately, and quickly?",
        "She said \"hello\" then walked away.",
        "We finished (the project) on time - great work!",
    ],
}

SYMBOL_TEMPLATES = {
    "L9-L1": [
        "Email me at user@example.com today.",
        "The discount code is #welcome20.",
        "That bag costs $49.99.",
        "Tag your post with #typing and @team.",
    ],
    "L9-L2": [
        "Save 50% on all courses today.",
        "Use 25% & 10% off together.",
        "Contact sales *support* for help.",
        "The coupon code is 20% off & free shipping.",
    ],
    "L9-L3": [
        "The answer is x + y = 10.",
        "If a < b then b > a.",
        "Add 5 + 3 = 8 to your totals.",
        "The rule is 2 + 2 = 4, no exceptions.",
    ],
    "L9-L4": [
        "Enter your details [name] and [email].",
        "The team {developers} met at noon.",
        "Use brackets [ ] and braces { } in code.",
        "Settings {theme: dark} saved.",
    ],
    "L9-L5": [
        "Contact support@example.com for help.",
        "Final price: $129.99 + tax.",
        "The task is 40% done & on schedule.",
        "Call 555-0123 (after 9 am).",
        "Save the file as report_2026.pdf",
    ],
}

REAL_WORLD_TEMPLATES = {
    "L10-L1": [
        "Good writing is clear, simple, and honest.",
        "I read for an hour each evening before bed.",
        "The library opens at nine and closes at six.",
        "A good morning starts with a quiet cup of tea.",
        "We walked to the park and watched the sun set.",
    ],
    "L10-L2": [
        "Hello Sarah, thank you for your message.",
        "I will send the report tomorrow afternoon.",
        "Please let me know if you have any questions.",
        "Best regards, Alex",
        "Thanks for the quick reply, I really appreciate it.",
    ],
    "L10-L3": [
        "The project deadline is Friday, August 21.",
        "Our quarterly revenue grew by 12 percent.",
        "Please review the attached budget before the meeting.",
        "The client approved the proposal this morning.",
        "We meet every Monday at ten to review progress.",
    ],
    "L10-L4": [
        "The mitochondria produce energy inside the cell.",
        "Photosynthesis converts sunlight into chemical energy.",
        "The square root of 144 is exactly 12.",
        "Water freezes at zero degrees Celsius at sea level.",
        "The periodic table organizes all known elements.",
    ],
    "L10-L5": [
        "Hi Alex, the final draft is attached (v3).",
        "The server logs show 2 errors @ 10:32 - fixed now.",
        "Order #7789 shipped today, arrives by Friday.",
        "Total cost: $1,245.60 including tax & shipping.",
        "Please review the notes {attached} before we meet.",
    ],
}

SPEED_TEMPLATES = {
    "L11-L1": [
        "Stay calm, stay smooth, keep a steady rhythm.",
        "Consistency beats raw speed on any long run.",
        "Fast bursts mean nothing if the pace cannot hold.",
        "Relax your shoulders and let the rhythm carry you.",
    ],
    "L11-L2": [
        "The rhythm of typing comes from steady small motions.",
        "Each key is a beat, and the space bar is the rest.",
        "Find your pace, hold it, and let speed follow.",
        "A smooth, even rhythm protects your accuracy.",
    ],
    "L11-L3": [
        "Go fast for twenty seconds, then ease off.",
        "Burst typing builds the muscles for real speed.",
        "Push the pace in short rounds, then recover.",
        "Bursts teach your fingers to sprint on demand.",
    ],
    "L11-L4": [
        "Even at speed, every letter still matters.",
        "Do not trade accuracy for raw pace.",
        "The fastest typist is the one who never stops.",
        "Correctness first, then add the gas pedal.",
    ],
    "L11-L5": [
        "Long text measures your staying power, not just a sprint.",
        "A five minute run reveals the habit of steady hands.",
        "Stay focused even when the words become routine.",
        "Sustained typing builds the endurance of a pro.",
        "Every session of focused practice compounds your skill.",
    ],
}

MASTERY_TEMPLATES = {
    "L12-L1": [
        "Professional typing is not a sprint; it is a craft built from daily, deliberate practice. The best typists do not think about individual keys. Their fingers have memorized every motion, and their minds stay free to think about the words themselves.",
        "Long-form writing exercises the whole skill: consistent rhythm, precise fingers, and the mental stamina to hold quality for minutes at a time.",
        "When you can type for five straight minutes without your accuracy slipping, you have stopped being a learner and started being a typist.",
    ],
    "L12-L2": [
        "The TCP protocol guarantees delivery by splitting data into segments, numbering them, and reassembling them in order at the destination.",
        "A balanced chemical equation has the same number of atoms on both sides; the coefficients must be adjusted carefully to preserve the totals.",
        "The function sorts the array in place and returns a boolean, throwing an error when the input is not an iterable collection.",
    ],
    "L12-L3": [
        "Invoice #2041: 12 units @ $49.50 = $594.00 + tax (8.25%).",
        "Email support@example.com or call (555) 012-3456 ext 7.",
        "Run `npm run build -- --mode production` before 4:00 PM.",
        "Coordinates: 37.7749 N, 122.4194 W (cached 10:30:22).",
        "The regex /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$/ matches emails.",
    ],
    "L12-L4": [
        "Sustained typing is the final test of a typist. The first minute is easy; the fourth minute is where discipline lives. Keep your posture, keep your rhythm, and keep your eyes off the keyboard.",
        "Professionals produce long documents, not just short sprints. Building the ability to type accurately for minutes at a time separates the hobbyist from the professional.",
    ],
    "L12-L5": [
        "Every keystroke is a decision made by muscle memory. The goal is to make that decision unconscious, automatic, and precise. Speed is the byproduct of accuracy, not the other way around.",
        "The best typists are not the ones who move their fingers fastest. They are the ones who move their fingers least. Economy of motion is the secret to professional typing.",
    ],
    "L12-L6": [
        "Technology evolves, but the keyboard remains the primary interface between human thought and digital expression. Mastering it is an investment that pays dividends across every digital task.",
        "From writing emails to coding applications, from taking notes to composing documents — typing speed and accuracy affect every aspect of digital productivity.",
    ],
    "L12-L7": [
        "This is your final challenge. Everything you have learned comes together here: home row precision, top and bottom row reach, numbers, symbols, punctuation, speed, and endurance.",
        "Take a breath. Settle into your posture. Trust your fingers. They know every key by now. Type at a pace you can hold for the entire session.",
    ],
}

ASSESSMENT_TEMPLATE = [
    "Typing mastery is the result of daily, deliberate practice. A professional typist keeps a steady rhythm, keeps their eyes on the screen, and trusts their fingers to find every key without hesitation.",
    "Accuracy is the foundation. Speed is the reward. Once your fingers know the home row, the top row, the bottom row, and every symbol, you can focus entirely on the words you are writing.",
    "The final assessment measures your sustained speed, accuracy, and consistency. Take a deep breath, settle into your posture, and type at a pace you can hold for the entire session.",
    "Remember the small bumps on F and J. They are your home base. Whenever you are unsure, come back home and reset. That habit is what makes professional typists look effortless.",
]

REQUIREMENTS = {
    1: (90.0, 0.0),
    2: (90.0, 8.0),
    3: (91.0, 10.0),
    4: (92.0, 12.0),
    5: (92.0, 15.0),
    6: (93.0, 18.0),
    7: (93.0, 20.0),
    8: (93.0, 20.0),
    9: (93.0, 22.0),
    10: (94.0, 25.0),
    11: (94.0, 30.0),
    12: (95.0, 45.0),
}

# ---------------------------------------------------------------------------
# 12-Lesson Curriculum (74 sub-lessons total)
# ---------------------------------------------------------------------------

HOME_ROW = ["a", "s", "d", "f", "j", "k", "l", ";"]
TOP_ROW = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"]
BOTTOM_ROW = ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"]
ALL_LETTERS = ["a", "s", "d", "f", "g", "h", "j", "k", "l", "q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "z", "x", "c", "v", "b", "n", "m"]

LEVELS: list[dict] = [
    # ── Lesson 1: Home Row Fundamentals (7 sub-lessons) ─────────────────
    {
        "id": "L1", "position": 1, "code": "L1", "title": "Home Row Fundamentals",
        "subtitle": "F J D K S L A ;", "icon": "compass", "color": "accent",
        "description": "Learn proper finger positioning on the home row.",
        "lessons": [
            {"id": "L1-L1", "title": "Meet the Keyboard", "kind": "info",
             "summary": "Learn the layout and how touch typing works.",
             "intro": LEVEL_1_INTRO["L1-L1"]},
            {"id": "L1-L2", "title": "Find the Home Row", "kind": "info",
             "summary": "Discover the home row and the F and J bumps.",
             "intro": LEVEL_1_INTRO["L1-L2"]},
            {"id": "L1-L3", "title": "Left Hand Position", "kind": "info",
             "summary": "Where your left hand rests.",
             "intro": LEVEL_1_INTRO["L1-L3"]},
            {"id": "L1-L4", "title": "Right Hand Position", "kind": "info",
             "summary": "Where your right hand rests.",
             "intro": LEVEL_1_INTRO["L1-L4"]},
            {"id": "L1-L5", "title": "F and J Keys", "kind": "guided",
             "summary": "Your index fingers find home.",
             "target_keys": ["f", "j"],
             "allowed_keys": ["f", "j"],
             "intro": {"title": "F and J", "paragraphs": [
                 "Place your left index finger on F and your right index finger on J.",
                 "Feel the small bumps — they help you find home without looking.",
             ], "tip": "Keep your other fingers relaxed above the home row."},
             "min_repetitions": 15},
            {"id": "L1-L6", "title": "D and K Keys", "kind": "guided",
             "summary": "Your middle fingers join the home row.",
             "target_keys": ["d", "k"],
             "allowed_keys": ["d", "k", "f", "j"],
             "intro": {"title": "D and K", "paragraphs": [
                 "Your left middle finger rests on D. Your right middle finger rests on K.",
                 "These keys sit next to your index fingers on the home row.",
             ], "tip": "Return to F and J after pressing D or K."},
             "min_repetitions": 15},
            {"id": "L1-L7", "title": "Home Position Practice", "kind": "guided",
             "summary": "Type all home row keys for the first time.",
             "target_keys": HOME_ROW,
             "allowed_keys": HOME_ROW,
             "intro": LEVEL_1_POSITION,
             "min_repetitions": 20},
        ],
    },
    # ── Lesson 2: Home Row Combinations (6 sub-lessons) ─────────────────
    {
        "id": "L2", "position": 2, "code": "L2", "title": "Home Row Combinations",
        "subtitle": "A S D F J K L ;", "icon": "home", "color": "accent",
        "description": "Master home row key combinations and simple sequences.",
        "lessons": [
            {"id": "L2-L1", "title": "Left Home Row", "kind": "keys",
             "target_keys": ["a", "s", "d", "f"],
             "allowed_keys": HOME_ROW,
             "summary": "Run the left hand across A S D F.",
             "min_repetitions": 20},
            {"id": "L2-L2", "title": "Right Home Row", "kind": "keys",
             "target_keys": ["j", "k", "l", ";"],
             "allowed_keys": HOME_ROW,
             "summary": "Run the right hand across J K L ;.",
             "min_repetitions": 20},
            {"id": "L2-L3", "title": "Alternating Hands", "kind": "keys",
             "target_keys": HOME_ROW,
             "allowed_keys": HOME_ROW,
             "summary": "Alternate between left and right hands.",
             "min_repetitions": 25},
            {"id": "L2-L4", "title": "Repeated Patterns", "kind": "keys",
             "target_keys": HOME_ROW,
             "allowed_keys": HOME_ROW,
             "summary": "Build muscle memory with repeated sequences.",
             "min_repetitions": 25},
            {"id": "L2-L5", "title": "Home Row Words", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW,
             "summary": "Type real words using only the home row: sad, lad, ask, fall.",
             "min_repetitions": 30},
            {"id": "L2-L6", "title": "Home Row Review", "kind": "mixed",
             "target_keys": [], "allowed_keys": HOME_ROW,
             "summary": "Bring it all together with a final home row test.",
             "min_repetitions": 30},
        ],
    },
    # ── Lesson 3: Top Row Introduction (7 sub-lessons) ──────────────────
    {
        "id": "L3", "position": 3, "code": "L3", "title": "Top Row Introduction",
        "subtitle": "Q W E R T Y U I O P", "icon": "arrow-up", "color": "accent",
        "description": "Reach up to the top row one key at a time.",
        "lessons": [
            {"id": "L3-L1", "title": "Left Hand Top Row", "kind": "keys",
             "target_keys": ["q", "w", "e", "r", "t"],
             "allowed_keys": HOME_ROW + ["q", "w", "e", "r", "t"],
             "summary": "Q W E R T — your left hand reaches up.",
             "min_repetitions": 25},
            {"id": "L3-L2", "title": "Right Hand Top Row", "kind": "keys",
             "target_keys": ["y", "u", "i", "o", "p"],
             "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Y U I O P — your right hand reaches up.",
             "min_repetitions": 25},
            {"id": "L3-L3", "title": "Top + Home Left", "kind": "keys",
             "target_keys": ["q", "w", "e", "r", "t", "a", "s", "d", "f"],
             "allowed_keys": HOME_ROW + ["q", "w", "e", "r", "t"],
             "summary": "Combine left top row with home row.",
             "min_repetitions": 30},
            {"id": "L3-L4", "title": "Top + Home Right", "kind": "keys",
             "target_keys": ["y", "u", "i", "o", "p", "j", "k", "l", ";"],
             "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Combine right top row with home row.",
             "min_repetitions": 30},
            {"id": "L3-L5", "title": "Full Top Row", "kind": "keys",
             "target_keys": TOP_ROW,
             "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "All ten top row keys.",
             "min_repetitions": 30},
            {"id": "L3-L6", "title": "Top Row Words", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Mix home and top rows: we, were, tree, write, read.",
             "min_repetitions": 40},
            {"id": "L3-L7", "title": "Top Row Review", "kind": "mixed",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Combine every key you know so far.",
             "min_repetitions": 40},
        ],
    },
    # ── Lesson 4: Top Row Practice (6 sub-lessons) ──────────────────────
    {
        "id": "L4", "position": 4, "code": "L4", "title": "Top Row Practice",
        "subtitle": "T Y R U E I W O Q P", "icon": "arrow-up", "color": "accent",
        "description": "Solidify top row skills with real words and accuracy drills.",
        "lessons": [
            {"id": "L4-L1", "title": "Top Row Key Combos", "kind": "keys",
             "target_keys": TOP_ROW,
             "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Two and three key combinations on the top row.",
             "min_repetitions": 30},
            {"id": "L4-L2", "title": "Short Words", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Type short words using top and home rows.",
             "max_len": 5, "min_repetitions": 35},
            {"id": "L4-L3", "title": "Medium Words", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Longer words for better flow.",
             "min_repetitions": 40},
            {"id": "L4-L4", "title": "Alternating Hand Exercises", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Words that require alternating hands.",
             "min_repetitions": 40},
            {"id": "L4-L5", "title": "Accuracy Drill", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Focus on accuracy over speed.",
             "min_repetitions": 40},
            {"id": "L4-L6", "title": "Top Row Final Review", "kind": "mixed",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW,
             "summary": "Complete top row assessment.",
             "min_repetitions": 50},
        ],
    },
    # ── Lesson 5: Bottom Row Introduction (7 sub-lessons) ───────────────
    {
        "id": "L5", "position": 5, "code": "L5", "title": "Bottom Row Introduction",
        "subtitle": "Z X C V B N M , . /", "icon": "arrow-down", "color": "accent",
        "description": "Reach down to the bottom row and complete the alphabet.",
        "lessons": [
            {"id": "L5-L1", "title": "Left Bottom Row", "kind": "keys",
             "target_keys": ["z", "x", "c", "v", "b"],
             "allowed_keys": HOME_ROW + TOP_ROW + ["z", "x", "c", "v", "b"],
             "summary": "Z X C V B — your left hand reaches down.",
             "min_repetitions": 25},
            {"id": "L5-L2", "title": "Right Bottom Row", "kind": "keys",
             "target_keys": ["n", "m", ",", ".", "/"],
             "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "N M , . / — your right hand reaches down.",
             "min_repetitions": 25},
            {"id": "L5-L3", "title": "Full Bottom Row", "kind": "keys",
             "target_keys": BOTTOM_ROW,
             "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "All bottom row keys together.",
             "min_repetitions": 30},
            {"id": "L5-L4", "title": "Bottom Row Words", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "Words using all three rows.",
             "min_repetitions": 40},
            {"id": "L5-L5", "title": "Bottom Row Combos", "kind": "keys",
             "target_keys": BOTTOM_ROW,
             "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "Key combinations across the bottom row.",
             "min_repetitions": 35},
            {"id": "L5-L6", "title": "Three Row Practice", "kind": "words",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "Mix all three rows in real words.",
             "min_repetitions": 45},
            {"id": "L5-L7", "title": "Bottom Row Review", "kind": "mixed",
             "target_keys": [], "allowed_keys": HOME_ROW + TOP_ROW + BOTTOM_ROW,
             "summary": "The complete alphabet assessment.",
             "min_repetitions": 50},
        ],
    },
    # ── Lesson 6: Full Alphabet Practice (6 sub-lessons) ────────────────
    {
        "id": "L6", "position": 6, "code": "L6", "title": "Full Alphabet Practice",
        "subtitle": "All 26 letters", "icon": "layout", "color": "accent",
        "description": "Focus heavily on accuracy and finger discipline across the full alphabet.",
        "lessons": [
            {"id": "L6-L1", "title": "Letters A to M", "kind": "keys",
             "target_keys": ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
             "allowed_keys": ALL_LETTERS,
             "summary": "Review the letters your left and right hands control.",
             "min_repetitions": 35},
            {"id": "L6-L2", "title": "Letters N to Z", "kind": "keys",
             "target_keys": ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "z", "x", "c", "v", "b", "n", "m"],
             "allowed_keys": ALL_LETTERS,
             "summary": "Review the outer letters and their fingers.",
             "min_repetitions": 35},
            {"id": "L6-L3", "title": "Common Words", "kind": "words",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Type the words you actually use every day.",
             "min_repetitions": 50},
            {"id": "L6-L4", "title": "Word Patterns", "kind": "words",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Train common letter pairs and syllables.",
             "min_repetitions": 50},
            {"id": "L6-L5", "title": "Simple Sentences", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Put words together into real sentences.",
             "min_repetitions": 60},
            {"id": "L6-L6", "title": "Full Alphabet Review", "kind": "mixed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Type a full paragraph from start to finish.",
             "min_repetitions": 80},
        ],
    },
    # ── Lesson 7: Words & Common Patterns (7 sub-lessons) ───────────────
    {
        "id": "L7", "position": 7, "code": "L7", "title": "Words & Common Patterns",
        "subtitle": "Real English words", "icon": "type", "color": "accent",
        "description": "Move from isolated keys to common English words and patterns.",
        "lessons": [
            {"id": "L7-L1", "title": "Period & Comma", "kind": "punctuation",
             "target_keys": [",", "."], "allowed_keys": ALL_LETTERS,
             "summary": "End sentences and separate ideas.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L1"], "test_count": 4},
             "min_repetitions": 40},
            {"id": "L7-L2", "title": "Question & Exclamation", "kind": "punctuation",
             "target_keys": ["?", "!"], "allowed_keys": ALL_LETTERS,
             "summary": "Ask questions and add emphasis.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L2"], "test_count": 4},
             "min_repetitions": 40},
            {"id": "L7-L3", "title": "Apostrophe & Quotes", "kind": "punctuation",
             "target_keys": ["'", '"'], "allowed_keys": ALL_LETTERS,
             "summary": "Contractions and quoted speech.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L3"], "test_count": 4},
             "min_repetitions": 40},
            {"id": "L7-L4", "title": "Colon & Semicolon", "kind": "punctuation",
             "target_keys": [":", ";"], "allowed_keys": ALL_LETTERS,
             "summary": "Link clauses and introduce lists.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L4"], "test_count": 4},
             "min_repetitions": 40},
            {"id": "L7-L5", "title": "Dash & Parentheses", "kind": "punctuation",
             "target_keys": ["-", "(", ")"], "allowed_keys": ALL_LETTERS,
             "summary": "Add asides and parenthetical notes.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L5"], "test_count": 4},
             "min_repetitions": 40},
            {"id": "L7-L6", "title": "Common Letter Combinations", "kind": "words",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Train th, sh, ch, er, an, and other common pairs.",
             "min_repetitions": 50},
            {"id": "L7-L7", "title": "Punctuation Review", "kind": "punctuation",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "All punctuation together in real text.",
             "config": {"templates": PUNCTUATION_TEMPLATES["L7-L7"], "test_count": 5},
             "min_repetitions": 50},
        ],
    },
    # ── Lesson 8: Speed Development (6 sub-lessons) ─────────────────────
    {
        "id": "L8", "position": 8, "code": "L8", "title": "Speed Development",
        "subtitle": "Faster with accuracy", "icon": "gauge", "color": "accent",
        "description": "Build speed while maintaining accuracy.",
        "lessons": [
            {"id": "L8-L1", "title": "Consistency", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Hold a steady pace across the whole text.",
             "config": {"templates": SPEED_TEMPLATES["L11-L1"], "test_sentences": 6},
             "min_repetitions": 80},
            {"id": "L8-L2", "title": "Rhythm", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Find a smooth, even rhythm.",
             "config": {"templates": SPEED_TEMPLATES["L11-L2"], "test_sentences": 6},
             "min_repetitions": 80},
            {"id": "L8-L3", "title": "Burst Typing", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Short fast bursts, then recover.",
             "config": {"templates": SPEED_TEMPLATES["L11-L3"], "test_sentences": 6},
             "min_repetitions": 80},
            {"id": "L8-L4", "title": "Speed Intervals", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Sprint and rest in intervals.",
             "config": {"templates": SPEED_TEMPLATES["L11-L4"], "test_sentences": 6},
             "min_repetitions": 80},
            {"id": "L8-L5", "title": "Accuracy Under Speed", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Speed up without letting accuracy fall.",
             "config": {"templates": SPEED_TEMPLATES["L11-L5"], "test_sentences": 6},
             "min_repetitions": 80},
            {"id": "L8-L6", "title": "Speed Assessment", "kind": "mixed",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Put your speed to the test.",
             "min_repetitions": 80},
        ],
    },
    # ── Lesson 9: Numbers & Symbols (5 sub-lessons) ─────────────────────
    {
        "id": "L9", "position": 9, "code": "L9", "title": "Numbers & Symbols",
        "subtitle": "1 2 3 @ # $ % & *", "icon": "hash", "color": "accent",
        "description": "Introduce numbers, shift, and common symbols progressively.",
        "lessons": [
            {"id": "L9-L1", "title": "Digits 1 to 0", "kind": "numbers",
             "target_keys": ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
             "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
             "summary": "The full number row.",
             "config": {"steps_kind": "runs", "test_kind": "runs"},
             "min_repetitions": 30},
            {"id": "L9-L2", "title": "Numbers in Context", "kind": "numbers",
             "target_keys": ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
             "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ",", ".", ":", "%", "+"],
             "summary": "Dates, times, percentages, and totals.",
             "config": {"steps_kind": "data", "test_kind": "data"},
             "min_repetitions": 40},
            {"id": "L9-L3", "title": "Common Symbols", "kind": "symbols",
             "target_keys": ["@", "#", "$", "%", "&", "*"],
             "allowed_keys": ALL_LETTERS + ["@", "#", "$", "%", "&", "*", "."],
             "summary": "Emails, tags, prices, and discounts.",
             "config": {"templates": SYMBOL_TEMPLATES["L9-L1"] + SYMBOL_TEMPLATES["L9-L2"], "test_count": 4},
             "min_repetitions": 30},
            {"id": "L9-L4", "title": "Brackets & Operators", "kind": "symbols",
             "target_keys": ["+", "=", "<", ">", "[", "]", "{", "}"],
             "allowed_keys": ALL_LETTERS + ["+", "=", "<", ">", "[", "]", "{", "}", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
             "summary": "Math, comparison, and code brackets.",
             "config": {"templates": SYMBOL_TEMPLATES["L9-L3"] + SYMBOL_TEMPLATES["L9-L4"], "test_count": 4},
             "min_repetitions": 30},
            {"id": "L9-L5", "title": "Real-World Symbols", "kind": "symbols",
             "target_keys": [], "allowed_keys": ALL_LETTERS + ["@", "#", "$", "%", "&", "*", "+", "=", "<", ">", "[", "]", "{", "}", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", ",", "-", "(", ")", "_"],
             "summary": "Everything together, the way you'll use it.",
             "config": {"templates": SYMBOL_TEMPLATES["L9-L5"], "test_count": 5},
             "min_repetitions": 40},
        ],
    },
    # ── Lesson 10: Sentences (5 sub-lessons) ────────────────────────────
    {
        "id": "L10", "position": 10, "code": "L10", "title": "Sentences",
        "subtitle": "Full sentences", "icon": "align-left", "color": "accent",
        "description": "Full sentences with capitalization, punctuation, and natural rhythm.",
        "lessons": [
            {"id": "L10-L1", "title": "Left Shift + Home Row", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Type A S D F with your left pinky on Shift.",
             "config": {"capitals": "left", "test_sentences": 3},
             "min_repetitions": 40},
            {"id": "L10-L2", "title": "Right Shift + Home Row", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Type J K L ; with your right pinky on Shift.",
             "config": {"capitals": "right", "test_sentences": 3},
             "min_repetitions": 40},
            {"id": "L10-L3", "title": "Capitalized Sentences", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "The sun is bright. My name is Alex.",
             "config": {"capitals": "sentence", "test_sentences": 4},
             "min_repetitions": 50},
            {"id": "L10-L4", "title": "Mixed Case", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Capitals wherever they belong.",
             "config": {"capitals": "mixed", "test_sentences": 5},
             "min_repetitions": 60},
            {"id": "L10-L5", "title": "Natural Rhythm", "kind": "sentences",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Type with natural flow and punctuation.",
             "config": {"capitals": "mixed", "test_sentences": 5},
             "min_repetitions": 60},
        ],
    },
    # ── Lesson 11: Advanced Typing (5 sub-lessons) ──────────────────────
    {
        "id": "L11", "position": 11, "code": "L11", "title": "Advanced Typing",
        "subtitle": "Longer passages", "icon": "zap", "color": "accent",
        "description": "Longer passages, difficult combinations, and mixed characters.",
        "lessons": [
            {"id": "L11-L1", "title": "Real-World Writing", "kind": "real_world",
             "target_keys": [], "allowed_keys": ALL_LETTERS,
             "summary": "Clear everyday writing.",
             "config": {"templates": REAL_WORLD_TEMPLATES["L10-L1"], "test_count": 5},
             "min_repetitions": 50},
            {"id": "L11-L2", "title": "Email & Business", "kind": "real_world",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", ":", ";", "-", "(", ")"],
             "summary": "Professional correspondence.",
             "config": {"templates": REAL_WORLD_TEMPLATES["L10-L2"] + REAL_WORLD_TEMPLATES["L10-L3"], "test_count": 5},
             "min_repetitions": 50},
            {"id": "L11-L3", "title": "Technical & School", "kind": "real_world",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", ";", "(", ")"],
             "summary": "Science, math, and study notes.",
             "config": {"templates": REAL_WORLD_TEMPLATES["L10-L4"] + REAL_WORLD_TEMPLATES["L10-L5"], "test_count": 5},
             "min_repetitions": 50},
            {"id": "L11-L4", "title": "Mixed Characters", "kind": "real_world",
             "target_keys": [], "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ",", ".", ":", ";", "/", "-", "#", "$", "%", "@", "+", "&", "(", ")", "_", "[", "]", "{", "}", "<", ">", "'", '"'],
             "summary": "The whole keyboard in real use.",
             "config": {"templates": REAL_WORLD_TEMPLATES["L10-L5"], "test_count": 6},
             "min_repetitions": 60},
            {"id": "L11-L5", "title": "Speed & Accuracy Challenge", "kind": "speed",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", "'", ";", ":", "-", "(", ")"],
             "summary": "Push your speed while maintaining accuracy.",
             "config": {"templates": SPEED_TEMPLATES["L11-L4"] + SPEED_TEMPLATES["L11-L5"], "test_sentences": 6},
             "min_repetitions": 80},
        ],
    },
    # ── Lesson 12: Mastery (7 sub-lessons) ──────────────────────────────
    {
        "id": "L12", "position": 12, "code": "L12", "title": "Mastery",
        "subtitle": "Professional typing", "icon": "award", "color": "accent",
        "description": "Final course level. Long passages, high speed, and the assessment.",
        "lessons": [
            {"id": "L12-L1", "title": "Long-Form Writing", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", "."],
             "summary": "Type paragraphs without stopping.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L1"], "test_count": 2},
             "min_repetitions": 120},
            {"id": "L12-L2", "title": "Technical Text", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", ";", "(", ")"],
             "summary": "Dense, technical writing with precision.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L2"], "test_count": 2},
             "min_repetitions": 120},
            {"id": "L12-L3", "title": "Mixed Symbols & Numbers", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ",", ".", ":", ";", "/", "-", "#", "$", "%", "@", "+", "&", "(", ")", "_", "[", "]", "{", "}", "<", ">", "'", '"', "*", "="],
             "summary": "Everything on the keyboard at once.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L3"], "test_count": 2},
             "min_repetitions": 120},
            {"id": "L12-L4", "title": "Sustained Typing", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", "'", ";"],
             "summary": "Five minutes of consistent professional output.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L4"], "test_count": 2},
             "min_repetitions": 150},
            {"id": "L12-L5", "title": "High-Speed Typing", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + [",", ".", "'", ";", ":", "-", "(", ")"],
             "summary": "Push your limits with fast-paced passages.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L5"], "test_count": 3},
             "min_repetitions": 150},
            {"id": "L12-L6", "title": "Real-World Mastery", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ",", ".", ":", ";", "/", "-", "#", "$", "%", "@", "+", "&", "(", ")", "_", "[", "]", "{", "}", "<", ">", "'", '"', "*", "="],
             "summary": "Professional-grade mixed typing.",
             "config": {"templates": MASTERY_TEMPLATES["L12-L6"], "test_count": 3},
             "min_repetitions": 150},
            {"id": "L12-L7", "title": "Final Assessment", "kind": "assessment",
             "target_keys": [], "allowed_keys": ALL_LETTERS + ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ",", ".", "?", "'", ";", ":", "-", "(", ")", "!", "@", "#", "$", "%"],
             "summary": "The 5-minute exam for the Typing Master Certificate.",
             "required_accuracy": 95.0,
             "required_wpm": 60.0,
             "min_repetitions": 200,
             "config": {"templates": ASSESSMENT_TEMPLATE + MASTERY_TEMPLATES["L12-L7"], "test_count": 4, "is_final": True},
             "final_test": True},
        ],
    },
]

STEPS_BY_KIND = {
    "info": ["intro"],
    "guided": ["intro", "keys", "test"],
    "keys": ["intro", "keys", "combinations", "test"],
    "words": ["intro", "words", "test"],
    "sentences": ["intro", "words", "sentences", "test"],
    "mixed": ["intro", "words", "sentences", "test"],
    "punctuation": ["intro", "words", "templates", "test"],
    "symbols": ["intro", "words", "templates", "test"],
    "numbers": ["intro", "numbers", "test"],
    "real_world": ["intro", "templates", "test"],
    "speed": ["intro", "words", "sentences", "test"],
    "assessment": ["intro", "words", "templates", "test"],
}

STEP_TITLES = {
    "intro": "Get ready",
    "keys": "Individual keys",
    "combinations": "Key combinations",
    "words": "Word practice",
    "sentences": "Sentence practice",
    "numbers": "Number practice",
    "templates": "Focused practice",
    "test": "Final test",
}


def _current_lesson_ids() -> set[str]:
    """Collect all lesson IDs defined in the current LEVELS."""
    ids: set[str] = set()
    for lvl in LEVELS:
        for les in lvl["lessons"]:
            ids.add(les["id"])
    return ids


def ensure_learning_course(db: Session) -> None:
    """Seed the course, levels, lessons, and steps. Idempotent."""
    course = db.query(LearningCourse).filter(LearningCourse.id == COURSE_ID).first()
    if course is None:
        course = LearningCourse(
            id=COURSE_ID,
            code="typing-academy",
            title="Typing Academy",
            description="Learn to touch type from zero to professional.",
            icon="book-open",
            published=True,
        )
        db.add(course)

    for lvl in LEVELS:
        level = db.query(LearningLevel).filter(LearningLevel.id == lvl["id"]).first()
        if level is None:
            level = LearningLevel(
                id=lvl["id"],
                course_id=COURSE_ID,
                position=lvl["position"],
                code=lvl["code"],
                title=lvl["title"],
                subtitle=lvl["subtitle"],
                description=lvl["description"],
                icon=lvl["icon"],
                color=lvl["color"],
                published=True,
            )
            db.add(level)
            db.flush()

        req_acc, req_wpm = REQUIREMENTS.get(lvl["position"], (90.0, 10.0))
        for idx, raw in enumerate(lvl["lessons"], start=1):
            ldata = dict(raw)
            lesson_id = ldata["id"]
            lesson = db.query(LearningLesson).filter(LearningLesson.id == lesson_id).first()
            is_final = ldata.pop("final_test", False)
            kind = ldata.pop("kind", "keys")
            intro = ldata.pop("intro", None)
            config = dict(ldata.pop("config", {}))
            if is_final:
                req_acc, req_wpm = 95.0, 60.0
            if lesson is None:
                lesson = LearningLesson(
                    id=lesson_id,
                    level_id=lvl["id"],
                    position=idx,
                    code=f"{lvl['id']}-{idx}",
                    title=ldata["title"],
                    summary=ldata.get("summary", ""),
                    kind=kind,
                    target_keys=ldata.get("target_keys", []),
                    allowed_keys=ldata.get("allowed_keys", []),
                    required_accuracy=ldata.get("required_accuracy", req_acc),
                    required_wpm=ldata.get("required_wpm", req_wpm),
                    min_repetitions=ldata.get("min_repetitions", 20),
                    config=config,
                    published=True,
                )
                db.add(lesson)
                db.flush()
            else:
                lesson.title = ldata["title"]
                lesson.summary = ldata.get("summary", lesson.summary)
                lesson.kind = kind
                lesson.target_keys = ldata.get("target_keys", lesson.target_keys)
                lesson.allowed_keys = ldata.get("allowed_keys", lesson.allowed_keys)
                lesson.required_accuracy = ldata.get("required_accuracy", req_acc)
                lesson.required_wpm = ldata.get("required_wpm", req_wpm)
                lesson.min_repetitions = ldata.get("min_repetitions", lesson.min_repetitions)
                lesson.config = config
                db.flush()

            # steps — first delete steps whose type no longer belongs to this kind
            new_step_types = set(STEPS_BY_KIND[kind])
            old_steps_all = db.query(LessonStep).filter(LessonStep.lesson_id == lesson_id).all()
            for old_step in old_steps_all:
                if old_step.type not in new_step_types:
                    db.delete(old_step)
            db.flush()

            existing_steps = {s.type: s for s in db.query(LessonStep).filter(LessonStep.lesson_id == lesson_id).all()}
            for pos, stype in enumerate(STEPS_BY_KIND[kind], start=1):
                step = existing_steps.get(stype)
                step_cfg: dict = {}
                if stype == "intro" and intro:
                    step_cfg = dict(intro)
                if stype == "test" and is_final:
                    step_cfg = {
                        "required_accuracy": lesson.required_accuracy,
                        "required_wpm": lesson.required_wpm,
                        "is_final": True,
                    }
                if step is None:
                    step = LessonStep(
                        id=f"{lesson_id}-{stype}",
                        lesson_id=lesson_id,
                        position=pos,
                        type=stype,
                        title=STEP_TITLES.get(stype),
                        config=step_cfg,
                    )
                    db.add(step)
                else:
                    step.position = pos
                    step.title = STEP_TITLES.get(stype)
                    if step_cfg:
                        step.config = step_cfg

    # Soft-delete orphaned lessons no longer in the curriculum
    current_ids = _current_lesson_ids()
    orphaned = (
        db.query(LearningLesson)
        .filter(LearningLesson.id.notin_(current_ids), LearningLesson.published.is_(True))
        .all()
    )
    for orphan in orphaned:
        orphan.published = False

    _ensure_configs(db)
    db.commit()


DEFAULT_CONFIGS: dict[str, dict] = {
    "mastery_min_repetitions": {"value": 30},
    "mastery_accuracy": {"value": 95.0},
    "weak_key_min_repetitions": {"value": 5},
    "weak_key_accuracy": {"value": 90.0},
    "practice_modes": {"value": ["weak_keys", "accuracy", "speed", "consistency", "words", "sentences", "punctuation", "numbers", "mixed"]},
    "daily_goal_options": {"value": [5, 10, 15, 20, 30]},
    "placement_test_seconds": {"value": 60},
}


def _ensure_configs(db: Session) -> None:
    for key, item in DEFAULT_CONFIGS.items():
        existing = db.query(LearningConfig).filter(LearningConfig.key == key).first()
        if existing is None:
            db.add(LearningConfig(key=key, value=item["value"]))


def get_config_value(db: Session, key: str):
    row = db.query(LearningConfig).filter(LearningConfig.key == key).first()
    return row.value if row else None
