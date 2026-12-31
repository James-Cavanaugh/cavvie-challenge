"""Notifications and real-time pushes."""

from __future__ import annotations

import re
from typing import Iterable

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .extensions import db, socketio
from .models import Notification, User
from .serializers import notification_json

MENTION_RE = re.compile(r"(?<![\w@])@([a-z0-9_]{3,24})\b", re.IGNORECASE)

PREF_FOR_KIND = {"mention": "mentions", "comment": "comments", "reaction": "reactions", "wave": "reactions", "join": "reactions", "reminder": "reminders", "plan": "reminders"}


def mentioned_users(text: str, exclude_id: int | None = None) -> list[User]:
    names = {m.lower() for m in MENTION_RE.findall(text or "")}
    if not names:
        return []
    users = db.session.scalars(select(User).where(func.lower(User.username).in_(names), User.active.is_(True))).all()
    return [u for u in users if u.id != exclude_id]


def push(event: str, payload: dict, room: str = "group") -> None:
    """Fire-and-forget Socket.IO broadcast. Never breaks the request on failure."""
    try:
        socketio.emit(event, payload, to=room)
    except Exception:  # pragma: no cover - a dead socket must not fail the write
        pass


def notify(
    user: User,
    kind: str,
    *,
    actor: User | None = None,
    post_id: int | None = None,
    message_id: int | None = None,
    text: str = "",
    dedupe_key: str | None = None,
    commit: bool = False,
) -> Notification | None:
    if actor is not None and actor.id == user.id:
        return None
    pref = PREF_FOR_KIND.get(kind)
    if pref and not user.notify_value(pref):
        return None
    if dedupe_key:
        exists = db.session.scalar(
            select(Notification.id).where(Notification.user_id == user.id, Notification.dedupe_key == dedupe_key)
        )
        if exists:
            return None
    note = Notification(
        user_id=user.id,
        kind=kind,
        actor_id=actor.id if actor else None,
        post_id=post_id,
        message_id=message_id,
        text=text[:200],
        dedupe_key=dedupe_key,
    )
    db.session.add(note)
    if commit:
        try:
            db.session.commit()
        except IntegrityError:  # a concurrent request created the same deduped row
            db.session.rollback()
            return None
    else:
        db.session.flush()
    push("notification", notification_json(note), room=f"user:{user.id}")
    from . import webpush

    webpush.queue(note, actor)
    return note


def notify_mentions(text: str, actor: User, *, post_id: int | None = None, message_id: int | None = None, where: str = "") -> Iterable[User]:
    users = mentioned_users(text, exclude_id=actor.id)
    for user in users:
        notify(user, "mention", actor=actor, post_id=post_id, message_id=message_id, text=where)
    return users
