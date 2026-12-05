"""add multiplayer tables

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-09-14 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "c3d4e5f6a7b8"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # multiplayer_rooms
    op.create_table(
        "multiplayer_rooms",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("room_code", sa.String(8), nullable=False, unique=True),
        sa.Column("host_user_id", sa.CHAR(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("room_name", sa.String(64), nullable=False, server_default=""),
        sa.Column("status", sa.String(16), nullable=False, server_default="waiting"),
        sa.Column("countdown_duration", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("test_duration", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("language", sa.String(8), nullable=False, server_default="en"),
        sa.Column("mode", sa.String(16), nullable=False, server_default="time"),
        sa.Column("punctuation", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("numbers", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("stop_on_error", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("max_players", sa.Integer(), nullable=False, server_default="8"),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_room_code", "multiplayer_rooms", ["room_code"])
    op.create_index("ix_room_status", "multiplayer_rooms", ["status"])

    # multiplayer_room_players
    op.create_table(
        "multiplayer_room_players",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("room_id", sa.CHAR(36), sa.ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.CHAR(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("is_ready", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("is_connected", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("is_host", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("joined_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("last_seen", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_rp_room_user", "multiplayer_room_players", ["room_id", "user_id"], unique=True)

    # multiplayer_challenges
    op.create_table(
        "multiplayer_challenges",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("room_id", sa.CHAR(36), sa.ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("language", sa.String(8), nullable=False, server_default="en"),
        sa.Column("mode", sa.String(16), nullable=False, server_default="time"),
        sa.Column("duration", sa.Integer(), nullable=False),
        sa.Column("countdown", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("ends_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # multiplayer_challenge_results
    op.create_table(
        "multiplayer_challenge_results",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("challenge_id", sa.CHAR(36), sa.ForeignKey("multiplayer_challenges.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.CHAR(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("wpm", sa.Float(), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=False),
        sa.Column("errors", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("characters", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("correct_chars", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completion_time", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("keystrokes", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("rank", sa.Integer(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_cr_challenge_user", "multiplayer_challenge_results", ["challenge_id", "user_id"], unique=True)

    # multiplayer_room_messages
    op.create_table(
        "multiplayer_room_messages",
        sa.Column("id", sa.CHAR(36), primary_key=True),
        sa.Column("room_id", sa.CHAR(36), sa.ForeignKey("multiplayer_rooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.CHAR(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("multiplayer_room_messages")
    op.drop_index("ix_cr_challenge_user", table_name="multiplayer_challenge_results")
    op.drop_table("multiplayer_challenge_results")
    op.drop_table("multiplayer_challenges")
    op.drop_index("ix_rp_room_user", table_name="multiplayer_room_players")
    op.drop_table("multiplayer_room_players")
    op.drop_index("ix_room_status", table_name="multiplayer_rooms")
    op.drop_index("ix_room_code", table_name="multiplayer_rooms")
    op.drop_table("multiplayer_rooms")
