"""several reactions per person, and waves

Revision ID: e7a4c2d9518f
Revises: d52e8f1b03c7
Create Date: 2026-12-31 15:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e7a4c2d9518f'
down_revision = 'd52e8f1b03c7'
branch_labels = None
depends_on = None


def upgrade():
    # Batch mode rebuilds the table on SQLite. Nothing references "reaction", so that is safe here.
    with op.batch_alter_table('reaction') as batch:
        batch.drop_constraint('uq_reaction_post_id', type_='unique')
        batch.create_unique_constraint('uq_reaction_post_id', ['post_id', 'user_id', 'emoji'])
    op.create_table(
        'wave',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('receiver_id', sa.Integer(), nullable=False),
        sa.Column('sender_id', sa.Integer(), nullable=False),
        sa.Column('since', sa.Date(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['receiver_id'], ['user.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['sender_id'], ['user.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('receiver_id', 'sender_id', 'since'),
    )
    op.create_index(op.f('ix_wave_receiver_id'), 'wave', ['receiver_id'])
    op.create_index(op.f('ix_wave_sender_id'), 'wave', ['sender_id'])


def downgrade():
    op.drop_index(op.f('ix_wave_sender_id'), table_name='wave')
    op.drop_index(op.f('ix_wave_receiver_id'), table_name='wave')
    op.drop_table('wave')
    # Back to one per person: the first one stays.
    op.execute('DELETE FROM reaction WHERE id NOT IN (SELECT MIN(id) FROM reaction GROUP BY post_id, user_id)')
    with op.batch_alter_table('reaction') as batch:
        batch.drop_constraint('uq_reaction_post_id', type_='unique')
        batch.create_unique_constraint('uq_reaction_post_id', ['post_id', 'user_id'])
