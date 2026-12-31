"""Calendar rules: what falls on which day, changes to one day of a weekly plan, and joining plans."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import select

from .extensions import db
from .models import CalendarPlan, DailyMetric, Post, User, as_utc
from .notify import notify
from .progress import local_day, plan_occurs, today_for, tz_for

#: The kind of post that shows a plan was carried out. "other" and "rest" have none.
POST_FOR = {"workout": "workout", "cardio": "workout", "stretch": "stretch"}


# ---------- Reading ----------


def _posts_by_day(users: Iterable[User], first: date, last: date) -> dict[tuple[int, date], list[Post]]:
    zones = {u.id: tz_for(u) for u in users}
    # Pad by a day either side: local days can straddle UTC midnight.
    lo = datetime.combine(first - timedelta(days=1), time.min, tzinfo=timezone.utc)
    hi = datetime.combine(last + timedelta(days=2), time.min, tzinfo=timezone.utc)
    out: dict[tuple[int, date], list[Post]] = defaultdict(list)
    for post in db.session.scalars(
        select(Post).where(Post.user_id.in_(zones), Post.occurred_at >= lo, Post.occurred_at < hi, Post.kind != "milestone").order_by(Post.occurred_at, Post.id)
    ):
        day = local_day(post.occurred_at, zones[post.user_id])
        if first <= day <= last:
            out[post.user_id, day].append(post)
    return out


def _going(plans: Iterable[CalendarPlan]) -> dict[tuple[int, date], list[int]]:
    """Who else is in, per hosted plan and day: the host first, then whoever joined."""
    roots = {p.host_plan_id or p.id for p in plans}
    hosts = dict(db.session.execute(select(CalendarPlan.id, CalendarPlan.user_id).where(CalendarPlan.id.in_(roots))).all())
    out: dict[tuple[int, date], list[int]] = {}
    for plan_id, day, user_id in db.session.execute(
        select(CalendarPlan.host_plan_id, CalendarPlan.host_day, CalendarPlan.user_id).where(CalendarPlan.host_plan_id.in_(roots)).order_by(CalendarPlan.id)
    ):
        out.setdefault((plan_id, day), [hosts[plan_id]]).append(user_id)
    return out


def calendar_days(users: list[User], viewer: User, first: date, last: date, group: bool = False) -> dict[str, dict[str, Any]]:
    """Posts, plans and rest days between two dates. For the group, a joined plan shows once, with its host."""
    days: dict[str, dict[str, Any]] = defaultdict(lambda: {"posts": [], "plans": [], "rest": False})
    posts = _posts_by_day(users, first, last)
    for (user_id, day), items in posts.items():
        days[day.isoformat()]["posts"] += [
            {"id": str(p.id), "userId": str(user_id), "kind": p.kind, "title": p.title, "at": int(as_utc(p.occurred_at).timestamp() * 1000)} for p in items
        ]
    by_id = {u.id: u for u in users}
    rest_shown = {u.id for u in users if u.id == viewer.id or u.privacy_value("rest_days")}
    if not group:
        for row in db.session.scalars(
            select(DailyMetric).where(DailyMetric.user_id.in_(rest_shown), DailyMetric.day.between(first, last), DailyMetric.rest_day.is_(True))
        ):
            days[row.day.isoformat()]["rest"] = True

    plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id.in_(by_id)).order_by(CalendarPlan.id)).all()
    plans = [p for p in plans if p.kind != "rest" or (not group and p.user_id in rest_shown)]
    going = _going(plans)
    shown = {p.id for p in plans}
    today = {u.id: today_for(u) for u in users}
    day = first
    while day <= last:
        key = day.isoformat()
        here = [p for p in plans if plan_occurs(p, day)]
        # A past plan counts as done when something of its kind was logged that day, one post per plan.
        spare = Counter((p.user_id, p.kind) for u in by_id for p in posts.get((u, day), []))
        for p in here:
            if key in (p.done_days or []):
                spare[p.user_id, POST_FOR.get(p.kind)] -= 1
        for p in sorted(here, key=lambda p: (p.start_time or "24", p.id)):
            ticked = key in (p.done_days or [])
            match = (p.user_id, POST_FOR.get(p.kind))
            done = ticked
            if not ticked and day < today[p.user_id] and spare[match] > 0:
                spare[match] -= 1
                done = True
            if group and p.host_plan_id in shown:
                continue
            days[key]["plans"].append({
                "id": str(p.id), "userId": str(p.user_id), "title": p.title, "kind": p.kind, "routineId": p.routine_id and str(p.routine_id),
                "startTime": p.start_time, "notes": p.notes, "weekly": p.repeat == "weekly", "done": done, "ticked": ticked,
                "going": [str(i) for i in going.get((p.host_plan_id or p.id, p.host_day if p.host_plan_id else day), []) if i != p.user_id],
            })
        day += timedelta(days=1)
    for cell in days.values():
        cell["posts"].sort(key=lambda p: (p["at"], int(p["id"])))
        cell["plans"].sort(key=lambda p: (p["startTime"] or "24", int(p["id"])))
    return dict(days)


# ---------- Changing ----------


def _shift(days: list[str] | None, keep: Callable[[str], bool]) -> tuple[list[str], list[str]]:
    kept = [d for d in days or [] if keep(d)]
    return kept, [d for d in days or [] if not keep(d)]


def copy_of(plan: CalendarPlan, user: User, day: date) -> CalendarPlan:
    """A one-off on `day` with the same content."""
    return CalendarPlan(
        user_id=user.id, title=plan.title, kind=plan.kind, start_day=day, repeat="none", weekdays=[], routine_id=plan.routine_id,
        start_time=plan.start_time, items=plan.items, notes=plan.notes, done_days=[], skip_days=[],
    )


def skip(plan: CalendarPlan, day: date, skipped: bool = True) -> None:
    rest = {d for d in plan.skip_days or [] if d != day.isoformat()}
    plan.skip_days = sorted(rest | {day.isoformat()}) if skipped else sorted(rest)


def split_off(plan: CalendarPlan, day: date) -> CalendarPlan:
    """Take one day out of a weekly plan, as a plan of its own. People who joined that day come along."""
    one = copy_of(plan, plan.owner, day)
    if day.isoformat() in (plan.done_days or []):
        one.done_days = [day.isoformat()]
        plan.done_days = [d for d in plan.done_days if d != day.isoformat()]
    skip(plan, day)
    db.session.add(one)
    db.session.flush()
    for guest in db.session.scalars(select(CalendarPlan).where(CalendarPlan.host_plan_id == plan.id, CalendarPlan.host_day == day)):
        guest.host_plan_id = one.id
    db.session.flush()
    return one


def split_from(plan: CalendarPlan, day: date) -> CalendarPlan:
    """End a weekly plan the day before `day` and return the plan that goes on from there.
    What was already done stays as it was. Without earlier days, that is the plan itself."""
    cursor = plan.start_day
    earlier = False
    while cursor < day and not earlier:
        earlier = plan_occurs(plan, cursor)
        cursor += timedelta(days=1)
    if not earlier:
        return plan
    key = day.isoformat()
    rest = copy_of(plan, plan.owner, day)
    rest.repeat, rest.weekdays, rest.until_day = "weekly", list(plan.weekdays or [plan.start_day.weekday()]), plan.until_day
    plan.done_days, rest.done_days = _shift(plan.done_days, lambda d: d < key)
    plan.skip_days, rest.skip_days = _shift(plan.skip_days, lambda d: d < key)
    plan.until_day = day - timedelta(days=1)
    db.session.add(rest)
    db.session.flush()
    for guest in db.session.scalars(select(CalendarPlan).where(CalendarPlan.host_plan_id == plan.id, CalendarPlan.host_day >= day)):
        guest.host_plan_id = rest.id
    db.session.flush()
    return rest


# ---------- Joining ----------


def in_their_zone(day: date, start: str | None, host: User, guest: User) -> tuple[date, str | None]:
    """The same moment on the guest's clock. A plan without a time stays on its day."""
    if not start:
        return day, None
    local = datetime.combine(day, time.fromisoformat(start), tzinfo=tz_for(host)).astimezone(tz_for(guest))
    return local.date(), local.strftime("%H:%M")


