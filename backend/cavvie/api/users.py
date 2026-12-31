"""Members, profiles, settings, dashboard stats, daily metrics and notifications."""

from __future__ import annotations

from datetime import date, timedelta

from flask import abort, current_app, request
from sqlalchemy import delete, func, select, update

from ..extensions import db
from ..models import DailyMetric, Goal, Notification, PushSubscription, Routine, SavedMeal, Upload, User, utcnow
from ..progress import (
    ACHIEVEMENTS,
    daily_reminders,
    food_days,
    dashboard,
    earned_for,
    member_summary,
    evaluate,
    goal_progress,
    group_progress,
    today_for,
    user_posts,
    valid_timezone,
    wave_at,
)
from ..notify import push
from ..schemas import MetricIn, ProfileIn, PushSubscriptionIn, PushUnsubscribeIn, ReadIn
from ..serializers import goal_json, meal_json, metric_json, notification_json, routine_json, user_me, user_public
from . import body, bp, me
from .library import library_payload


def user_by_handle(handle: str) -> User:
    user = db.session.scalar(select(User).where(func.lower(User.username) == handle.lower()))
    if user is None:
        abort(404, description="No one here goes by that name.")
    return user


def visible_goals(owner: User, viewer: User) -> list[dict]:
    stmt = select(Goal).where(Goal.user_id == owner.id, Goal.archived.is_(False)).order_by(Goal.id)
    if owner.id != viewer.id:
        stmt = stmt.where(Goal.is_public.is_(True))
    goals = db.session.scalars(stmt).all()
    posts = user_posts(owner.id)
    return [goal_json(g, goal_progress(g, owner, posts), viewer, owner) for g in goals]


@bp.get("/bootstrap")
def bootstrap():
    """Everything the app shell needs on launch, in one round trip."""
    user = me()
    users = db.session.scalars(select(User).order_by(User.id)).all()
    goals: list[dict] = []
    for member in users:
        goals.extend(visible_goals(member, user))
    earned = []
    for member in users:
        earned.extend(earned_for(member.id))
    routines = db.session.scalars(
        select(Routine).where((Routine.user_id == user.id) | Routine.shared.is_(True)).order_by(Routine.updated_at.desc())
    ).all()
    meals = db.session.scalars(
        select(SavedMeal).where((SavedMeal.user_id == user.id) | SavedMeal.shared.is_(True)).order_by(SavedMeal.use_count.desc(), SavedMeal.id.desc())
    ).all()
    daily_reminders(user)
    db.session.commit()
    unread = db.session.scalar(
        select(func.count(Notification.id)).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    )
    return {
        "me": user_me(user),
        "users": [user_public(u, user) for u in users],
        "goals": goals,
        "earned": earned,
        "achievements": ACHIEVEMENTS,
        "routines": [routine_json(r) for r in routines],
        "savedMeals": [meal_json(m) for m in meals],
        "library": library_payload(),
        "unreadNotifications": unread or 0,
        "members": {str(u.id): member_summary(u) for u in users},
        "today": today_for(user).isoformat(),
        "group": group_progress(),
    }


@bp.get("/group")
def group():
    """What the group has done together."""
    return group_progress()


@bp.get("/me")
def get_me():
    return user_me(me())


@bp.patch("/me")
def update_me():
    user = me()
    patch = body(ProfileIn)
    if patch.displayName is not None:
        user.display_name = patch.displayName
    for field, attr in (("bio", "bio"), ("relation", "relation"), ("focus", "focus"), ("hue", "hue"), ("phone", "phone"), ("calorieTarget", "calorie_target")):
        value = getattr(patch, field)
        if value is not None:
            setattr(user, attr, value)
    if patch.clearHeight:
        user.height_in = None
    elif patch.heightIn is not None:
        user.height_in = patch.heightIn
    if patch.timezone is not None:
        if not valid_timezone(patch.timezone):
            abort(422, description="That time zone isn't recognised.")
        user.timezone = patch.timezone
    if patch.clearAvatar:
        user.avatar_key = None
    elif patch.avatarKey is not None:
        owned = db.session.scalar(select(Upload.id).where(Upload.key == patch.avatarKey, Upload.user_id == user.id))
        if owned is None:
            abort(422, description="Upload the photo again.")
        user.avatar_key = patch.avatarKey
    if patch.privacy is not None:
        merged = dict(user.privacy or {})
        merged.update({k: v for k, v in patch.privacy.model_dump(by_alias=False).items() if v is not None})
        user.privacy = merged
    if patch.notify is not None:
        merged = dict(user.notify or {})
        values = patch.notify.model_dump()
        hour = values.pop("reminderHour")
        merged.update({k: v for k, v in values.items() if v is not None})
        if hour is not None:
            merged["reminder_hour"] = hour
        user.notify = merged
    if patch.nutrition is not None:
        user.nutrition = {**(user.nutrition or {}), **patch.nutrition.model_dump(include=patch.nutrition.model_fields_set)}
    if patch.training is not None:
        user.training = {**(user.training or {}), **patch.training.model_dump(exclude_none=True)}
    if patch.setupDone is not None:
        user.setup_done = patch.setupDone
    if patch.appearance is not None:
        user.appearance = patch.appearance.model_dump()
    db.session.commit()
    return user_me(user)


@bp.get("/me/food")
def my_food():
    """Calories and macros of the last week, from logged meals."""
    return {"days": food_days(me())}


@bp.get("/users")
def list_users():
    viewer = me()
    return {"items": [user_public(u, viewer) for u in db.session.scalars(select(User).order_by(User.id))]}


