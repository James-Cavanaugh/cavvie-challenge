"""Feed, posts, reactions and comments."""

from __future__ import annotations

from datetime import datetime, timedelta

from flask import abort, request
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import selectinload

from ..extensions import db
from ..models import CalendarPlan, Comment, Exercise, Post, Reaction, Routine, Stretch, Upload, User, as_utc, utcnow
from ..notify import mentioned_users, notify, notify_mentions, push
from ..progress import evaluate, local_day, mark_done, tz_for
from ..schemas import CommentIn, FeedQuery, PostIn, PostPatchIn, ReactionIn
from ..serializers import comment_json, post_json
from ..storage import delete_upload
from . import body, bp, me, parse_id

MAX_BACKDATE = timedelta(days=366)


def users_map() -> dict[int, User]:
    return {u.id: u for u in db.session.scalars(select(User))}


def _with_relations(stmt):
    return stmt.options(selectinload(Post.reactions), selectinload(Post.comments))


def load_post(post_id: int) -> Post:
    post = db.session.scalar(_with_relations(select(Post).where(Post.id == post_id)))
    if post is None:
        abort(404, description="That post doesn't exist anymore.")
    return post


def serialize(posts: list[Post]) -> list[dict]:
    viewer = me()
    authors = users_map()
    keys = [p.photo_key for p in posts if p.photo_key]
    sizes = {key: [w, h] for key, w, h in db.session.execute(select(Upload.key, Upload.width, Upload.height).where(Upload.key.in_(keys)))} if keys else {}
    return [{**post_json(p, viewer, authors), "photoSize": sizes.get(p.photo_key)} for p in posts]


def _occurred(value: datetime | None) -> datetime:
    now = utcnow()
    if value is None:
        return now
    value = as_utc(value)  # naive input is read as UTC
    if value > now + timedelta(minutes=5):
        abort(422, description="That time is in the future.")
    if value < now - MAX_BACKDATE:
        abort(422, description="Posts can be backdated up to a year.")
    return value


def _check_refs(data: dict, user: User) -> tuple[list[str], list[str]]:
    """Every exercise/stretch the post names must exist. Returns their names for search."""
    names: list[str] = []
    foods: list[str] = []
    if data["type"] == "workout":
        keys = {e["exerciseId"] for e in data["exercises"]}
        found = {e.key: e.name for e in db.session.scalars(select(Exercise).where(Exercise.key.in_(keys)))}
        missing = keys - found.keys()
        if missing:
            abort(422, description="One of those exercises isn't in the library anymore.")
        names = list(found.values())
    elif data["type"] == "stretch":
        keys = {s["stretchId"] for s in data["stretches"]}
        found = {s.key: s.name for s in db.session.scalars(select(Stretch).where(Stretch.key.in_(keys)))}
        if keys - found.keys():
            abort(422, description="One of those stretches isn't in the library anymore.")
        names = list(found.values())
    elif data["type"] == "meal":
        foods = [item["name"] for item in data["items"]]
    return names, foods


def _check_photo(key: str | None, user: User) -> str | None:
    if not key:
        return None
    owned = db.session.scalar(select(Upload.id).where(Upload.key == key, Upload.user_id == user.id))
    if owned is None:
        abort(422, description="Upload the photo again.")
    return key


def _weight_change(user: User, value: float, occurred_at: datetime, exclude_id: int | None = None) -> float | None:
    stmt = (
        select(Post)
        .where(Post.user_id == user.id, Post.kind == "weight", Post.occurred_at < occurred_at)
        .order_by(Post.occurred_at.desc(), Post.id.desc())
        .limit(1)
    )
    if exclude_id is not None:
        stmt = stmt.where(Post.id != exclude_id)
    prev = db.session.scalar(stmt)
    # Next to a shared number, the change would give away a previous one that was logged as private.
    if prev is None or not (prev.data or {}).get("value") or not prev.data.get("shareNumber"):
        return None
    return round(value - float(prev.data["value"]), 1)


def _normalise_data(data: dict, user: User, occurred_at: datetime, exclude_id: int | None = None) -> dict:
    if data["type"] == "weight":
        data["change"] = _weight_change(user, data["value"], occurred_at, exclude_id)
    if data["type"] == "workout":
        for i, entry in enumerate(data["exercises"]):
            entry["id"] = entry.get("id") or f"e{i}"
            for j, st in enumerate(entry["sets"]):
                st["id"] = st.get("id") or f"s{i}-{j}"
    if data["type"] == "meal":
        for i, item in enumerate(data["items"]):
            item["id"] = item.get("id") or f"i{i}"
    return data


