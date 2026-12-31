"""Model -> JSON. Privacy is enforced here: hidden numbers never leave the server.

Ids are sent as strings to match the frontend's types; request bodies accept either.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any

from sqlalchemy import select

from .extensions import db
from .models import (
    GOAL_PRIVACY,
    CalendarPlan,
    Comment,
    DailyMetric,
    Exercise,
    FoodItem,
    Goal,
    Message,
    MessageReaction,
    Notification,
    Post,
    Routine,
    SavedMeal,
    Stretch,
    User,
    as_utc,
    utcnow,
)
from .nutrition import fuel, nutrition_of, training_of


def iso(value: datetime | None) -> str | None:
    value = as_utc(value)
    return value.isoformat().replace("+00:00", "Z") if value else None


def ms(value: datetime | None) -> int | None:
    value = as_utc(value)
    return int(value.timestamp() * 1000) if value else None


def sid(value: int | None) -> str | None:
    return None if value is None else str(value)


def media_url(key: str | None) -> str | None:
    if not key:
        return None
    if key.startswith("art:"):  # bundled demo illustrations, drawn by the frontend
        return key
    return f"/api/media/{key}"


def user_public(user: User, viewer: User) -> dict[str, Any]:
    is_self = viewer.id == user.id
    out: dict[str, Any] = {
        "id": str(user.id),
        "handle": user.username,
        "name": user.display_name,
        "relation": user.relation,
        "bio": user.bio,
        "focus": user.focus,
        "hue": user.hue,
        "avatar": media_url(user.avatar_key),
        "joined": as_utc(user.created_at).date().isoformat(),
        # Which numbers this member shares. Flags only: hidden values are never sent.
        "privacy": {
            "calories": user.privacy_value("calories"),
            "height": user.privacy_value("height"),
        },
        "isAdmin": user.is_admin,
        "active": user.active,
    }
    if is_self or user.privacy_value("height"):
        out["heightIn"] = user.height_in
    # For texting each other. Someone who left the group isn't reachable through it any more.
    if is_self or user.active:
        out["phone"] = user.phone
    return out


def user_me(user: User) -> dict[str, Any]:
    from .progress import tz_for  # progress imports the models this module serialises

    out = user_public(user, user)
    calories = fuel(user, utcnow().astimezone(tz_for(user)).date())
    out.update(
        {
            "privacy": {
                "calories": user.privacy_value("calories"),
                "height": user.privacy_value("height"),
                "steps": user.privacy_value("steps"),
                "sleep": user.privacy_value("sleep"),
                "restDays": user.privacy_value("rest_days"),
                "water": user.privacy_value("water"),
                "energy": user.privacy_value("energy"),
            },
            "notify": {
                "mentions": bool(user.notify_value("mentions")),
                "comments": bool(user.notify_value("comments")),
                "reactions": bool(user.notify_value("reactions")),
                "reminders": bool(user.notify_value("reminders")),
                "reminderHour": int(user.notify_value("reminder_hour") or 19),
            },
            "calorieTarget": calories["target"],
            "fuel": calories,
            "nutrition": nutrition_of(user),
            "training": training_of(user),
            "timezone": user.timezone,
            "appearance": user.appearance,
            "mustChangePassword": user.must_change_password,
        }
    )
    return out


def _post_data_for(post: Post, viewer: User, author: User) -> dict[str, Any]:
    data = dict(post.data or {})
    if viewer.id == author.id:
        return data
    kind = data.get("type")
    if kind == "weight":
        if not data.get("shareNumber"):
            data.update(value=None, change=None, shareNumber=False)
    elif kind == "calories":
        if not (data.get("shareNumber") and author.privacy_value("calories")):
            data.update(consumed=None, target=None, burned=None, shareNumber=False)
    elif kind == "meal":
        # What someone ate is public; how many calories it was follows their setting.
        if not author.privacy_value("calories"):
            data["items"] = [{**item, "calories": None, "protein": None, "carbs": None, "fat": None} for item in data.get("items", [])]
            data["caloriesHidden"] = True
    elif kind == "milestone":
        key = GOAL_PRIVACY.get(data.get("metric") or "")
        # `private`: reached while its owner still kept weight private.
        if data.pop("private", False) or (key and not author.privacy_value(key)):
            data["detail"] = "Target reached"
    return data


def post_json(post: Post, viewer: User, authors: dict[int, User]) -> dict[str, Any]:
    author = authors[post.user_id]
    reactions: dict[str, list[str]] = defaultdict(list)
    for reaction in sorted(post.reactions, key=lambda r: r.id):
        reactions[reaction.emoji].append(str(reaction.user_id))
    return {
        "id": str(post.id),
        "userId": str(post.user_id),
        "kind": post.kind,
        "createdAt": ms(post.occurred_at),
        "postedAt": ms(post.created_at),
        "editedAt": ms(post.edited_at),
        "title": post.title,
        "caption": post.caption or None,
        "photo": media_url(post.photo_key),
        "photoKey": post.photo_key if viewer.id == post.user_id else None,
        "routineId": sid(post.routine_id),
        "data": _post_data_for(post, viewer, author),
        "reactions": dict(reactions),
        "comments": [comment_json(c) for c in post.comments],
    }


def comment_json(comment: Comment) -> dict[str, Any]:
    return {
        "id": str(comment.id),
        "userId": str(comment.user_id),
        "text": comment.body,
        "createdAt": ms(comment.created_at),
    }


QUOTE_LENGTH = 160


def messages_json(messages: list[Message]) -> list[dict[str, Any]]:
    """Chat messages with their reactions and, for replies, a short quote of the original."""
    reactions: dict[int, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for r in db.session.scalars(
        select(MessageReaction).where(MessageReaction.message_id.in_([m.id for m in messages])).order_by(MessageReaction.id)
    ):
        reactions[r.message_id][r.emoji].append(str(r.user_id))
    known = {m.id: m for m in messages}
    wanted = {m.reply_to_id for m in messages if m.reply_to_id is not None and m.reply_to_id not in known}
    if wanted:
        known.update({m.id: m for m in db.session.scalars(select(Message).where(Message.id.in_(wanted)))})

    def quote(message: Message) -> dict[str, Any] | None:
        if message.reply_to_id is None:
            return None
        original = known.get(message.reply_to_id)
        return {
            "id": str(message.reply_to_id),
            "userId": str(original.user_id) if original else None,  # None: it was deleted
            "text": original.body[:QUOTE_LENGTH] if original else "",
        }

    return [
        {
            "id": str(m.id),
            "userId": str(m.user_id),
            "text": m.body,
            "createdAt": ms(m.created_at),
            "postRef": sid(m.post_id),
            "routineRef": sid(m.routine_id),
            "replyTo": quote(m),
            "reactions": {emoji: ids for emoji, ids in reactions[m.id].items()},
        }
        for m in messages
    ]


def message_json(message: Message) -> dict[str, Any]:
    return messages_json([message])[0]


def exercise_json(ex: Exercise) -> dict[str, Any]:
    return {
        "id": ex.key,
        "name": ex.name,
        "aliases": list(ex.aliases or []),
        "primary": list(ex.primary_muscles or []),
        "secondary": list(ex.secondary_muscles or []),
        "equipment": ex.equipment,
        "category": ex.category,
        "metric": ex.metric,
        "level": ex.level,
        "mechanic": ex.mechanic,
        "common": ex.common,
        "custom": not ex.is_default,
        "createdBy": sid(ex.created_by_id),
        "archived": ex.archived,
    }


def stretch_json(st: Stretch) -> dict[str, Any]:
    return {
        "id": st.key,
        "name": st.name,
        "aliases": list(st.aliases or []),
        "areas": list(st.areas or [st.area]),
        "holdSec": st.hold_sec,
        "perSide": st.per_side,
        "common": st.common,
        "custom": not st.is_default,
        "createdBy": sid(st.created_by_id),
        "archived": st.archived,
    }


def food_json(food: FoodItem) -> dict[str, Any]:
    return {"id": f"f-{food.id}", "dbId": str(food.id), "name": food.name, "calories": food.calories, "protein": food.protein, "carbs": food.carbs, "fat": food.fat, "amount": food.amount, "category": food.category, "archived": food.archived}


def meal_json(meal: SavedMeal) -> dict[str, Any]:
    return {
        "id": str(meal.id),
        "userId": str(meal.user_id),
        "name": meal.name,
        "items": list(meal.items or []),
        "shared": meal.shared,
        "uses": meal.use_count,
    }


def routine_json(routine: Routine) -> dict[str, Any]:
    items = list(routine.items or [])
    return {
        "id": str(routine.id),
        "ownerId": str(routine.user_id),
        "name": routine.name,
        "notes": routine.notes,
        "items": items,
        "exerciseIds": [item.get("exerciseId") for item in items],
        "shared": routine.shared,
        "updatedAt": ms(routine.updated_at),
    }


def goal_json(goal: Goal, progress: dict[str, Any], viewer: User | None = None, owner: User | None = None) -> dict[str, Any]:
    """A goal with its progress. For other members, the numbers of a weight, steps
    or sleep goal are left out when the owner keeps that number private; the
    progress bar (a percentage) still shows."""
    out = {
        "id": str(goal.id),
        "userId": str(goal.user_id),
        "title": goal.title,
        "kind": goal.kind,
        "metric": goal.metric,
        "exerciseId": goal.exercise_key,
        "unit": goal.unit,
        "startValue": goal.start_value,
        "target": goal.target_value,
        "threshold": goal.threshold,
        "period": goal.period,
        "due": goal.due_date.isoformat() if goal.due_date else None,
        "isPublic": goal.is_public,
        "completedAt": ms(goal.completed_at),
        "archived": goal.archived,
        **progress,
    }
    key = GOAL_PRIVACY.get(goal.metric)
    unseen = out.pop("unseen", False)  # rests on a weigh-in that was logged as private
    if viewer is not None and owner is not None and viewer.id != owner.id and (unseen or (key and not owner.privacy_value(key))):
        out.update(startValue=None, target=None, current=None, hidden=True)
    return out


def metric_json(metric: DailyMetric, viewer: User, owner: User) -> dict[str, Any]:
    is_self = viewer.id == owner.id

    def show(key: str, value: Any) -> Any:
        return value if is_self or owner.privacy_value(key) else None

    return {
        "day": metric.day.isoformat(),
        "steps": show("steps", metric.steps),
        "sleepHours": show("sleep", metric.sleep_hours),
        "waterGlasses": show("water", metric.water_glasses),
        "energy": show("energy", metric.energy),
        "restDay": bool(show("rest_days", metric.rest_day)),
    }


def plan_json(plan: CalendarPlan, viewer: User) -> dict[str, Any]:
    out = {
        "id": str(plan.id),
        "userId": str(plan.user_id),
        "title": plan.title,
        "kind": plan.kind,
        "startDay": plan.start_day.isoformat(),
        "repeat": plan.repeat,
        "weekdays": list(plan.weekdays or []),
        "untilDay": plan.until_day.isoformat() if plan.until_day else None,
        "routineId": sid(plan.routine_id),
        "startTime": plan.start_time,
        "doneDays": list(plan.done_days or []),
        "skipDays": list(plan.skip_days or []),
        "joined": plan.host_plan_id is not None,
        "notes": plan.notes,
    }
    if viewer.id == plan.user_id:  # planned weights are nobody else's business
        out["items"] = list(plan.items) if plan.items else None
    return out


def notification_json(n: Notification) -> dict[str, Any]:
    return {
        "id": str(n.id),
        "kind": n.kind,
        "actorId": sid(n.actor_id),
        "postId": sid(n.post_id),
        "messageId": sid(n.message_id),
        "text": n.text,
        "createdAt": ms(n.created_at),
        "read": n.read_at is not None,
    }
