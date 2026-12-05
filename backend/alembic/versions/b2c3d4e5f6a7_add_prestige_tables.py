"""add prestige tables

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-08-18 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'b2c3d4e5f6a7'
down_revision = 'a1b2c3d4e5f6'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('prestige_titles',
    sa.Column('id', sa.String(length=36), nullable=False),
    sa.Column('user_id', sa.String(length=36), nullable=False),
    sa.Column('current_tier', sa.String(length=20), nullable=False),
    sa.Column('consecutive_top3', sa.Integer(), nullable=False),
    sa.Column('consecutive_top10', sa.Integer(), nullable=False),
    sa.Column('consecutive_top100', sa.Integer(), nullable=False),
    sa.Column('best_wpm_streak', sa.Integer(), nullable=False),
    sa.Column('total_top3_finishes', sa.Integer(), nullable=False),
    sa.Column('total_top10_finishes', sa.Integer(), nullable=False),
    sa.Column('total_top100_finishes', sa.Integer(), nullable=False),
    sa.Column('tier_earned_at', sa.DateTime(), nullable=False),
    sa.Column('last_evaluated_at', sa.DateTime(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_prestige_titles_user_id'), 'prestige_titles', ['user_id'], unique=True)

    op.create_table('prestige_title_history',
    sa.Column('id', sa.String(length=36), nullable=False),
    sa.Column('user_id', sa.String(length=36), nullable=False),
    sa.Column('previous_tier', sa.String(length=20), nullable=True),
    sa.Column('new_tier', sa.String(length=20), nullable=False),
    sa.Column('change_reason', sa.String(length=50), nullable=False),
    sa.Column('wpm', sa.Float(), nullable=False),
    sa.Column('accuracy', sa.Float(), nullable=False),
    sa.Column('rank', sa.Integer(), nullable=False),
    sa.Column('total_players', sa.Integer(), nullable=False),
    sa.Column('consecutive_top3', sa.Integer(), nullable=False),
    sa.Column('consecutive_top10', sa.Integer(), nullable=False),
    sa.Column('consecutive_top100', sa.Integer(), nullable=False),
    sa.Column('result_id', sa.String(length=36), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['result_id'], ['test_results.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_prestige_history_user_created', 'prestige_title_history', ['user_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_prestige_title_history_result_id'), 'prestige_title_history', ['result_id'], unique=False)
    op.create_index(op.f('ix_prestige_title_history_user_id'), 'prestige_title_history', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_prestige_title_history_user_id'), table_name='prestige_title_history')
    op.drop_index(op.f('ix_prestige_title_history_result_id'), table_name='prestige_title_history')
    op.drop_index('ix_prestige_history_user_created', table_name='prestige_title_history')
    op.drop_table('prestige_title_history')
    op.drop_index(op.f('ix_prestige_titles_user_id'), table_name='prestige_titles')
    op.drop_table('prestige_titles')
