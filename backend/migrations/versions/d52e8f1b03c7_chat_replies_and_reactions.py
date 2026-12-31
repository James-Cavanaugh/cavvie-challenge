"""chat replies and message reactions

Revision ID: d52e8f1b03c7
Revises: c41d7e0a92b6
Create Date: 2026-12-31 10:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd52e8f1b03c7'
down_revision = 'c41d7e0a92b6'
branch_labels = None
depends_on = None


def upgrade():
    # A plain ADD COLUMN: batch mode would rebuild "message", which notifications reference.
    op.add_column('message', sa.Column('reply_to_id', sa.Integer(), nullable=True))
    op.create_table(
        'message_reaction',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('message_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('emoji', sa.String(length=16), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['message_id'], ['message.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['user.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('message_id', 'user_id'),
    )
    op.create_index(op.f('ix_message_reaction_message_id'), 'message_reaction', ['message_id'])
    op.create_index(op.f('ix_message_reaction_user_id'), 'message_reaction', ['user_id'])


def downgrade():
    op.drop_index(op.f('ix_message_reaction_user_id'), table_name='message_reaction')
    op.drop_index(op.f('ix_message_reaction_message_id'), table_name='message_reaction')
    op.drop_table('message_reaction')
    op.drop_column('message', 'reply_to_id')
