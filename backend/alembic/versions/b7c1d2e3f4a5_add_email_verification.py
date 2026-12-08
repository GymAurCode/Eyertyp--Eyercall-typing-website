"""add email verification state and single-use verification tokens

Revision ID: b7c1d2e3f4a5
Revises: c9d0e1f2a3b4

Existing accounts stay unverified: there is no reliable evidence in the schema
that they ever proved ownership of their address, and validation never resets a
password, user id, or any row outside the two new columns.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7c1d2e3f4a5"
down_revision: Union[str, None] = "c9d0e1f2a3b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    user_columns = {column["name"] for column in inspector.get_columns("users")}

    if "is_email_verified" not in user_columns:
        op.add_column(
            "users",
            sa.Column(
                "is_email_verified",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("false"),
            ),
        )
    if "email_verified_at" not in user_columns:
        op.add_column(
            "users",
            sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        )

    if not inspector.has_table("email_verification_tokens"):
        op.create_table(
            "email_verification_tokens",
            sa.Column("id", sa.CHAR(length=36), primary_key=True),
            sa.Column("user_id", sa.CHAR(length=36), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("request_ip", sa.String(length=45), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_email_verification_tokens_user_id",
            "email_verification_tokens",
            ["user_id"],
        )
        op.create_index(
            "ix_email_verification_tokens_token_hash",
            "email_verification_tokens",
            ["token_hash"],
            unique=True,
        )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("email_verification_tokens"):
        with op.batch_alter_table("email_verification_tokens") as batch_op:
            batch_op.drop_index("ix_email_verification_tokens_token_hash")
            batch_op.drop_index("ix_email_verification_tokens_user_id")
        op.drop_table("email_verification_tokens")

    user_columns = {column["name"] for column in inspector.get_columns("users")}
    with op.batch_alter_table("users") as batch_op:
        if "email_verified_at" in user_columns:
            batch_op.drop_column("email_verified_at")
        if "is_email_verified" in user_columns:
            batch_op.drop_column("is_email_verified")
