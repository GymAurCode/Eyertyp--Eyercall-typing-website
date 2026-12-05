"""Add AI opponents and synthetic QA result markers.

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-02-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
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
    op.create_index("ix_bot_profiles_username", "bot_profiles", ["username"], unique=True)

    with op.batch_alter_table("test_results") as batch:
        batch.add_column(sa.Column("is_synthetic", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column("synthetic_batch_id", sa.String(length=64), nullable=True))
        batch.create_index("ix_test_results_is_synthetic", ["is_synthetic"])
        batch.create_index("ix_test_results_synthetic_batch_id", ["synthetic_batch_id"])

    with op.batch_alter_table("leaderboard_entries") as batch:
        batch.alter_column("user_id", existing_type=sa.CHAR(length=36), nullable=True)
        batch.alter_column("result_id", existing_type=sa.CHAR(length=36), nullable=True)
        batch.add_column(sa.Column("bot_id", sa.CHAR(length=36), nullable=True))
        batch.create_foreign_key("fk_leaderboard_entries_bot_id", "bot_profiles", ["bot_id"], ["id"])
        batch.create_index("ix_leaderboard_entries_bot_id", ["bot_id"])
        batch.create_check_constraint(
            "ck_leaderboard_entries_participant",
            "(user_id IS NOT NULL AND result_id IS NOT NULL AND bot_id IS NULL) OR "
            "(user_id IS NULL AND result_id IS NULL AND bot_id IS NOT NULL)",
        )


def downgrade() -> None:
    with op.batch_alter_table("leaderboard_entries") as batch:
        batch.drop_constraint("ck_leaderboard_entries_participant", type_="check")
        batch.drop_index("ix_leaderboard_entries_bot_id")
        batch.drop_constraint("fk_leaderboard_entries_bot_id", type_="foreignkey")
        batch.drop_column("bot_id")
        batch.alter_column("result_id", existing_type=sa.CHAR(length=36), nullable=False)
        batch.alter_column("user_id", existing_type=sa.CHAR(length=36), nullable=False)

    with op.batch_alter_table("test_results") as batch:
        batch.drop_index("ix_test_results_synthetic_batch_id")
        batch.drop_index("ix_test_results_is_synthetic")
        batch.drop_column("synthetic_batch_id")
        batch.drop_column("is_synthetic")

    op.drop_index("ix_bot_profiles_username", table_name="bot_profiles")
    op.drop_table("bot_profiles")