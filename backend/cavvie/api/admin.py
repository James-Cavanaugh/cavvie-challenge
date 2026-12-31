"""Admin panel: invite codes, accounts, password resets, the default library, backups.

Removing posts, comments and messages uses the normal delete routes, which
already let admins delete anyone's.
"""

from __future__ import annotations

from datetime import timedelta
from functools import wraps

from flask import abort
from sqlalchemy import func, select

from ..backup import list_backups, run_backup
from ..extensions import db
from ..models import Exercise, FoodItem, InviteCode, Message, Post, Stretch, User, utcnow
from ..notify import push
from ..schemas import AdminUserPatchIn, AnnouncementIn, ExerciseIn, ExercisePatchIn, FoodItemIn, InviteIn, StretchIn, StretchPatchIn
from ..security import hash_invite_code, hash_password, new_invite_code, temporary_password
from ..serializers import exercise_json, food_json, iso, stretch_json
from . import body, bp, me
from .library import slug_key


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not me().is_admin:
            abort(403, description="Only admins can do that.")
        return view(*args, **kwargs)

    return wrapped


def _invite_json(invite: InviteCode) -> dict:
    return {
        "id": str(invite.id),
        "hint": invite.hint,
        "label": invite.label,
        "maxUses": invite.max_uses,
        "uses": invite.uses,
        "expiresAt": iso(invite.expires_at),
        "revoked": invite.revoked_at is not None,
        "usable": invite.usable(),
        "createdAt": iso(invite.created_at),
    }


def _account_json(user: User, post_counts: dict[int, int]) -> dict:
    return {
        "id": str(user.id),
        "handle": user.username,
        "name": user.display_name,
        "isAdmin": user.is_admin,
        "active": user.active,
        "mustChangePassword": user.must_change_password,
        "joined": iso(user.created_at),
        "lastLogin": iso(user.last_login_at),
        "posts": post_counts.get(user.id, 0),
    }


@bp.get("/admin/overview")
@admin_required
def overview():
    users = db.session.scalars(select(User).order_by(User.id)).all()
    counts = dict(db.session.execute(select(Post.user_id, func.count(Post.id)).group_by(Post.user_id)).all())
    invites = db.session.scalars(select(InviteCode).order_by(InviteCode.created_at.desc())).all()
    return {
        "accounts": [_account_json(u, counts) for u in users],
        "invites": [_invite_json(i) for i in invites],
        "totals": {
            "posts": db.session.scalar(select(func.count(Post.id))) or 0,
            "messages": db.session.scalar(select(func.count(Message.id))) or 0,
        },
        "backups": list_backups()[:10],
    }


@bp.post("/admin/invites")
@admin_required
def create_invite():
    data = body(InviteIn)
    code = new_invite_code()
    invite = InviteCode(
        code_hash=hash_invite_code(code),
        hint=code[-4:],
        label=data.label,
        max_uses=data.maxUses,
        expires_at=utcnow() + timedelta(days=data.expiresInDays) if data.expiresInDays else None,
        created_by_id=me().id,
    )
    db.session.add(invite)
    db.session.commit()
    # The only time the code is ever shown: it is stored hashed.
    return {"code": code, "invite": _invite_json(invite)}, 201


@bp.delete("/admin/invites/<int:invite_id>")
@admin_required
def revoke_invite(invite_id: int):
    invite = db.get_or_404(InviteCode, invite_id)
    invite.revoked_at = invite.revoked_at or utcnow()
    db.session.commit()
    return _invite_json(invite)


def _admins_left(excluding: User) -> int:
    return db.session.scalar(
        select(func.count(User.id)).where(User.is_admin.is_(True), User.active.is_(True), User.id != excluding.id)
    ) or 0


@bp.patch("/admin/users/<int:user_id>")
@admin_required
def update_account(user_id: int):
    actor = me()
    user = db.get_or_404(User, user_id)
    patch = body(AdminUserPatchIn)
    demoting = patch.isAdmin is False and user.is_admin
    disabling = patch.active is False and user.active
    if (demoting or disabling) and user.id == actor.id:
        abort(422, description="You can't remove your own admin access or turn off your own account.")
    if (demoting or disabling) and user.is_admin and _admins_left(user) == 0:
        abort(422, description="The group needs at least one admin.")
    if patch.active is not None:
        user.active = patch.active
        if not patch.active:
            user.session_version += 1  # signs them out now
    if patch.isAdmin is not None:
        user.is_admin = patch.isAdmin
    if patch.displayName is not None:
        user.display_name = patch.displayName
    if patch.signOutEverywhere:
        user.session_version += 1
    db.session.commit()
    counts = dict(db.session.execute(select(Post.user_id, func.count(Post.id)).group_by(Post.user_id)).all())
    return _account_json(user, counts)


@bp.post("/admin/users/<int:user_id>/reset-password")
@admin_required
def reset_password(user_id: int):
    user = db.get_or_404(User, user_id)
    temp = temporary_password()
    user.password_hash = hash_password(temp)
    user.must_change_password = True
    user.session_version += 1
    db.session.commit()
    # Shown once to the admin, who passes it on in person; the member must change it at next sign-in.
    return {"temporaryPassword": temp}


