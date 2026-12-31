"""Calendar: logged days, planned workouts (one-off or weekly), rest days."""

from __future__ import annotations

import secrets
from datetime import date, timedelta
from typing import Any

from flask import abort, request, url_for
from sqlalchemy import select

from ..extensions import db
from ..models import CalendarPlan, Routine, User
from ..planning import bring_guests, calendar_days, copy_of, guests_of, join, release, skip, split_from, split_off
from ..progress import plan_occurs, today_for, upcoming
from ..schemas import CopyWeekIn, PlanDayIn, PlanDoneIn, PlanIn, PlanMoveIn, PlanSkipIn
from ..serializers import plan_json
from . import body, bp, me, parse_id
from .library import check_exercises
from .users import user_by_handle

MAX_DAYS = 62


def _day(value: str | None, name: str) -> date:
    try:
        return date.fromisoformat(value or "")
    except ValueError:
        abort(400, description=f"“{name}” looks like 2026-01-31.")


def _range(today: date) -> tuple[date, date]:
    """`?from=&to=`, or one month (`?month=2026-01`, this month by default)."""
    if "from" in request.args:
        first, last = _day(request.args.get("from"), "from"), _day(request.args.get("to"), "to")
        if not first <= last < first + timedelta(days=MAX_DAYS):
            abort(400, description=f"Ask for 1 to {MAX_DAYS} days.")
        return first, last
    month = request.args.get("month")
    try:
        first = date.fromisoformat(f"{month}-01") if month else today.replace(day=1)
    except ValueError:
        abort(400, description="Months look like 2026-01.")
    return first, (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)


def _window(users: list[User], today: date, group: bool = False) -> dict[str, Any]:
    first, last = _range(today)
    return {"from": first.isoformat(), "to": last.isoformat(), "today": today.isoformat(), "days": calendar_days(users, me(), first, last, group)}


@bp.get("/users/<handle>/calendar")
def calendar(handle: str):
    """One member's posts per day, plans expanded onto their days, and rest days."""
    viewer = me()
    user = user_by_handle(handle)
    out = _window([user], today_for(user))
    plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id).order_by(CalendarPlan.id)).all()
    hidden = viewer.id != user.id and not user.privacy_value("rest_days")
    return {**out, "plans": [plan_json(p, viewer) for p in plans if not (hidden and p.kind == "rest")]}


@bp.get("/calendar")
def group_calendar():
    """Everyone at once. Rest days are left out."""
    users = db.session.scalars(select(User).where(User.active.is_(True)).order_by(User.id)).all()
    return _window(list(users), today_for(me()), group=True)


def _check_routine(routine_id: int | None) -> int | None:
    routine_id = parse_id(routine_id)
    if routine_id is None:
        return None
    routine = db.session.get(Routine, routine_id)
    if routine is None or (routine.user_id != me().id and not routine.shared):
        abort(422, description="That routine isn't available.")
    return routine_id


def _items(data: PlanIn) -> list[dict] | None:
    if data.kind != "workout" or not data.items:
        return None
    check_exercises(data.items)
    return [i.model_dump() for i in data.items]


@bp.get("/plans/upcoming")
def upcoming_plans():
    """The signed-in member's next week, for the Log page."""
    return {"items": upcoming(me())}


@bp.get("/plans/<int:plan_id>")
def get_plan(plan_id: int):
    return plan_json(_own_plan(plan_id), me())


@bp.post("/plans")
def create_plan():
    user = me()
    data = body(PlanIn)
    plan = CalendarPlan(user_id=user.id, done_days=[], skip_days=[])
    _fill(plan, data)
    db.session.add(plan)
    db.session.commit()
    return plan_json(plan, user), 201


def _fill(plan: CalendarPlan, data: PlanIn) -> None:
    plan.title, plan.kind, plan.start_day, plan.repeat = data.title, data.kind, data.startDay, data.repeat
    plan.weekdays = data.weekdays if data.repeat == "weekly" else []
    plan.until_day = data.untilDay if data.repeat == "weekly" else None
    plan.notes = data.notes
    plan.routine_id = _check_routine(data.routineId)
    plan.start_time, plan.items = data.startTime, _items(data)


