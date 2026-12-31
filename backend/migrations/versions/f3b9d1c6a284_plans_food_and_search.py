"""workout times, calorie plans, macros, other names; weigh-ins always shared

Weigh-ins used to have a profile-wide privacy switch. It goes away, and new weigh-ins are shared.
Nothing that was private becomes visible: for members who had it switched off, every past weigh-in
is marked unshared, weight goals become private, and reached weight goals keep their number hidden.

Revision ID: f3b9d1c6a284
Revises: e7a4c2d9518f
Create Date: 2026-12-31 20:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f3b9d1c6a284'
down_revision = 'e7a4c2d9518f'
branch_labels = None
depends_on = None

COLUMNS = [
    ('user', 'nutrition', sa.JSON()),
    ('user', 'training', sa.JSON()),
    ('exercise', 'aliases', sa.JSON()),
    ('stretch', 'aliases', sa.JSON()),
    ('stretch', 'areas', sa.JSON()),
    ('food_item', 'protein', sa.Float()),
    ('food_item', 'carbs', sa.Float()),
    ('food_item', 'fat', sa.Float()),
    ('calendar_plan', 'start_time', sa.String(length=5)),
    ('calendar_plan', 'items', sa.JSON()),
    ('calendar_plan', 'done_days', sa.JSON()),
]

user = sa.table('user', sa.column('id', sa.Integer), sa.column('privacy', sa.JSON))
post = sa.table('post', sa.column('id', sa.Integer), sa.column('user_id', sa.Integer), sa.column('kind', sa.String), sa.column('data', sa.JSON))
goal = sa.table('goal', sa.column('user_id', sa.Integer), sa.column('metric', sa.String), sa.column('is_public', sa.Boolean))


def upgrade():
    # Plain ADD COLUMN: rebuilding "user" on SQLite would cascade into every table that points at it.
    for table, name, kind in COLUMNS:
        op.add_column(table, sa.Column(name, kind, nullable=True))

    db = op.get_bind()
    for user_id, privacy in db.execute(sa.select(user.c.id, user.c.privacy)).all():
        privacy = dict(privacy or {})
        if privacy.pop('weight', True) is False:
            rows = db.execute(sa.select(post.c.id, post.c.kind, post.c.data).where(post.c.user_id == user_id, post.c.kind.in_(['weight', 'milestone']))).all()
            for post_id, kind, data in rows:
                data = dict(data or {})
                if kind == 'weight':
                    data['shareNumber'] = False
                elif data.get('metric') == 'weight':
                    data['private'] = True
                else:
                    continue
                db.execute(sa.update(post).where(post.c.id == post_id).values(data=data))
            db.execute(sa.update(goal).where(goal.c.user_id == user_id, goal.c.metric == 'weight').values(is_public=False))
        db.execute(sa.update(user).where(user.c.id == user_id).values(privacy=privacy))


def downgrade():
    # The old switch comes back at its default. Weigh-ins marked unshared above stay unshared.
    for table, name, _kind in reversed(COLUMNS):
        op.drop_column(table, name)
