"""Add AI opponents and synthetic QA result markers.

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-02-18

This migration is deliberately defensive about ``bot_profiles``.  The API has
historically called ``Base.metadata.create_all()`` during startup, which creates
missing tables but never alters existing ones.  On a database that started at an
older revision, that can leave ``bot_profiles`` present while this migration is
still unapplied.  A plain ``create_table`` would then fail with "table already
exists" and the new columns would never be added.  The checks below make the
migration complete the schema instead of aborting on that half-created state.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _inspector():
    return sa.inspect(op.get_bind())


def _columns(table: str) -> set[str]:
    inspector = _inspector()
    if not inspector.has_table(table):
        return set()
    return {column["name"] for column in inspector.get_columns(table)}


def _indexes(table: str) -> set[str]:
    inspector = _inspector()
    if not inspector.has_table(table):
        return set()
    return {index["name"] for index in inspector.get_indexes(table)}


def _has_foreign_key(table: str, column: str, referred_table: str) -> bool:
    inspector = _inspector()
    if not inspector.has_table(table):
        return False
    return any(
        foreign_key.get("constrained_columns") == [column]
        and foreign_key.get("referred_table") == referred_table
        for foreign_key in inspector.get_foreign_keys(table)
    )


def _has_check(table: str, name: str) -> bool:
    inspector = _inspector()
    if not inspector.has_table(table):
        return False
    return any(
        constraint.get("name") == name
        for constraint in inspector.get_check_constraints(table)
    )


def upgrade() -> None:
    if not _inspector().has_table("bot_profiles"):
        op.create_table(
            "bot_profiles",
            sa.Column("id", sa.CHAR(length=36), nullable=False),
            sa.Column("username", sa.String(length=32), nullable=False),
            sa.Column("avatar_url", sa.Text(), nullable=True),
            sa.Column("bot_title", sa.String(length=80), nullable=False),
            sa.Column("skill_level", sa.String(length=16), nullable=False),
            sa.Column("base_wpm", sa.Float(), nullable=False),
            sa.Column("base_accuracy", sa.Float(), nullable=False),
            sa.Column("tests_completed", sa.Integer(), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False),
            sa.Column("last_generated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_active_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
    if "ix_bot_profiles_username" not in _indexes("bot_profiles"):
        op.create_index("ix_bot_profiles_username", "bot_profiles", ["username"], unique=True)

    test_columns = _columns("test_results")
    test_indexes = _indexes("test_results")
    if (
        "is_synthetic" not in test_columns
        or "synthetic_batch_id" not in test_columns
        or "ix_test_results_is_synthetic" not in test_indexes
        or "ix_test_results_synthetic_batch_id" not in test_indexes
    ):
        with op.batch_alter_table("test_results") as batch:
            if "is_synthetic" not in test_columns:
                batch.add_column(
                    sa.Column("is_synthetic", sa.Boolean(), nullable=False, server_default=sa.false())
                )
            if "synthetic_batch_id" not in test_columns:
                batch.add_column(sa.Column("synthetic_batch_id", sa.String(length=64), nullable=True))
            if "ix_test_results_is_synthetic" not in test_indexes:
                batch.create_index("ix_test_results_is_synthetic", ["is_synthetic"])
            if "ix_test_results_synthetic_batch_id" not in test_indexes:
                batch.create_index("ix_test_results_synthetic_batch_id", ["synthetic_batch_id"])

    leaderboard_columns = _columns("leaderboard_entries")
    leaderboard_indexes = _indexes("leaderboard_entries")
    user_column = next(
        (
            column
            for column in _inspector().get_columns("leaderboard_entries")
            if column["name"] == "user_id"
        ),
        None,
    )
    result_column = next(
        (
            column
            for column in _inspector().get_columns("leaderboard_entries")
            if column["name"] == "result_id"
        ),
        None,
    )
    needs_user_nullable = bool(user_column and not user_column.get("nullable"))
    needs_result_nullable = bool(result_column and not result_column.get("nullable"))
    needs_participant_check = not _has_check(
        "leaderboard_entries", "ck_leaderboard_entries_participant"
    )
    needs_bot_fk = not _has_foreign_key(
        "leaderboard_entries", "bot_id", "bot_profiles"
    )
    if (
        "bot_id" not in leaderboard_columns
        or needs_user_nullable
        or needs_result_nullable
        or "ix_leaderboard_entries_bot_id" not in leaderboard_indexes
        or needs_bot_fk
        or needs_participant_check
    ):
        with op.batch_alter_table("leaderboard_entries") as batch:
            if needs_user_nullable:
                batch.alter_column("user_id", existing_type=sa.CHAR(length=36), nullable=True)
            if needs_result_nullable:
                batch.alter_column("result_id", existing_type=sa.CHAR(length=36), nullable=True)
            if "bot_id" not in leaderboard_columns:
                batch.add_column(sa.Column("bot_id", sa.CHAR(length=36), nullable=True))
            if needs_bot_fk:
                batch.create_foreign_key(
                    "fk_leaderboard_entries_bot_id", "bot_profiles", ["bot_id"], ["id"]
                )
            if "ix_leaderboard_entries_bot_id" not in leaderboard_indexes:
                batch.create_index("ix_leaderboard_entries_bot_id", ["bot_id"])
            if needs_participant_check:
                batch.create_check_constraint(
                    "ck_leaderboard_entries_participant",
                    "(user_id IS NOT NULL AND result_id IS NOT NULL AND bot_id IS NULL) OR "
                    "(user_id IS NULL AND result_id IS NULL AND bot_id IS NOT NULL)",
                )


def downgrade() -> None:
    raise RuntimeError(
        "Revision e5f6a7b8c9d0 is intentionally irreversible: downgrading could "
        "delete pre-existing bot_profiles rows or synthetic-result provenance."
    )
