"""add season recovery serialization

Revision ID: 5e7f8a9b0c1d
Revises: fadc1d983272
Create Date: 2026-12-03 18:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "5e7f8a9b0c1d"
down_revision = "fadc1d983272"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "season_coordinator",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.execute(sa.text("INSERT INTO season_coordinator (id) VALUES (1)"))


def downgrade() -> None:
    op.drop_table("season_coordinator")