def _own_plan(plan_id: int) -> CalendarPlan:
    plan = db.session.get(CalendarPlan, plan_id)
    if plan is None or plan.user_id != me().id:
        abort(404, description="That plan doesn't exist anymore.")
    return plan


def _on(plan: CalendarPlan, day: date) -> date:
    if not plan_occurs(plan, day):
        abort(422, description="That plan isn’t on this day anymore.")
    return day


def _scope(plan: CalendarPlan) -> tuple[str, date | None]:
    """`?scope=day|later&day=`: how much of a weekly plan a change is about. Without it, all of it."""
    scope = request.args.get("scope", "all")
    if scope not in ("all", "day", "later"):
        abort(400, description="Scope is all, day or later.")
    if scope == "all" or plan.repeat != "weekly":
        return "all", None
    day = _day(request.args.get("day"), "day")
    return scope, _on(plan, day) if scope == "day" else day


def _leave_host(plan: CalendarPlan, was: tuple[date, str | None]) -> None:
    """A joined plan I put on another day or time is no longer the one we shared."""
    if plan.repeat == "weekly" or (plan.start_day, plan.start_time) != was:
        plan.host_plan_id = plan.host_day = None


@bp.put("/plans/<int:plan_id>")
def update_plan(plan_id: int):
    plan = _own_plan(plan_id)
    data = body(PlanIn)
    scope, day = _scope(plan)
    if scope == "day":
        plan = split_off(plan, day)
        data.repeat, data.weekdays, data.untilDay = "none", [], None
    elif scope == "later":
        plan = split_from(plan, day)
        data.startDay = max(data.startDay, day)
    guests = guests_of(plan)
    was = (plan.start_day, plan.start_time)
    single = plan.repeat != "weekly" and data.repeat != "weekly"
    ticked = was[0].isoformat() in (plan.done_days or [])
    _fill(plan, data)
    if single and ticked:
        plan.done_days = [plan.start_day.isoformat()]
    _leave_host(plan, was)
    bring_guests(plan, guests, moved_to=plan.start_day if single else None)
    db.session.commit()
    return plan_json(plan, me())


@bp.delete("/plans/<int:plan_id>")
def delete_plan(plan_id: int):
    plan = _own_plan(plan_id)
    scope, day = _scope(plan)
    guests = guests_of(plan)
    if scope == "day":
        skip(plan, day)
        for guest in guests:
            if guest.host_day == day:
                release(guest, plan.owner)
    else:
        if scope == "later":
            rest = split_from(plan, day)
            guests, plan = guests_of(rest), rest
        for guest in guests:
            release(guest, plan.owner)
        db.session.flush()
        db.session.delete(plan)
    db.session.commit()
    return "", 204


@bp.post("/plans/<int:plan_id>/skip")
def skip_plan(plan_id: int):
    """Leave one day out of a weekly plan, or put it back."""
    plan = _own_plan(plan_id)
    data = body(PlanSkipIn)
    if plan.repeat != "weekly":
        abort(422, description="Only a weekly plan can skip a day.")
    if data.skipped:
        guests = [g for g in guests_of(plan) if g.host_day == _on(plan, data.day)]
        for guest in guests:
            release(guest, plan.owner)
    skip(plan, data.day, data.skipped)
    db.session.commit()
    return plan_json(plan, me())


@bp.post("/plans/<int:plan_id>/done")
def tick_plan(plan_id: int):
    """Tick a plan off, or undo that, without a post."""
    plan = _own_plan(plan_id)
    data = body(PlanDoneIn)
    _on(plan, data.day)
    if data.done and data.day > today_for(me()):
        abort(422, description="That day hasn’t happened yet.")
    days = {d for d in plan.done_days or [] if d != data.day.isoformat()}
    plan.done_days = sorted(days | {data.day.isoformat()} if data.done else days)
    db.session.commit()
    return plan_json(plan, me())


