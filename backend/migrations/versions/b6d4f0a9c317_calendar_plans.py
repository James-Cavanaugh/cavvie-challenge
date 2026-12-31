"""plans that can skip a day, be joined and be read by a phone's calendar

Revision ID: b6d4f0a9c317
Revises: a1c7e5b2d904
Create Date: 2026-12-31 23:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b6d4f0a9c317'
down_revision = 'a1c7e5b2d904'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('calendar_plan') as batch:
        batch.add_column(sa.Column('skip_days', sa.JSON(), nullable=True))
        batch.add_column(sa.Column('host_plan_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('host_day', sa.Date(), nullable=True))
        batch.create_foreign_key('fk_calendar_plan_host', 'calendar_plan', ['host_plan_id'], ['id'], ondelete='SET NULL')
        batch.create_index('ix_calendar_plan_host_plan_id', ['host_plan_id'])
    with op.batch_alter_table('user') as batch:
        batch.add_column(sa.Column('calendar_token', sa.String(length=64), nullable=True))
        batch.create_index('ix_user_calendar_token', ['calendar_token'], unique=True)


def downgrade():
    with op.batch_alter_table('user') as batch:
        batch.drop_index('ix_user_calendar_token')
        batch.drop_column('calendar_token')
    with op.batch_alter_table('calendar_plan') as batch:
        batch.drop_index('ix_calendar_plan_host_plan_id')
        batch.drop_constraint('fk_calendar_plan_host', type_='foreignkey')
        batch.drop_column('host_day')
        batch.drop_column('host_plan_id')
        batch.drop_column('skip_days')
