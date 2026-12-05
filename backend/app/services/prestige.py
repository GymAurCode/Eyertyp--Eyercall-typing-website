"""Prestige title service with streak tracking and tier calculation."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum

from sqlalchemy.orm import Session

from app.models import (
    PrestigeTitle,
    PrestigeTitleHistory,
    LeaderboardEntry,
    TestResult,
)


class PrestigeTier(str, Enum):
    DOMINANT = "dominant"
    LEGENDARY = "legendary"
    MYTHICAL = "mythical"
    TRANSCENDENT = "transcendent"
    ETERNAL = "eternal"


# Tier thresholds and metadata
TIER_CONFIG = {
    PrestigeTier.DOMINANT: {
        "name": "Dominant",
        "description": "Rising through the ranks",
        "min_top100": 0,
        "min_top10": 0,
        "min_top3": 0,
        "min_wins": 0,
        "color": "#6B7280",  # Gray
        "animation": "subtle",
    },
    PrestigeTier.LEGENDARY: {
        "name": "Legendary",
        "description": "A force to be reckoned with",
        "min_top100": 10,
        "min_top10": 0,
        "min_top3": 0,
        "min_wins": 0,
        "color": "#3B82F6",  # Blue
        "animation": "pulse",
    },
    PrestigeTier.MYTHICAL: {
        "name": "Mythical",
        "description": "Among the elite few",
        "min_top100": 25,
        "min_top10": 5,
        "min_top3": 0,
        "min_wins": 0,
        "color": "#8B5CF6",  # Purple
        "animation": "glow",
    },
    PrestigeTier.TRANSCENDENT: {
        "name": "Transcendent",
        "description": "Beyond mortal limits",
        "min_top100": 50,
        "min_top10": 15,
        "min_top3": 5,
        "min_wins": 0,
        "color": "#F59E0B",  # Gold
        "animation": "sparkle",
    },
    PrestigeTier.ETERNAL: {
        "name": "Eternal",
        "description": "Immortal typing legend",
        "min_top100": 100,
        "min_top10": 30,
        "min_top3": 10,
        "min_wins": 3,
        "color": "#EF4444",  # Red
        "animation": "legendary",
    },
}

TIER_ORDER = [
    PrestigeTier.DOMINANT,
    PrestigeTier.LEGENDARY,
    PrestigeTier.MYTHICAL,
    PrestigeTier.TRANSCENDENT,
    PrestigeTier.ETERNAL,
]


def get_or_create_prestige(db: Session, user_id: str) -> PrestigeTitle:
    """Get or create prestige title for user."""
    prestige = db.query(PrestigeTitle).filter(PrestigeTitle.user_id == user_id).first()
    if prestige is None:
        prestige = PrestigeTitle(
            user_id=user_id,
            current_tier=PrestigeTier.DOMINANT.value,
            consecutive_top3=0,
            consecutive_top10=0,
            consecutive_top100=0,
            best_wpm_streak=0,
            total_top3_finishes=0,
            total_top10_finishes=0,
            total_top100_finishes=0,
            tier_earned_at=datetime.now(timezone.utc),
            last_evaluated_at=datetime.now(timezone.utc),
        )
        db.add(prestige)
        db.flush()
    return prestige


def calculate_tier(db: Session, user_id: str) -> PrestigeTier:
    """Calculate the appropriate prestige tier based on user's leaderboard performance."""
    prestige = get_or_create_prestige(db, user_id)

    # Check each tier from highest to lowest
    for tier in reversed(TIER_ORDER):
        config = TIER_CONFIG[tier]
        if (
            prestige.total_top100_finishes >= config["min_top100"]
            and prestige.total_top10_finishes >= config["min_top10"]
            and prestige.total_top3_finishes >= config["min_top3"]
            and prestige.total_top3_finishes >= config["min_wins"]
        ):
            return tier

    return PrestigeTier.DOMINANT


