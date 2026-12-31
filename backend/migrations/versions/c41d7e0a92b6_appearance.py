"""appearance preferences

Revision ID: c41d7e0a92b6
Revises: bd1b3c559c45
Create Date: 2026-12-30 18:30:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c41d7e0a92b6'
down_revision = 'bd1b3c559c45'
branch_labels = None
depends_on = None


def upgrade():
    # A plain ADD COLUMN: batch mode would rebuild "user", which other tables reference.
    op.add_column('user', sa.Column('appearance', sa.JSON(), nullable=True))


def downgrade():
    op.drop_column('user', 'appearance')