def _search_text(title: str, caption: str, names: list[str], foods: list[str]) -> str:
    return " ".join([title, caption, *names, *foods]).lower()[:4000]


@bp.get("/posts")
def list_posts():
    q = FeedQuery.model_validate(request.args.to_dict())
    stmt = select(Post)
    if q.type != "all":
        stmt = stmt.where(Post.kind == q.type)
    if q.who:
        who = me() if q.who == "me" else db.session.scalar(select(User).where(User.username == q.who.lower()))
        if who is None:
            return {"items": [], "nextCursor": None}
        stmt = stmt.where(Post.user_id == who.id)
    if q.before:
        try:
            raw_time, raw_id = q.before.rsplit("|", 1)
            cursor_time, cursor_id = datetime.fromisoformat(raw_time), int(raw_id)
        except ValueError:
            abort(400, description="Bad cursor.")
        stmt = stmt.where(
            or_(Post.occurred_at < cursor_time, and_(Post.occurred_at == cursor_time, Post.id < cursor_id))
        )
    posts = list(
        db.session.scalars(_with_relations(stmt.order_by(Post.occurred_at.desc(), Post.id.desc()).limit(q.limit + 1)))
    )
    next_cursor = None
    if len(posts) > q.limit:
        posts = posts[: q.limit]
        last = posts[-1]
        next_cursor = f"{as_utc(last.occurred_at).isoformat()}|{last.id}"
    return {"items": serialize(posts), "nextCursor": next_cursor}


@bp.get("/posts/<int:post_id>")
def get_post(post_id: int):
    return serialize([load_post(post_id)])[0]


@bp.post("/posts")
def create_post():
    user = me()
    data = body(PostIn)
    occurred_at = _occurred(data.occurredAt)
    payload = data.data.model_dump()
    if payload["type"] == "weight" and not payload["shareNumber"]:
        # Only a page from before weigh-ins were always shared sends this. Don't publish what it calls private.
        abort(422, description="Weigh-ins are shared with the group now. Reload the page, then log it again.")
    names, foods = _check_refs(payload, user)
    routine_id = parse_id(data.routineId)
    routine_name = ""
    if routine_id is not None:
        routine = db.session.get(Routine, routine_id)
        if routine is None or (routine.user_id != user.id and not routine.shared):
            routine_id = None
        else:
            routine_name = routine.name
    normalised = _normalise_data(payload, user, occurred_at)
    if routine_name and normalised.get("type") == "workout":
        # A snapshot, so the card still reads right after the routine is renamed or deleted.
        normalised["routineName"] = routine_name
    post = Post(
        user_id=user.id,
        kind=payload["type"],
        title=data.title,
        caption=data.caption,
        data=normalised,
        photo_key=_check_photo(data.photoKey, user),
        routine_id=routine_id,
        occurred_at=occurred_at,
        search_text=_search_text(data.title, data.caption, names, foods),
    )
    db.session.add(post)
    plan = db.session.get(CalendarPlan, data.planId) if data.planId is not None else None
    if plan is not None and plan.user_id == user.id:
        mark_done(plan, local_day(occurred_at, tz_for(user)))
    db.session.flush()
    notify_mentions(data.caption, user, post_id=post.id, where=f"mentioned you in “{data.title}”")
    celebrations = evaluate(user, new_post=post)
    db.session.commit()
    created = serialize([load_post(post.id), *[load_post(c.id) for c in celebrations]])
    for item in created:
        push("post:new", item)
    return {"post": created[0], "celebrations": created[1:]}, 201


def _own_post(post_id: int) -> Post:
    post = load_post(post_id)
    if post.user_id != me().id:
        abort(404, description="That post doesn't exist anymore.")
    return post