@bp.post("/plans/<int:plan_id>/move")
def move_plan(plan_id: int):
    """Put one day of a plan on another day. The rest of a weekly plan stays where it is."""
    plan = _own_plan(plan_id)
    data = body(PlanMoveIn)
    _on(plan, data.day)
    if data.day.isoformat() in (plan.done_days or []):
        abort(422, description="That one is done already.")
    if data.to != data.day:
        if plan.repeat == "weekly":
            plan = split_off(plan, data.day)
        guests = guests_of(plan)
        was = (plan.start_day, plan.start_time)
        plan.start_day = data.to
        _leave_host(plan, was)
        bring_guests(plan, guests, moved_to=data.to)
    db.session.commit()
    return plan_json(plan, me())


@bp.post("/plans/copy-week")
def copy_week():
    """Repeat a week's plans in another week. Weekly plans are there already, so only the rest is copied."""
    user = me()
    data = body(CopyWeekIn)
    gap = data.to - data.week
    plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id).order_by(CalendarPlan.id)).all()
    added = []
    for offset in range(7):
        day = data.week + timedelta(days=offset)
        there = [p for p in plans if plan_occurs(p, day + gap)]
        for plan in plans:
            if not plan_occurs(plan, day) or plan_occurs(plan, day + gap, skips=False):
                continue
            if any((p.title, p.kind, p.start_time) == (plan.title, plan.kind, plan.start_time) for p in there):
                continue
            added.append(copy_of(plan, user, day + gap))
    db.session.add_all(added)
    db.session.commit()
    return {"items": [plan_json(p, user) for p in added]}, 201


# ---------- Joining ----------


def _hosted(plan_id: int, day: date) -> tuple[CalendarPlan | None, date]:
    """The plan people join, and the day of it. Opened from someone who joined, that is the host's."""
    plan = db.session.get(CalendarPlan, plan_id)
    if plan is not None and plan.host_plan_id:
        return db.session.get(CalendarPlan, plan.host_plan_id), plan.host_day
    return plan, day


@bp.post("/plans/<int:plan_id>/join")
def join_plan(plan_id: int):
    user = me()
    plan, day = _hosted(plan_id, body(PlanDayIn).day)
    if plan is None or plan.kind == "rest" or not plan.owner.active:
        abort(404, description="That plan doesn't exist anymore.")
    if plan.user_id == user.id:
        abort(422, description="That’s your own plan.")
    _on(plan, day)
    if day < today_for(plan.owner) or day.isoformat() in (plan.done_days or []):
        abort(422, description="That one has already happened.")
    mine = _joined(plan.id, day)
    if mine is None:
        mine = join(plan, day, user)
        db.session.commit()
    return plan_json(mine, user), 201


@bp.delete("/plans/<int:plan_id>/join")
def leave_plan(plan_id: int):
    """Not going after all: takes my copy off my calendar."""
    plan, day = _hosted(plan_id, _day(request.args.get("day"), "day"))
    mine = _joined(plan.id, day) if plan else None
    if mine is None:
        abort(404, description="You haven’t joined that one.")
    db.session.delete(mine)
    db.session.commit()
    return "", 204


def _joined(plan_id: int, day: date) -> CalendarPlan | None:
    return db.session.scalar(select(CalendarPlan).where(CalendarPlan.user_id == me().id, CalendarPlan.host_plan_id == plan_id, CalendarPlan.host_day == day))


# ---------- The feed for other calendars (cavvie/feed.py) ----------


def _link() -> dict[str, str | None]:
    token = me().calendar_token
    return {"url": url_for("feed.plans", token=token, _external=True) if token else None}


@bp.get("/me/calendar-link")
def calendar_link():
    return _link()


@bp.post("/me/calendar-link")
def new_calendar_link():
    """Turn the feed on, or replace its address. The old one stops working."""
    me().calendar_token = secrets.token_urlsafe(32)
    db.session.commit()
    return _link(), 201


@bp.delete("/me/calendar-link")
def drop_calendar_link():
    me().calendar_token = None
    db.session.commit()
    return "", 204
