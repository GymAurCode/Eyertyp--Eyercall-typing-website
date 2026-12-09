"""add user display names

Revision ID: f1a2b3c4d5e
Revises: f0a1b2c3d4e5
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f1a2b3c4d5e"
down_revision: Union[str, None] = "f0a1b2c3d4e5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "display_name" not in {column["name"] for column in inspector.get_columns("users")}:
        op.add_column("users", sa.Column("display_name", sa.String(length=50), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "display_name" in {column["name"] for column in inspector.get_columns("users")}:
        op.drop_column("users", "display_name")