def _short(day: date) -> str:
    return f"{day:%A, %b} {day.day}"


def guests_of(plan: CalendarPlan) -> list[CalendarPlan]:
    """Joined copies that are still ahead."""
    return [
        g for g in db.session.scalars(select(CalendarPlan).where(CalendarPlan.host_plan_id == plan.id).order_by(CalendarPlan.id))
        if g.start_day >= today_for(g.owner) and not g.done_days
    ]


def bring_guests(plan: CalendarPlan, guests: list[CalendarPlan], moved_to: date | None = None) -> None:
    """After `plan` changed: move the people who joined along with it, and tell them. A day that is
    no longer planned leaves them a plan of their own."""
    for guest in guests:
        day = moved_to or guest.host_day
        if not plan_occurs(plan, day):
            release(guest, plan.owner)
            continue
        new_day, new_time = in_their_zone(day, plan.start_time, plan.owner, guest.owner)
        if (new_day, new_time) != (guest.start_day, guest.start_time):
            guest.start_day, guest.start_time = new_day, new_time
            clock = f" at {datetime.strptime(new_time, '%H:%M'):%I:%M %p}".replace(" 0", " ") if new_time else ""
            notify(guest.owner, "join", actor=plan.owner, text=f"moved {plan.title} to {_short(new_day)}{clock}")
        guest.host_day = day


def release(guest: CalendarPlan, host: User) -> None:
    """The host called it off. The guest keeps the plan, on their own."""
    guest.host_plan_id = guest.host_day = None
    notify(guest.owner, "join", actor=host, text=f"called off {guest.title} on {_short(guest.start_day)}. It’s still on your calendar.")


def join(plan: CalendarPlan, day: date, user: User) -> CalendarPlan:
    """Put someone else's plan for one day on my calendar too. Their weights stay theirs."""
    mine = copy_of(plan, user, day)
    mine.start_day, mine.start_time = in_their_zone(day, plan.start_time, plan.owner, user)
    mine.host_plan_id, mine.host_day = plan.id, day
    mine.items = [{**i, "weight": None} for i in plan.items] if plan.items else None
    db.session.add(mine)
    db.session.flush()
    notify(plan.owner, "join", actor=user, text=f"is in for {plan.title} on {_short(day)}", dedupe_key=f"join:{plan.id}:{day.isoformat()}:{user.id}")
    return mine