def evaluate_prestige_after_result(
    db: Session,
    user_id: str,
    result: TestResult,
    rank: int | None,
    total_players: int | None,
) -> PrestigeTier | None:
    """Evaluate and update prestige tier after a test result. Returns new tier if upgraded."""
    if rank is None or total_players is None:
        return None

    prestige = get_or_create_prestige(db, user_id)

    # Update streak and total counts
    is_top100 = rank <= 100
    is_top10 = rank <= 10
    is_top3 = rank <= 3
    is_win = rank == 1

    # Update consecutive streaks
    if is_top100:
        prestige.consecutive_top100 += 1
    else:
        prestige.consecutive_top100 = 0

    if is_top10:
        prestige.consecutive_top10 += 1
    else:
        prestige.consecutive_top10 = 0

    if is_top3:
        prestige.consecutive_top3 += 1
    else:
        prestige.consecutive_top3 = 0

    # Update total counts
    if is_top100:
        prestige.total_top100_finishes += 1
    if is_top10:
        prestige.total_top10_finishes += 1
    if is_top3:
        prestige.total_top3_finishes += 1

    # Update best WPM streak
    if result.adjusted_wpm > prestige.best_wpm_streak:
        prestige.best_wpm_streak = result.adjusted_wpm

    prestige.last_evaluated_at = datetime.now(timezone.utc)

    # Calculate new tier
    old_tier = PrestigeTier(prestige.current_tier)
    new_tier = calculate_tier(db, user_id)

    # If tier upgraded, update and record history
    if TIER_ORDER.index(new_tier) > TIER_ORDER.index(old_tier):
        prestige.current_tier = new_tier.value
        prestige.tier_earned_at = datetime.now(timezone.utc)

        # Record history
        history = PrestigeTitleHistory(
            user_id=user_id,
            previous_tier=old_tier.value,
            new_tier=new_tier.value,
            change_reason="leaderboard_performance",
            wpm=result.adjusted_wpm,
            accuracy=result.accuracy,
            rank=rank,
            total_players=total_players,
            consecutive_top3=prestige.consecutive_top3,
            consecutive_top10=prestige.consecutive_top10,
            consecutive_top100=prestige.consecutive_top100,
            result_id=result.id,
        )
        db.add(history)
        db.flush()

        return new_tier

    db.flush()
    return None


def get_prestige_info(db: Session, user_id: str) -> dict:
    """Get prestige information for a user."""
    prestige = get_or_create_prestige(db, user_id)
    tier = PrestigeTier(prestige.current_tier)
    config = TIER_CONFIG[tier]

    return {
        "tier": tier.value,
        "name": config["name"],
        "description": config["description"],
        "color": config["color"],
        "animation": config["animation"],
        "earned_at": prestige.tier_earned_at.isoformat(),
        "stats": {
            "consecutive_top3": prestige.consecutive_top3,
            "consecutive_top10": prestige.consecutive_top10,
            "consecutive_top100": prestige.consecutive_top100,
            "total_top3_finishes": prestige.total_top3_finishes,
            "total_top10_finishes": prestige.total_top10_finishes,
            "total_top100_finishes": prestige.total_top100_finishes,
            "best_wpm_streak": prestige.best_wpm_streak,
        },
    }


def get_prestige_history(db: Session, user_id: str, limit: int = 10) -> list[dict]:
    """Get prestige title change history for a user."""
    history = (
        db.query(PrestigeTitleHistory)
        .filter(PrestigeTitleHistory.user_id == user_id)
        .order_by(PrestigeTitleHistory.created_at.desc())
        .limit(limit)
        .all()
    )

    return [
        {
            "previous_tier": h.previous_tier,
            "new_tier": h.new_tier,
            "change_reason": h.change_reason,
            "wpm": h.wpm,
            "accuracy": h.accuracy,
            "rank": h.rank,
            "total_players": h.total_players,
            "consecutive_top3": h.consecutive_top3,
            "consecutive_top10": h.consecutive_top10,
            "consecutive_top100": h.consecutive_top100,
            "created_at": h.created_at.isoformat(),
        }
        for h in history
    ]


def get_all_tiers() -> list[dict]:
    """Get all prestige tier definitions for frontend display."""
    return [
        {
            "tier": tier.value,
            "name": config["name"],
            "description": config["description"],
            "color": config["color"],
            "animation": config["animation"],
            "requirements": {
                "min_top100": config["min_top100"],
                "min_top10": config["min_top10"],
                "min_top3": config["min_top3"],
                "min_wins": config["min_wins"],
            },
        }
        for tier, config in TIER_CONFIG.items()
    ]
