"""phone numbers, so the group can text someone who has gone quiet

Nullable: members who joined before this add theirs from the feed.

Revision ID: a1c7e5b2d904
Revises: f3b9d1c6a284
Create Date: 2026-12-31 22:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a1c7e5b2d904'
down_revision = 'f3b9d1c6a284'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('user', sa.Column('phone', sa.String(length=16), nullable=True))


def downgrade():
    op.drop_column('user', 'phone')