@bp.post("/users/<handle>/wave")
def wave(handle: str):
    sender = me()
    receiver = user_by_handle(handle)
    if receiver.id == sender.id or not receiver.active:
        abort(422, description="You can wave at anyone else in the group.")
    if not wave_at(receiver, sender):
        abort(409, description=f"{receiver.display_name.split()[0]} is back already.")
    db.session.commit()
    member = member_summary(receiver)
    push("member:update", {"id": str(receiver.id), "member": member})
    return member


@bp.get("/users/<handle>")
def profile(handle: str):
    viewer = me()
    user = user_by_handle(handle)
    is_self = viewer.id == user.id
    routines = db.session.scalars(
        select(Routine).where(Routine.user_id == user.id, *(() if is_self else (Routine.shared.is_(True),))).order_by(Routine.updated_at.desc())
    ).all()
    meals = db.session.scalars(
        select(SavedMeal).where(SavedMeal.user_id == user.id, *(() if is_self else (SavedMeal.shared.is_(True),)))
    ).all()
    since = today_for(user) - timedelta(days=29)
    metrics = db.session.scalars(
        select(DailyMetric).where(DailyMetric.user_id == user.id, DailyMetric.day >= since).order_by(DailyMetric.day)
    ).all()
    shown = [metric_json(m, viewer, user) for m in metrics]

    def avg(key: str) -> float | None:
        values = [m[key] for m in shown if m[key] is not None]
        return round(sum(values) / len(values), 1) if values else None

    rest_count = sum(1 for m in shown if m["restDay"])
    return {
        "user": user_public(user, viewer),
        "goals": visible_goals(user, viewer),
        "earned": earned_for(user.id),
        "routines": [routine_json(r) for r in routines],
        "savedMeals": [meal_json(m) for m in meals],
        "metrics": {
            "stepsAvg": avg("steps"),
            "sleepAvgHr": avg("sleepHours"),
            "restDaysWk": round(rest_count / 30 * 7, 1) if (is_self or user.privacy_value("rest_days")) and shown else None,
        },
    }


@bp.get("/users/<handle>/dashboard")
def user_dashboard(handle: str):
    return dashboard(user_by_handle(handle), me())


@bp.get("/users/<handle>/metrics")
def user_metrics(handle: str):
    viewer = me()
    user = user_by_handle(handle)
    try:
        start = date.fromisoformat(request.args.get("from", "")) if request.args.get("from") else today_for(user) - timedelta(days=29)
        end = date.fromisoformat(request.args.get("to", "")) if request.args.get("to") else today_for(user)
    except ValueError:
        abort(400, description="Dates look like 2026-01-31.")
    if (end - start).days > 400:
        abort(400, description="Ask for at most about a year at a time.")
    rows = db.session.scalars(
        select(DailyMetric).where(DailyMetric.user_id == user.id, DailyMetric.day.between(start, end)).order_by(DailyMetric.day)
    ).all()
    return {"items": [metric_json(m, viewer, user) for m in rows]}


@bp.put("/metrics")
def put_metric():
    user = me()
    data = body(MetricIn)
    if data.day > today_for(user) + timedelta(days=1):
        abort(422, description="That day hasn't happened yet.")
    row = db.session.scalar(select(DailyMetric).where(DailyMetric.user_id == user.id, DailyMetric.day == data.day))
    if row is None:
        row = DailyMetric(user_id=user.id, day=data.day)
        db.session.add(row)
    for field, attr in (("steps", "steps"), ("sleepHours", "sleep_hours"), ("waterGlasses", "water_glasses")):
        if field in data.model_fields_set:
            setattr(row, attr, getattr(data, field))
    if data.restDay is not None:
        row.rest_day = data.restDay
    db.session.flush()
    evaluate(user)
    db.session.commit()
    return metric_json(row, user, user)


@bp.get("/notifications")
def list_notifications():
    user = me()
    daily_reminders(user)
    db.session.commit()
    rows = db.session.scalars(
        select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc(), Notification.id.desc()).limit(80)
    ).all()
    unread = sum(1 for n in rows if n.read_at is None)
    return {"items": [notification_json(n) for n in rows], "unread": unread}


@bp.post("/notifications/read")
def mark_read():
    user = me()
    ids = body(ReadIn).ids
    stmt = update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    if ids is not None:
        stmt = stmt.where(Notification.id.in_(ids))
    db.session.execute(stmt.values(read_at=utcnow()))
    db.session.commit()
    return "", 204


# ---------- Web Push devices ----------


@bp.get("/push")
def push_status():
    from .. import webpush

    user = me()
    devices = db.session.scalar(select(func.count(PushSubscription.id)).where(PushSubscription.user_id == user.id)) or 0
    return {"enabled": webpush.enabled(), "publicKey": current_app.config.get("VAPID_PUBLIC_KEY") if webpush.enabled() else None, "devices": devices}


@bp.post("/push/subscriptions")
def push_subscribe():
    from .. import webpush

    if not webpush.enabled():
        abort(409, description="Phone notifications aren't set up on this server yet.")
    user = me()
    data = body(PushSubscriptionIn)
    row = db.session.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if row is None:
        row = PushSubscription(endpoint=data.endpoint, user_id=user.id, p256dh=data.keys.p256dh, auth=data.keys.auth)
        db.session.add(row)
    else:  # the same browser, maybe signed in as someone else now
        row.user_id, row.p256dh, row.auth = user.id, data.keys.p256dh, data.keys.auth
    db.session.commit()
    return {"ok": True}, 201


@bp.delete("/push/subscriptions")
def push_unsubscribe():
    user = me()
    data = body(PushUnsubscribeIn)
    db.session.execute(delete(PushSubscription).where(PushSubscription.user_id == user.id, PushSubscription.endpoint == data.endpoint))
    db.session.commit()
    return {"ok": True}
