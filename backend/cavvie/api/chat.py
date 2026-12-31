"""The group chat. Writes go through here; Socket.IO only broadcasts."""

from __future__ import annotations

from datetime import datetime

from flask import abort, request
from sqlalchemy import select

from ..extensions import db
from ..models import Message, MessageReaction, Post, Routine, User, as_utc
from ..notify import notify, notify_mentions, push
from ..schemas import MessageIn, ReactionIn
from ..serializers import message_json, messages_json
from . import body, bp, me, parse_id


@bp.get("/messages")
def list_messages():
    stmt = select(Message).order_by(Message.created_at.desc(), Message.id.desc())
    before = request.args.get("before")
    if before:
        try:
            raw_time, raw_id = before.rsplit("|", 1)
            cursor_time, cursor_id = datetime.fromisoformat(raw_time), int(raw_id)
        except ValueError:
            abort(400, description="Bad cursor.")
        stmt = stmt.where((Message.created_at < cursor_time) | ((Message.created_at == cursor_time) & (Message.id < cursor_id)))
    rows = list(db.session.scalars(stmt.limit(61)))
    next_cursor = None
    if len(rows) > 60:
        rows = rows[:60]
        next_cursor = f"{as_utc(rows[-1].created_at).isoformat()}|{rows[-1].id}"
    rows.reverse()  # oldest first, as the chat renders
    return {"items": messages_json(rows), "nextCursor": next_cursor}


@bp.post("/messages")
def send_message():
    user = me()
    data = body(MessageIn)
    post_id = parse_id(data.postId)
    routine_id = parse_id(data.routineId)
    if post_id is not None and db.session.get(Post, post_id) is None:
        abort(422, description="That post doesn't exist anymore.")
    if routine_id is not None:
        routine = db.session.get(Routine, routine_id)
        if routine is None or (routine.user_id != user.id and not routine.shared):
            abort(422, description="That routine isn't shared.")
    original = db.session.get(Message, data.replyTo) if data.replyTo is not None else None
    if data.replyTo is not None and original is None:
        abort(422, description="The message you're replying to was deleted.")
    message = Message(user_id=user.id, body=data.text, post_id=post_id, routine_id=routine_id, reply_to_id=data.replyTo)
    db.session.add(message)
    db.session.flush()
    mentioned = notify_mentions(data.text, user, message_id=message.id, where="mentioned you in the group chat")
    if original is not None and original.user_id not in {u.id for u in mentioned}:
        author = db.session.get(User, original.user_id)
        if author is not None and author.active:
            notify(author, "comment", actor=user, message_id=message.id, text="replied to you in the group chat")
    db.session.commit()
    item = message_json(message)
    push("message:new", item)
    return item, 201


@bp.put("/messages/<int:message_id>/reaction")
def react_to_message(message_id: int):
    user = me()
    emoji = body(ReactionIn).emoji
    message = db.session.get(Message, message_id)
    if message is None:
        abort(404, description="That message doesn't exist anymore.")
    existing = db.session.scalar(select(MessageReaction).where(MessageReaction.message_id == message_id, MessageReaction.user_id == user.id))
    if existing is not None and existing.emoji == emoji:
        db.session.delete(existing)  # same emoji again: take it back
    elif existing is not None:
        existing.emoji = emoji
    else:
        db.session.add(MessageReaction(message_id=message_id, user_id=user.id, emoji=emoji))
        author = db.session.get(User, message.user_id)
        if author is not None and author.active:
            notify(author, "reaction", actor=user, message_id=message_id, text=f"reacted {emoji} to your message", dedupe_key=f"message-reaction:{message_id}:{user.id}")
    db.session.commit()
    item = message_json(message)
    push("message:update", item)
    return item


@bp.post("/typing")
def typing():
    """Someone is writing a message. Passed straight on to the group, never stored."""
    push("typing", {"userId": str(me().id)})
    return "", 204


@bp.delete("/messages/<int:message_id>")
def delete_message(message_id: int):
    user = me()
    message = db.session.get(Message, message_id)
    if message is None or (message.user_id != user.id and not user.is_admin):
        abort(404, description="That message doesn't exist anymore.")
    db.session.delete(message)
    db.session.commit()
    push("message:delete", {"id": str(message_id)})
    return "", 204
