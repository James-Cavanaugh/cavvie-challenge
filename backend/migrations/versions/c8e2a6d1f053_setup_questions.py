"""setup questions for new members

Everyone who already has an account counts as done, so nobody is stopped on their way in.

Revision ID: c8e2a6d1f053
Revises: b6d4f0a9c317
Create Date: 2026-12-31 23:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c8e2a6d1f053'
down_revision = 'b6d4f0a9c317'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('user', sa.Column('setup_done', sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade():
    op.drop_column('user', 'setup_done')