@bp.patch("/posts/<int:post_id>")
def edit_post(post_id: int):
    user = me()
    post = _own_post(post_id)
    if post.kind == "milestone":
        abort(422, description="Celebration posts can't be edited.")
    patch = body(PostPatchIn)
    old_photo = post.photo_key
    old_caption = post.caption or ""
    if patch.title is not None:
        post.title = patch.title
    if patch.caption is not None:
        post.caption = patch.caption
    if patch.occurredAt is not None:
        post.occurred_at = _occurred(patch.occurredAt)
    if patch.clearPhoto:
        post.photo_key = None
    elif patch.photoKey is not None:
        post.photo_key = _check_photo(patch.photoKey, user)
    payload = dict(post.data)
    if patch.data is not None:
        payload = patch.data.model_dump()
        if payload["type"] != post.kind:
            abort(422, description="A post can't change type. Delete it and post again.")
        if payload["type"] == "weight":
            payload["shareNumber"] = bool(post.data.get("shareNumber"))  # an old private weigh-in stays private
    names, foods = _check_refs(payload, user) if payload.get("type") != "milestone" else ([], [])
    routine_name = (post.data or {}).get("routineName")
    post.data = _normalise_data(payload, user, as_utc(post.occurred_at), exclude_id=post.id)
    if routine_name and post.data.get("type") == "workout":
        post.data = {**post.data, "routineName": routine_name}
    post.search_text = _search_text(post.title, post.caption, names, foods)
    post.edited_at = utcnow()
    if patch.caption is not None:
        # Only people newly mentioned by this edit hear about it.
        already = {u.id for u in mentioned_users(old_caption)}
        for person in mentioned_users(patch.caption, exclude_id=user.id):
            if person.id not in already:
                notify(person, "mention", actor=user, post_id=post.id, text=f"mentioned you in “{post.title}”")
    celebrations = evaluate(user)
    db.session.commit()
    if old_photo and old_photo != post.photo_key:
        _drop_upload_if_unused(old_photo)
    item = serialize([load_post(post.id)])[0]
    push("post:update", item)
    for c in celebrations:
        push("post:new", serialize([load_post(c.id)])[0])
    return {"post": item}


def _drop_upload_if_unused(key: str) -> None:
    in_use = db.session.scalar(select(Post.id).where(Post.photo_key == key).limit(1)) or db.session.scalar(
        select(User.id).where(User.avatar_key == key).limit(1)
    )
    if in_use:
        return
    upload = db.session.scalar(select(Upload).where(Upload.key == key))
    if upload is not None:
        db.session.delete(upload)
        db.session.commit()
    delete_upload(key)


@bp.delete("/posts/<int:post_id>")
def delete_post(post_id: int):
    user = me()
    post = load_post(post_id)
    if post.user_id != user.id and not user.is_admin:
        abort(404, description="That post doesn't exist anymore.")
    photo = post.photo_key
    db.session.delete(post)
    db.session.commit()
    if photo:
        _drop_upload_if_unused(photo)
    push("post:delete", {"id": str(post_id)})
    return "", 204


@bp.put("/posts/<int:post_id>/reaction")
def react(post_id: int):
    user = me()
    emoji = body(ReactionIn).emoji
    post = load_post(post_id)
    existing = next((r for r in post.reactions if r.user_id == user.id and r.emoji == emoji), None)
    if existing is not None:
        post.reactions.remove(existing)  # same emoji again: take it back
    else:
        post.reactions.append(Reaction(user_id=user.id, emoji=emoji))
        author = db.session.get(User, post.user_id)
        if author is not None:
            notify(author, "reaction", actor=user, post_id=post.id, text=f"reacted {emoji} to “{post.title}”", dedupe_key=f"reaction:{post.id}:{user.id}")
        evaluate(user)  # the cheerleader badge counts posts cheered
    db.session.commit()
    item = serialize([load_post(post.id)])[0]
    push("post:update", item)
    return item


@bp.post("/posts/<int:post_id>/comments")
def add_comment(post_id: int):
    user = me()
    text = body(CommentIn).text
    post = load_post(post_id)
    comment = Comment(post_id=post.id, user_id=user.id, body=text)
    db.session.add(comment)
    db.session.flush()
    author = db.session.get(User, post.user_id)
    mentioned = {u.id for u in notify_mentions(text, user, post_id=post.id, where=f"mentioned you on “{post.title}”")}
    if author is not None and author.id not in mentioned:
        notify(author, "comment", actor=user, post_id=post.id, text=f"commented on “{post.title}”")
    db.session.commit()
    item = serialize([load_post(post.id)])[0]
    push("post:update", item)
    return {"comment": comment_json(comment), "post": item}, 201


@bp.delete("/comments/<int:comment_id>")
def delete_comment(comment_id: int):
    user = me()
    comment = db.session.get(Comment, comment_id)
    if comment is None or (comment.user_id != user.id and not user.is_admin):
        abort(404, description="That comment doesn't exist anymore.")
    post_id = comment.post_id
    db.session.delete(comment)
    db.session.commit()
    item = serialize([load_post(post_id)])[0]
    push("post:update", item)
    return "", 204
