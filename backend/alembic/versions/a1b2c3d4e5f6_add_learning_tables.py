"""add learning tables

Revision ID: a1b2c3d4e5f6
Revises: 440f66d35ec6
Create Date: 2026-08-18 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'a1b2c3d4e5f6'
down_revision = '440f66d35ec6'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('learning_courses',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('title', sa.String(length=128), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('icon', sa.String(length=32), nullable=False),
    sa.Column('published', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_learning_courses_code'), 'learning_courses', ['code'], unique=True)

    op.create_table('learning_levels',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('course_id', sa.String(length=64), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('title', sa.String(length=128), nullable=False),
    sa.Column('subtitle', sa.String(length=255), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('icon', sa.String(length=32), nullable=False),
    sa.Column('color', sa.String(length=16), nullable=False),
    sa.Column('published', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['course_id'], ['learning_courses.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('course_id', 'position', name='uq_level_course_position')
    )
    op.create_index(op.f('ix_learning_levels_code'), 'learning_levels', ['code'], unique=True)
    op.create_index(op.f('ix_learning_levels_course_id'), 'learning_levels', ['course_id'], unique=False)

    op.create_table('learning_lessons',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('level_id', sa.String(length=64), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('title', sa.String(length=128), nullable=False),
    sa.Column('summary', sa.String(length=255), nullable=False),
    sa.Column('kind', sa.String(length=24), nullable=False),
    sa.Column('target_keys', sa.JSON(), nullable=False),
    sa.Column('allowed_keys', sa.JSON(), nullable=False),
    sa.Column('required_accuracy', sa.Float(), nullable=False),
    sa.Column('required_wpm', sa.Float(), nullable=False),
    sa.Column('required_consistency', sa.Float(), nullable=False),
    sa.Column('min_repetitions', sa.Integer(), nullable=False),
    sa.Column('config', sa.JSON(), nullable=False),
    sa.Column('published', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['level_id'], ['learning_levels.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('level_id', 'position', name='uq_lesson_level_position')
    )
    op.create_index(op.f('ix_learning_lessons_code'), 'learning_lessons', ['code'], unique=True)
    op.create_index(op.f('ix_learning_lessons_level_id'), 'learning_lessons', ['level_id'], unique=False)

    op.create_table('lesson_steps',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('lesson_id', sa.String(length=64), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('type', sa.String(length=24), nullable=False),
    sa.Column('title', sa.String(length=128), nullable=True),
    sa.Column('config', sa.JSON(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['lesson_id'], ['learning_lessons.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('lesson_id', 'position', name='uq_step_lesson_position')
    )
    op.create_index('ix_lesson_steps_lesson_order', 'lesson_steps', ['lesson_id', 'position'], unique=False)
    op.create_index(op.f('ix_lesson_steps_lesson_id'), 'lesson_steps', ['lesson_id'], unique=False)

    op.create_table('user_learning_progress',
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('course_id', sa.String(length=64), nullable=True),
    sa.Column('started_at', sa.DateTime(), nullable=True),
    sa.Column('completed_lessons', sa.Integer(), nullable=False),
    sa.Column('practice_minutes_total', sa.Integer(), nullable=False),
    sa.Column('daily_goal_minutes', sa.Integer(), nullable=False),
    sa.Column('placement_level_id', sa.String(length=64), nullable=True),
    sa.Column('placement_wpm', sa.Float(), nullable=True),
    sa.Column('placement_accuracy', sa.Float(), nullable=True),
    sa.Column('certificate_awarded', sa.Boolean(), nullable=False),
    sa.Column('certificate_awarded_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('user_id')
    )

    op.create_table('lesson_attempts',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('lesson_id', sa.String(length=64), nullable=False),
    sa.Column('passed', sa.Boolean(), nullable=False),
    sa.Column('source', sa.String(length=16), nullable=False),
    sa.Column('is_retry', sa.Boolean(), nullable=False),
    sa.Column('wpm', sa.Float(), nullable=False),
    sa.Column('accuracy', sa.Float(), nullable=False),
    sa.Column('consistency', sa.Float(), nullable=False),
    sa.Column('errors', sa.Integer(), nullable=False),
    sa.Column('correct_chars', sa.Integer(), nullable=False),
    sa.Column('incorrect_chars', sa.Integer(), nullable=False),
    sa.Column('extra_chars', sa.Integer(), nullable=False),
    sa.Column('elapsed_ms', sa.Integer(), nullable=False),
    sa.Column('key_stats', sa.JSON(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['lesson_id'], ['learning_lessons.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_lesson_attempts_user_created', 'lesson_attempts', ['user_id', 'created_at'], unique=False)
    op.create_index('ix_lesson_attempts_user_lesson', 'lesson_attempts', ['user_id', 'lesson_id'], unique=False)
    op.create_index(op.f('ix_lesson_attempts_lesson_id'), 'lesson_attempts', ['lesson_id'], unique=False)
    op.create_index(op.f('ix_lesson_attempts_user_id'), 'lesson_attempts', ['user_id'], unique=False)

    op.create_table('key_mastery',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('key', sa.String(length=4), nullable=False),
    sa.Column('correct_count', sa.Integer(), nullable=False),
    sa.Column('incorrect_count', sa.Integer(), nullable=False),
    sa.Column('repetitions', sa.Integer(), nullable=False),
    sa.Column('accuracy', sa.Float(), nullable=False),
    sa.Column('mastered', sa.Boolean(), nullable=False),
    sa.Column('mastered_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'key', name='uq_key_mastery_user_key')
    )
    op.create_index(op.f('ix_key_mastery_user_id'), 'key_mastery', ['user_id'], unique=False)

    op.create_table('practice_sessions',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('mode', sa.String(length=32), nullable=False),
    sa.Column('duration_ms', sa.Integer(), nullable=False),
    sa.Column('chars', sa.Integer(), nullable=False),
    sa.Column('errors', sa.Integer(), nullable=False),
    sa.Column('accuracy', sa.Float(), nullable=False),
    sa.Column('wpm', sa.Float(), nullable=False),
    sa.Column('focus_keys', sa.JSON(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_practice_sessions_user_created', 'practice_sessions', ['user_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_practice_sessions_user_id'), 'practice_sessions', ['user_id'], unique=False)

    op.create_table('practice_recommendations',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('mode', sa.String(length=32), nullable=False),
    sa.Column('focus_keys', sa.JSON(), nullable=True),
    sa.Column('reason', sa.String(length=255), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_practice_rec_user_created', 'practice_recommendations', ['user_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_practice_recommendations_user_id'), 'practice_recommendations', ['user_id'], unique=False)

    op.create_table('daily_practice',
    sa.Column('id', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.String(length=64), nullable=False),
    sa.Column('day', sa.String(length=10), nullable=False),
    sa.Column('time_ms', sa.Integer(), nullable=False),
    sa.Column('lessons_completed', sa.Integer(), nullable=False),
    sa.Column('practice_sessions', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'day', name='uq_daily_practice_user_day')
    )
    op.create_index(op.f('ix_daily_practice_user_id'), 'daily_practice', ['user_id'], unique=False)

    op.create_table('learning_configs',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('value', sa.JSON(), nullable=False),
    sa.Column('updated_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('key')
    )


def downgrade() -> None:
    op.drop_table('learning_configs')
    op.drop_index(op.f('ix_daily_practice_user_id'), table_name='daily_practice')
    op.drop_table('daily_practice')
    op.drop_index('ix_practice_rec_user_created', table_name='practice_recommendations')
    op.drop_index(op.f('ix_practice_recommendations_user_id'), table_name='practice_recommendations')
    op.drop_table('practice_recommendations')
    op.drop_index('ix_practice_sessions_user_created', table_name='practice_sessions')
    op.drop_index(op.f('ix_practice_sessions_user_id'), table_name='practice_sessions')
    op.drop_table('practice_sessions')
    op.drop_index(op.f('ix_key_mastery_user_id'), table_name='key_mastery')
    op.drop_table('key_mastery')
    op.drop_index('ix_lesson_attempts_user_lesson', table_name='lesson_attempts')
    op.drop_index('ix_lesson_attempts_user_created', table_name='lesson_attempts')
    op.drop_index(op.f('ix_lesson_attempts_user_id'), table_name='lesson_attempts')
    op.drop_index(op.f('ix_lesson_attempts_lesson_id'), table_name='lesson_attempts')
    op.drop_table('lesson_attempts')
    op.drop_table('user_learning_progress')
    op.drop_index('ix_lesson_steps_lesson_order', table_name='lesson_steps')
    op.drop_index(op.f('ix_lesson_steps_lesson_id'), table_name='lesson_steps')
    op.drop_table('lesson_steps')
    op.drop_index(op.f('ix_learning_lessons_level_id'), table_name='learning_lessons')
    op.drop_index(op.f('ix_learning_lessons_code'), table_name='learning_lessons')
    op.drop_table('learning_lessons')
    op.drop_index(op.f('ix_learning_levels_course_id'), table_name='learning_levels')
    op.drop_index(op.f('ix_learning_levels_code'), table_name='learning_levels')
    op.drop_table('learning_levels')
    op.drop_index(op.f('ix_learning_courses_code'), table_name='learning_courses')
    op.drop_table('learning_courses')