# ---------- Default library ----------


@bp.post("/admin/exercises")
@admin_required
def admin_add_exercise():
    data = body(ExerciseIn)
    ex = Exercise(
        key=slug_key(data.name, Exercise),
        name=data.name,
        aliases=data.aliases,
        primary_muscles=list(data.primary),
        secondary_muscles=list(data.secondary),
        equipment=data.equipment,
        category=data.category,
        metric=data.metric,
        is_default=True,
        common=True,  # an admin adding it means the group uses it
        created_by_id=me().id,
    )
    db.session.add(ex)
    db.session.commit()
    push("library:update", {})
    return exercise_json(ex), 201


@bp.patch("/admin/exercises/<key>")
@admin_required
def admin_edit_exercise(key: str):
    ex = db.session.scalar(select(Exercise).where(Exercise.key == key))
    if ex is None:
        abort(404)
    patch = body(ExercisePatchIn)
    if patch.name is not None:
        ex.name = patch.name
    if patch.aliases is not None:
        ex.aliases = patch.aliases
    if patch.primary is not None:
        ex.primary_muscles = list(patch.primary)
    if patch.secondary is not None:
        ex.secondary_muscles = list(patch.secondary)
    for field in ("equipment", "category", "metric", "archived"):
        value = getattr(patch, field)
        if value is not None:
            setattr(ex, field, value)
    db.session.commit()
    push("library:update", {})
    return exercise_json(ex)


@bp.post("/admin/exercises/<key>/promote")
@admin_required
def promote_exercise(key: str):
    """Make a member's custom exercise part of the default library."""
    ex = db.session.scalar(select(Exercise).where(Exercise.key == key))
    if ex is None:
        abort(404)
    ex.is_default = True
    ex.common = True
    db.session.commit()
    push("library:update", {})
    return exercise_json(ex)


@bp.post("/admin/stretches")
@admin_required
def admin_add_stretch():
    data = body(StretchIn)
    st = Stretch(key=slug_key(data.name, Stretch), name=data.name, aliases=data.aliases, area=data.areas[0], areas=data.areas, hold_sec=data.holdSec, per_side=data.perSide, is_default=True, common=True, created_by_id=me().id)
    db.session.add(st)
    db.session.commit()
    push("library:update", {})
    return stretch_json(st), 201


@bp.patch("/admin/stretches/<key>")
@admin_required
def admin_edit_stretch(key: str):
    st = db.session.scalar(select(Stretch).where(Stretch.key == key))
    if st is None:
        abort(404)
    patch = body(StretchPatchIn)
    if patch.name is not None:
        st.name = patch.name
    if patch.aliases is not None:
        st.aliases = patch.aliases
    if patch.areas is not None:
        st.area, st.areas = patch.areas[0], patch.areas
    if patch.holdSec is not None:
        st.hold_sec = patch.holdSec
    if patch.perSide is not None:
        st.per_side = patch.perSide
    if patch.archived is not None:
        st.archived = patch.archived
    db.session.commit()
    push("library:update", {})
    return stretch_json(st)


@bp.post("/admin/foods")
@admin_required
def admin_add_food():
    data = body(FoodItemIn)
    food = FoodItem(**data.model_dump())
    db.session.add(food)
    db.session.commit()
    push("library:update", {})
    return food_json(food), 201


@bp.put("/admin/foods/<int:food_id>")
@admin_required
def admin_edit_food(food_id: int):
    food = db.get_or_404(FoodItem, food_id)
    data = body(FoodItemIn)
    for field, value in data.model_dump().items():
        setattr(food, field, value)
    db.session.commit()
    push("library:update", {})
    return food_json(food)


@bp.delete("/admin/foods/<int:food_id>")
@admin_required
def admin_delete_food(food_id: int):
    food = db.get_or_404(FoodItem, food_id)
    food.archived = True
    db.session.commit()
    push("library:update", {})
    return "", 204


# ---------- Backups ----------


@bp.post("/admin/backups")
@admin_required
def backup_now():
    return run_backup(), 201


@bp.post("/admin/announcements")
@admin_required
def post_announcement():
    """A pinned-style card in everyone's feed: a new challenge, a meetup, a rule change."""
    from ..models import Post, User
    from ..notify import notify
    from .posts import load_post, serialize

    admin = me()
    data = body(AnnouncementIn)
    post = Post(
        user_id=admin.id,
        kind="milestone",
        title=data.headline,
        data={"type": "milestone", "variant": "announcement", "headline": data.headline, "detail": data.detail},
        search_text=f"{data.headline} {data.detail}".lower(),
    )
    db.session.add(post)
    db.session.flush()
    if data.notify:
        for member in db.session.scalars(select(User).where(User.active.is_(True), User.id != admin.id)):
            notify(member, "announcement", actor=admin, post_id=post.id, text=f"posted: {data.headline}")
    db.session.commit()
    item = serialize([load_post(post.id)])[0]
    push("post:new", item)
    return {"post": item}, 201
