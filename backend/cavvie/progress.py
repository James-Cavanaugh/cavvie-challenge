"""Streaks, goal progress, achievements, celebration posts and dashboard stats.

Everything is computed from a user's own rows in Python: a family-sized group has
a few thousand posts at most, and this keeps the rules readable in one place.
Days are the user's local days (User.timezone).
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Iterable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select

from .extensions import db
from .models import (
    GOAL_PRIVACY,
    CalendarPlan,
    Comment,
    Notification,
    DailyMetric,
    EarnedAchievement,
    Exercise,
    Goal,
    GoalCheckin,
    Post,
    Reaction,
    Wave,
    User,
    as_utc,
    utcnow,
)

# Leans on showing up (the spec: "more achievements for consistency"). Order = display order.
ACHIEVEMENTS: list[dict[str, str]] = [
    # Firsts
    {"id": "first-step", "name": "First step", "description": "Logged your first activity", "icon": "footprints", "tier": "bronze"},
    {"id": "first-workout", "name": "First rep", "description": "Logged your first workout", "icon": "dumbbell", "tier": "bronze"},
    {"id": "first-stretch", "name": "First stretch", "description": "Logged your first stretching session", "icon": "stretch", "tier": "bronze"},
    {"id": "first-meal", "name": "Food diary", "description": "Logged your first meal", "icon": "salad", "tier": "bronze"},
    # Streaks
    {"id": "streak-3", "name": "Three in a row", "description": "Logged something 3 days in a row", "icon": "flame", "tier": "bronze"},
    {"id": "week-strong", "name": "One week strong", "description": "Logged something 7 days in a row", "icon": "flame", "tier": "bronze"},
    {"id": "streak-14", "name": "Two weeks strong", "description": "Logged something 14 days in a row", "icon": "flame", "tier": "silver"},
    {"id": "month-strong", "name": "Showed up all month", "description": "Logged something 30 days in a row", "icon": "flame", "tier": "gold"},
    {"id": "streak-100", "name": "100-day streak", "description": "Logged something 100 days in a row", "icon": "flame", "tier": "gold"},
    # Weeks
    {"id": "perfect-week", "name": "Perfect week", "description": "Logged something every day, Monday to Sunday", "icon": "calendar", "tier": "silver"},
    {"id": "busy-week", "name": "Big week", "description": "10 or more activities in one week", "icon": "zap", "tier": "silver"},
    {"id": "all-rounder", "name": "All-rounder", "description": "A workout, a stretch, a weigh-in and a meal in the same week", "icon": "star", "tier": "silver"},
    {"id": "active-50", "name": "50 active days", "description": "Logged something on 50 different days", "icon": "calendar", "tier": "silver"},
    {"id": "active-100", "name": "100 active days", "description": "Logged something on 100 different days", "icon": "calendar", "tier": "gold"},
    # Volume
    {"id": "iron-10", "name": "10 workouts", "description": "Logged 10 workouts", "icon": "dumbbell", "tier": "bronze"},
    {"id": "iron-25", "name": "25 workouts", "description": "Logged 25 workouts", "icon": "dumbbell", "tier": "silver"},
    {"id": "iron-100", "name": "100 workouts", "description": "Logged 100 workouts", "icon": "dumbbell", "tier": "gold"},
    {"id": "bendy", "name": "Getting bendy", "description": "Finished 10 stretching sessions", "icon": "stretch", "tier": "silver"},
    {"id": "bendy-50", "name": "Rubber band", "description": "Finished 50 stretching sessions", "icon": "stretch", "tier": "gold"},
    {"id": "early-bird", "name": "Early bird", "description": "5 activities before 7am", "icon": "sunrise", "tier": "bronze"},
    # Food and weight
    {"id": "under-budget", "name": "Under budget", "description": "Logged a calorie deficit day", "icon": "salad", "tier": "bronze"},
    {"id": "deficit-7", "name": "Seven lean days", "description": "Seven days under your calorie target", "icon": "salad", "tier": "silver"},
    {"id": "check-in", "name": "Check-in champ", "description": "Weighed in 4 weeks in a row", "icon": "scale", "tier": "silver"},
    {"id": "check-in-12", "name": "Steady scale", "description": "Weighed in 12 weeks in a row", "icon": "scale", "tier": "gold"},
    # Progress
    {"id": "new-pr", "name": "New personal best", "description": "Beat your heaviest lift", "icon": "trophy", "tier": "gold"},
    {"id": "pr-10", "name": "PR machine", "description": "Set 10 personal bests", "icon": "trophy", "tier": "gold"},
    {"id": "goal-getter", "name": "Goal getter", "description": "Reached a goal you set", "icon": "medal", "tier": "silver"},
    {"id": "goal-5", "name": "Goal crusher", "description": "Reached goals 5 times", "icon": "medal", "tier": "gold"},
    {"id": "planner", "name": "Planner", "description": "Put 5 plans on your calendar", "icon": "calendar", "tier": "bronze"},
    # Group
    {"id": "cheerleader", "name": "Cheerleader", "description": "Reacted to 50 posts", "icon": "users", "tier": "silver"},
    {"id": "good-company", "name": "Good company", "description": "Left 25 comments", "icon": "message", "tier": "bronze"},
]
ACHIEVEMENT_BY_ID = {a["id"]: a for a in ACHIEVEMENTS}

ACTIVITY_KINDS = ("workout", "stretch", "weight", "meal", "calories")


# ---------- Time helpers ----------


def tz_for(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def local_day(value: datetime, tz: ZoneInfo) -> date:
    return as_utc(value).astimezone(tz).date()


def today_for(user: User) -> date:
    return utcnow().astimezone(tz_for(user)).date()


def period_bounds(period: str | None, today: date) -> tuple[date, date]:
    if period == "month":
        start = today.replace(day=1)
        end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
        return start, end
    start = today - timedelta(days=today.weekday())  # weeks start on Monday
    return start, start + timedelta(days=6)


def valid_timezone(name: str) -> bool:
    try:
        ZoneInfo(name)
        return True
    except (ZoneInfoNotFoundError, ValueError):
        return False


# ---------- Loading ----------


def user_posts(user_id: int, kinds: Iterable[str] = ACTIVITY_KINDS) -> list[Post]:
    return list(
        db.session.scalars(
            select(Post).where(Post.user_id == user_id, Post.kind.in_(list(kinds))).order_by(Post.occurred_at, Post.id)
        )
    )


def activity_counts(user: User, posts: list[Post] | None = None) -> Counter[date]:
    tz = tz_for(user)
    posts = posts if posts is not None else user_posts(user.id)
    counts: Counter[date] = Counter()
    for post in posts:
        if post.kind in ACTIVITY_KINDS:
            counts[local_day(post.occurred_at, tz)] += 1
    return counts


def rest_days(user_id: int, upto: date | None = None) -> set[date]:
    """Days that keep a streak alive without activity: the rest-day toggle, plus
    rest days planned on the calendar (one-off or weekly) up to `upto`."""
    days = set(db.session.scalars(select(DailyMetric.day).where(DailyMetric.user_id == user_id, DailyMetric.rest_day.is_(True))))
    upto = upto or date.today() + timedelta(days=1)
    for plan in db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user_id, CalendarPlan.kind == "rest")):
        if plan.repeat != "weekly":
            if plan.start_day <= upto:
                days.add(plan.start_day)
            continue
        end = min(plan.until_day or upto, upto)
        day = max(plan.start_day, end - timedelta(days=400))
        while day <= end:
            if plan_occurs(plan, day):
                days.add(day)
            day += timedelta(days=1)
    return days


def streak(days: set[date], today: date, rest: set[date] | None = None) -> dict[str, int]:
    """Current and longest run of consecutive days. Planned rest days keep a streak alive."""
    rest = rest or set()
    alive = days | rest
    current = 0
    cursor = today if today in alive else today - timedelta(days=1)
    while cursor in alive:
        if cursor in days:
            current += 1
        cursor -= timedelta(days=1)
    longest = run = 0
    if alive:
        prev: date | None = None
        for day in sorted(alive):
            run = run + 1 if prev is not None and day - prev == timedelta(days=1) else 1
            longest = max(longest, run)
            prev = day
    return {"current": current, "longest": max(longest, current)}


# ---------- Lifts ----------


def workout_sets(post: Post) -> Iterable[tuple[str, dict[str, Any]]]:
    data = post.data or {}
    if data.get("type") != "workout":
        return
    for entry in data.get("exercises", []):
        for st in entry.get("sets", []):
            if st.get("done", True) and st.get("kind", "normal") != "warmup":
                yield entry.get("exerciseId", ""), st


def best_lifts(posts: list[Post]) -> dict[str, float]:
    best: dict[str, float] = {}
    for post in posts:
        for key, st in workout_sets(post):
            weight = st.get("weight")
            if weight and weight > best.get(key, 0):
                best[key] = float(weight)
    return best


def personal_bests(posts: list[Post]) -> list[tuple[Post, str, float]]:
    """Every time a lift beat its previous best, oldest first: (post, exercise, weight).
    The first time you log a lift sets the bar; it isn't a PR yet."""
    best: dict[str, float] = {}
    out: list[tuple[Post, str, float]] = []
    for post in sorted(posts, key=lambda p: (as_utc(p.occurred_at), p.id)):
        top: dict[str, float] = {}
        for key, st in workout_sets(post):
            weight = float(st.get("weight") or 0)
            if weight > top.get(key, 0):
                top[key] = weight
        for key, weight in top.items():
            if key in best and weight > best[key]:
                out.append((post, key, weight))
            if weight > best.get(key, 0):
                best[key] = weight
    return out


def e1rm(weight: float, reps: int) -> float:
    """Epley estimate, only meaningful for 1-12 reps."""
    if reps <= 1:
        return weight
    return weight * (1 + min(reps, 12) / 30)


# ---------- Goals ----------


def goal_progress(goal: Goal, user: User, posts: list[Post] | None = None) -> dict[str, Any]:
    posts = posts if posts is not None else user_posts(user.id)
    tz = tz_for(user)
    today = today_for(user)
    current: float = 0.0
    start = goal.start_value
    label = ""
    unseen = False

    if goal.kind in ("recurring", "habit"):
        p_start, p_end = period_bounds(goal.period, today)
        label = "this month" if goal.period == "month" else "this week"
        in_period = [p for p in posts if p_start <= local_day(p.occurred_at, tz) <= p_end]
        if goal.metric in ("workouts", "stretches", "meals"):
            kind = {"workouts": "workout", "stretches": "stretch", "meals": "meal"}[goal.metric]
            current = sum(1 for p in in_period if p.kind == kind)
        elif goal.metric == "active_days":
            current = len({local_day(p.occurred_at, tz) for p in in_period})
        elif goal.metric == "distance":
            current = sum(float(st.get("distance") or 0) for p in in_period for _key, st in workout_sets(p))
        elif goal.metric in ("steps", "sleep"):
            column = DailyMetric.steps if goal.metric == "steps" else DailyMetric.sleep_hours
            values = [
                v
                for v in db.session.scalars(
                    select(column).where(DailyMetric.user_id == user.id, DailyMetric.day.between(p_start, p_end))
                )
                if v is not None
            ]
            if goal.threshold:
                current = sum(1 for v in values if v >= goal.threshold)
            else:
                current = float(sum(values))
        elif goal.metric == "checkin":
            current = db.session.scalar(
                select(func.count(GoalCheckin.id)).where(GoalCheckin.goal_id == goal.id, GoalCheckin.day.between(p_start, p_end))
            ) or 0
        elif goal.metric == "custom":
            current = goal.manual_value or 0
        pct = min(1.0, current / goal.target_value) if goal.target_value else 0
        checked_today = False
        if goal.metric == "checkin":
            checked_today = db.session.scalar(
                select(GoalCheckin.id).where(GoalCheckin.goal_id == goal.id, GoalCheckin.day == today)
            ) is not None
        return {
            "current": round(current, 2),
            "pct": round(pct, 4),
            "periodLabel": label,
            "periodKey": p_start.isoformat(),
            "done": current >= goal.target_value,
            "checkedToday": checked_today,
        }

    # target goals
    if goal.metric == "weight":
        weigh_ins = [p for p in posts if p.kind == "weight" and (p.data or {}).get("value")]
        weights = [(p.occurred_at, p.data["value"]) for p in weigh_ins]
        unseen = bool(weigh_ins) and not weigh_ins[-1].data.get("shareNumber")
        if weights:
            current = float(weights[-1][1])
            if start is None:
                before = [v for t, v in weights if as_utc(t) <= as_utc(goal.created_at)]
                start = float(before[-1] if before else weights[0][1])
                unseen = unseen or not weigh_ins[len(before) - 1 if before else 0].data.get("shareNumber")
        else:
            current = start or 0
        if start is None or start == goal.target_value:
            pct = 1.0 if current and current == goal.target_value else 0.0
        else:
            pct = (start - current) / (start - goal.target_value)
        done = bool(current) and (
            current <= goal.target_value if (start or current) >= goal.target_value else current >= goal.target_value
        )
    elif goal.metric == "lift":
        current = best_lifts(posts).get(goal.exercise_key or "", 0.0)
        base = start or 0
        pct = (current - base) / (goal.target_value - base) if goal.target_value > base else 0
        done = current >= goal.target_value
    else:  # custom / steps / sleep as a one-off number
        current = goal.manual_value or 0
        base = start or 0
        pct = (current - base) / (goal.target_value - base) if goal.target_value != base else 0
        done = current >= goal.target_value
    return {
        "current": round(current, 2),
        "startValue": start,
        "pct": round(max(0.0, min(1.0, pct)), 4),
        "periodLabel": "",
        "periodKey": None,
        "done": done,
        "checkedToday": False,
        **({"unseen": True} if unseen else {}),
    }


# ---------- Celebrations ----------


def _milestone(user: User, variant: str, headline: str, detail: str, **extra: Any) -> Post:
    numbers_private = extra.get("metric") in GOAL_PRIVACY and not user.privacy_value(GOAL_PRIVACY[extra["metric"]])
    post = Post(
        user_id=user.id,
        kind="milestone",
        title=headline,
        data={"type": "milestone", "variant": variant, "headline": headline, "detail": detail, **extra},
        # Searchable text never carries a number the member keeps private.
        search_text=(headline if numbers_private else f"{headline} {detail}").lower(),
    )
    db.session.add(post)
    db.session.flush()
    return post


# Badges earned this close together share one feed post, so an easy first day doesn't flood the feed.
BADGE_STACK_WINDOW = timedelta(minutes=5)


def _badge_summary(badges: list[dict[str, str]]) -> tuple[str, str]:
    """Headline and detail for a post about these badges."""
    if len(badges) == 1:
        return badges[0]["name"], badges[0]["description"]
    names = [b["name"] for b in badges]
    return f"Earned {len(names)} badges", ", ".join(names[:4]) + (f" and {len(names) - 4} more" if len(names) > 4 else "")


def _open_badge_post(user: User) -> Post | None:
    """The member's badge post that is still recent enough to take more badges."""
    recent = db.session.scalars(
        select(Post)
        .where(Post.user_id == user.id, Post.kind == "milestone", Post.occurred_at >= utcnow() - BADGE_STACK_WINDOW)
        .order_by(Post.occurred_at.desc(), Post.id.desc())
    )
    return next((p for p in recent if p.data.get("variant") == "achievement" and p.data.get("badges")), None)


def _award(user: User, keys: list[str], earned: set[str], celebrations: list[Post]) -> None:
    """Record badges and put them in the feed, on the member's last badge post if that is minutes old."""
    from .notify import notify

    keys = [key for key in keys if key not in earned]
    if not keys:
        return
    earned.update(keys)
    db.session.add_all([EarnedAchievement(user_id=user.id, key=key) for key in keys])
    new = [{"name": ACHIEVEMENT_BY_ID[key]["name"], "description": ACHIEVEMENT_BY_ID[key]["description"]} for key in keys]
    post = _open_badge_post(user)
    if post is None:
        headline, detail = _badge_summary(new)
        post = _milestone(user, "achievement", headline, detail, badges=new, added=len(new))
    else:
        badges = [*post.data["badges"], *new]
        headline, detail = _badge_summary(badges)
        # `added`: how many of the last ones are news, for the pop-up the member sees.
        added = len(new) + (post.data["added"] if post in celebrations else 0)
        post.title = headline
        post.data = {**post.data, "headline": headline, "detail": detail, "badges": badges, "added": added}
        post.search_text = " ".join(f"{b['name']} {b['description']}" for b in badges).lower()[:4000]
        post.occurred_at = utcnow()  # back to the top of the feed, and the window starts again
        db.session.flush()
    if post not in celebrations:
        celebrations.append(post)
    text = f"You earned “{new[0]['name']}”" if len(new) == 1 else "You earned {} badges: {}".format(len(new), _badge_summary(new)[1])
    notify(user, "achievement", post_id=post.id, text=text)


def evaluate(user: User, *, new_post: Post | None = None) -> list[Post]:
    """Award achievements and celebrate goals. Returns the milestone posts it created or added to.

    The caller commits.
    """
    from .notify import notify

    posts = user_posts(user.id)
    tz = tz_for(user)
    today = today_for(user)
    earned = set(db.session.scalars(select(EarnedAchievement.key).where(EarnedAchievement.user_id == user.id)))
    celebrations: list[Post] = []
    kinds = Counter(p.kind for p in posts)
    days = set(activity_counts(user, posts))
    run = streak(days, today, rest_days(user.id))["longest"]

    rules: list[tuple[str, bool]] = []
    rules += [
        ("first-step", bool(posts)),
        ("first-workout", kinds["workout"] >= 1),
        ("first-stretch", kinds["stretch"] >= 1),
        ("first-meal", kinds["meal"] >= 1),
        ("streak-3", run >= 3),
        ("week-strong", run >= 7),
        ("streak-14", run >= 14),
        ("month-strong", run >= 30),
        ("streak-100", run >= 100),
        ("active-50", len(days) >= 50),
        ("active-100", len(days) >= 100),
        ("iron-10", kinds["workout"] >= 10),
        ("iron-25", kinds["workout"] >= 25),
        ("iron-100", kinds["workout"] >= 100),
        ("bendy", kinds["stretch"] >= 10),
        ("bendy-50", kinds["stretch"] >= 50),
    ]
    under = sum(
        1 for p in posts if p.kind == "calories" and (p.data or {}).get("consumed") is not None and p.data["consumed"] < (p.data.get("target") or 0)
    )
    rules += [("under-budget", under >= 1), ("deficit-7", under >= 7)]
    rules.append(("early-bird", sum(1 for p in posts if as_utc(p.occurred_at).astimezone(tz).hour < 7) >= 5))

    # Week-shaped badges, Monday-start weeks in the member's time zone.
    weeks: dict[date, list[Post]] = defaultdict(list)
    for p in posts:
        if p.kind in ACTIVITY_KINDS:
            d = local_day(p.occurred_at, tz)
            weeks[d - timedelta(days=d.weekday())].append(p)
    rest = rest_days(user.id, today)
    perfect = any(
        all((wk + timedelta(days=i)) in days or (wk + timedelta(days=i)) in rest for i in range(7)) and sum(1 for i in range(7) if (wk + timedelta(days=i)) in days) >= 5
        for wk in weeks
        if wk + timedelta(days=6) <= today
    )
    rules += [
        ("perfect-week", perfect),
        ("busy-week", any(len(ps) >= 10 for ps in weeks.values())),
        ("all-rounder", any({"workout", "stretch", "weight", "meal"} <= {p.kind for p in ps} for ps in weeks.values())),
    ]

    weigh_weeks = sorted({local_day(p.occurred_at, tz) - timedelta(days=local_day(p.occurred_at, tz).weekday()) for p in posts if p.kind == "weight"})
    week_run = best_week_run = 0
    for i, wk in enumerate(weigh_weeks):
        week_run = week_run + 1 if i and wk - weigh_weeks[i - 1] == timedelta(days=7) else 1
        best_week_run = max(best_week_run, week_run)
    rules += [("check-in", best_week_run >= 4), ("check-in-12", best_week_run >= 12)]

    prs = personal_bests(posts)
    rules += [("new-pr", len(prs) >= 1), ("pr-10", len(prs) >= 10)]
    # Posts cheered, not emoji: several on one post count once.
    reactions_given = db.session.scalar(select(func.count(func.distinct(Reaction.post_id))).where(Reaction.user_id == user.id)) or 0
    comments_left = db.session.scalar(select(func.count(Comment.id)).where(Comment.user_id == user.id)) or 0
    plans_made = db.session.scalar(select(func.count(CalendarPlan.id)).where(CalendarPlan.user_id == user.id)) or 0
    rules += [("cheerleader", reactions_given >= 50), ("good-company", comments_left >= 25), ("planner", plans_made >= 5)]

    fresh_badges = [key for key, met in rules if met]
    _award(user, fresh_badges, earned, celebrations)

    # Every new personal best gets its own celebration in the feed, not only the first.
    if new_post is not None and new_post.kind == "workout":
        fresh = [(key, weight) for post, key, weight in prs if post.id == new_post.id]
        if fresh:
            lifted = {e.key: e for e in db.session.scalars(select(Exercise).where(Exercise.key.in_([k for k, _w in fresh])))}
            # On a bodyweight move the number is what was added to it.
            lines = [f"{lifted[k].name if k in lifted else k} {'+' if k in lifted and lifted[k].metric == 'reps' else ''}{_fmt(w)} lb" for k, w in fresh[:3]]
            headline = "New personal best" if len(fresh) == 1 else f"{len(fresh)} new personal bests"
            celebrations.append(_milestone(user, "pr", headline, " · ".join(lines)))

    # Goals: celebrate a target once, a recurring goal once per period.
    goals = db.session.scalars(select(Goal).where(Goal.user_id == user.id, Goal.archived.is_(False))).all()
    for goal in goals:
        progress = goal_progress(goal, user, posts)
        if not progress["done"]:
            continue
        if goal.kind == "target":
            if goal.completed_at is not None:
                continue
            goal.completed_at = utcnow()
            dedupe = f"goal:{goal.id}"
        else:
            dedupe = f"goal:{goal.id}:{progress['periodKey']}"
        note = notify(user, "goal", text=f"You reached “{goal.title}”", dedupe_key=dedupe)
        if note is None and goal.kind != "target":
            continue  # already celebrated this period
        if goal.is_public:
            detail = (
                f"{_fmt(progress['current'])} {goal.unit} {progress['periodLabel']}".strip()
                if goal.kind != "target"
                else f"Target: {_fmt(goal.target_value)} {goal.unit}".strip()
            )
            post = _milestone(user, "goal", goal.title, detail, metric=goal.metric)
            celebrations.append(post)
            if note is not None:
                note.post_id = post.id
        _award(user, ["goal-getter"], earned, celebrations)
    reached = db.session.scalar(select(func.count(Notification.id)).where(Notification.user_id == user.id, Notification.kind == "goal")) or 0
    if reached >= 5:
        _award(user, ["goal-5"], earned, celebrations)
    return celebrations


def _fmt(value: float) -> str:
    return f"{value:,.0f}" if float(value).is_integer() else f"{value:,.1f}"


# ---------- Dashboard ----------


def weekly_report(user: User, posts: list[Post], start: date, end: date, shared_only: bool = False) -> dict[str, Any]:
    """Totals for one period. shared_only (another member is looking): weight and
    calorie numbers come only from posts whose number was shared."""
    tz = tz_for(user)
    window = [p for p in posts if start <= local_day(p.occurred_at, tz) <= end]
    counts = Counter(p.kind for p in window)
    workout_minutes = sum(int((p.data or {}).get("durationMin") or 0) for p in window if p.kind == "workout")
    volume = 0.0
    for p in window:
        for _key, st in workout_sets(p):
            volume += float(st.get("weight") or 0) * int(st.get("reps") or 0)
    stretch_seconds = sum(
        int(e.get("holdSec", 0)) * int(e.get("rounds", 1))
        for p in window
        if p.kind == "stretch"
        for e in (p.data or {}).get("stretches", [])
    )
    def shared(p: Post) -> bool:
        return not shared_only or bool((p.data or {}).get("shareNumber"))

    weights = [float(p.data["value"]) for p in window if p.kind == "weight" and (p.data or {}).get("value") and shared(p)]
    calories = [p.data for p in window if p.kind == "calories" and (p.data or {}).get("consumed") is not None and shared(p)]
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "activeDays": len({local_day(p.occurred_at, tz) for p in window}),
        "workouts": counts["workout"],
        "stretches": counts["stretch"],
        "weighIns": counts["weight"],
        "meals": counts["meal"],
        "workoutMinutes": workout_minutes,
        "volume": round(volume),
        "stretchMinutes": round(stretch_seconds / 60),
        "weightChange": round(weights[-1] - weights[0], 1) if len(weights) >= 2 else None,
        "avgCalories": round(sum(c["consumed"] for c in calories) / len(calories)) if calories else None,
        "daysUnderTarget": sum(1 for c in calories if c["consumed"] <= c.get("target", 0)),
    }


def dashboard(user: User, viewer: User) -> dict[str, Any]:
    is_self = viewer.id == user.id
    posts = user_posts(user.id)
    tz = tz_for(user)
    today = today_for(user)
    counts = activity_counts(user, posts)
    rest = rest_days(user.id)

    heat_start = today - timedelta(days=7 * 17 + today.weekday())  # 18 weeks, Monday-aligned
    heatmap = [
        {"date": (heat_start + timedelta(days=i)).isoformat(), "count": counts.get(heat_start + timedelta(days=i), 0), "rest": (heat_start + timedelta(days=i)) in rest}
        for i in range((today - heat_start).days + 1)
    ]

    weight_series = []
    for p in posts:
        data = p.data or {}
        if p.kind == "weight" and data.get("value") and (is_self or data.get("shareNumber")):
            weight_series.append({"date": local_day(p.occurred_at, tz).isoformat(), "t": int(as_utc(p.occurred_at).timestamp() * 1000), "value": data["value"]})

    lifts: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in posts:
        session: dict[str, dict[str, Any]] = {}
        for key, st in workout_sets(p):
            weight, reps = st.get("weight"), st.get("reps")
            if not weight or not reps:
                continue
            point = session.setdefault(
                key,
                {"date": local_day(p.occurred_at, tz).isoformat(), "t": int(as_utc(p.occurred_at).timestamp() * 1000), "heaviest": 0.0, "oneRm": 0.0, "volume": 0.0},
            )
            point["heaviest"] = max(point["heaviest"], float(weight))
            point["oneRm"] = max(point["oneRm"], round(e1rm(float(weight), int(reps)), 1))
            point["volume"] += float(weight) * int(reps)
        for key, point in session.items():
            lifts[key].append(point)
    lifted = {
        e.key: e for e in db.session.scalars(select(Exercise).where(Exercise.key.in_(list(lifts.keys()))))
    } if lifts else {}
    lift_series = sorted(
        (
            {
                "exerciseId": key,
                "name": lifted[key].name if key in lifted else key,
                # A bodyweight move: the weights are what was added to it.
                "added": key in lifted and lifted[key].metric == "reps",
                "points": pts,
                "sessions": len(pts),
                "best": max(pt["heaviest"] for pt in pts),
            }
            for key, pts in lifts.items()
        ),
        key=lambda s: -s["sessions"],
    )

    calorie_series = []
    if is_self or user.privacy_value("calories"):
        for p in posts:
            data = p.data or {}
            if p.kind == "calories" and data.get("consumed") is not None and (is_self or data.get("shareNumber")):
                calorie_series.append({"date": local_day(p.occurred_at, tz).isoformat(), "consumed": data["consumed"], "target": data.get("target"), "burned": data.get("burned")})

    week_start, week_end = period_bounds("week", today)
    month_start, month_end = period_bounds("month", today)
    prev_week = (week_start - timedelta(days=7), week_start - timedelta(days=1))
    prev_month_end = month_start - timedelta(days=1)
    prev_month = (prev_month_end.replace(day=1), prev_month_end)

    others = not is_self
    reports = {
        "week": weekly_report(user, posts, week_start, week_end, others),
        "lastWeek": weekly_report(user, posts, *prev_week, shared_only=others),
        "month": weekly_report(user, posts, month_start, month_end, others),
        "lastMonth": weekly_report(user, posts, *prev_month, shared_only=others),
    }
    if not (is_self or user.privacy_value("calories")):
        for r in reports.values():
            r["avgCalories"] = None
            r["daysUnderTarget"] = None

    return {
        "userId": str(user.id),
        "today": today.isoformat(),
        "streak": streak(set(counts), today, rest),
        "totals": {k: sum(1 for p in posts if p.kind == k) for k in ACTIVITY_KINDS},
        "heatmap": heatmap,
        "weight": weight_series,
        "lifts": lift_series,
        "calories": calorie_series,
        "reports": reports,
        "loggedToday": counts.get(today, 0) > 0,
    }


def earned_for(user_id: int) -> list[dict[str, Any]]:
    rows = db.session.scalars(select(EarnedAchievement).where(EarnedAchievement.user_id == user_id).order_by(EarnedAchievement.earned_at)).all()
    return [
        {"achievementId": r.key, "userId": str(r.user_id), "earnedAt": as_utc(r.earned_at).date().isoformat()}
        for r in rows
        if r.key in ACHIEVEMENT_BY_ID
    ]


AWAY_DAYS = 3


def away_since(days: set[date], today: date, rest: set[date], joined: date) -> date | None:
    """The last active day of someone who has been quiet for three days or more, else None.
    Rest days don't count toward the three. Someone who never logged counts from the day they joined."""
    last = max((d for d in days if d <= today), default=joined)
    quiet = sum(1 for n in range(1, (today - last).days + 1) if last + timedelta(days=n) not in rest)
    return last if quiet >= AWAY_DAYS else None


def member_summary(user: User) -> dict[str, Any]:
    """Streak, today's check-in, and whether they've been quiet for a while, for the top of the feed.
    Says "away" without a number of days: rest days can be private, and counting would give them away."""
    counts = activity_counts(user)
    today = today_for(user)
    rest = rest_days(user.id)
    since = away_since(set(counts), today, rest, local_day(user.created_at, tz_for(user)))
    waves = db.session.scalars(select(Wave.sender_id).where(Wave.receiver_id == user.id, Wave.since == since).order_by(Wave.id)).all() if since else []
    return {
        "streak": streak(set(counts), today, rest)["current"],
        "checkedIn": counts.get(today, 0) > 0,
        "away": since is not None,
        "waves": [str(uid) for uid in waves],
    }


def wave_at(receiver: User, sender: User) -> bool:
    """Say hello to someone who has been quiet. False when they are back already. Waving again changes nothing."""
    from .notify import notify

    since = away_since(set(activity_counts(receiver)), today_for(receiver), rest_days(receiver.id), local_day(receiver.created_at, tz_for(receiver)))
    if since is None:
        return False
    known = select(Wave.id).where(Wave.receiver_id == receiver.id, Wave.sender_id == sender.id, Wave.since == since)
    if db.session.scalar(known) is None:
        db.session.add(Wave(receiver_id=receiver.id, sender_id=sender.id, since=since))
        notify(receiver, "wave", actor=sender, text="waved at you 👋", dedupe_key=f"wave:{sender.id}:{since.isoformat()}")
    return True


# ---------- The whole group ----------

GROUP_STEPS = {
    # kind: (first milestones, then one every ...)
    "activities": ((50, 100, 250, 500), 500),
    "miles": ((50, 100, 250, 500), 500),
    "weeks": ((1, 4, 8, 12, 26, 52), 26),
}


def _group_steps(kind: str, upto: float) -> list[int]:
    """Every milestone reached at `upto`, plus the next one."""
    first, every = GROUP_STEPS[kind]
    steps = list(first)
    while steps[-1] <= upto:
        steps.append(steps[-1] + every)
    return [s for s in steps if s <= upto] + [next(s for s in steps if s > upto)]


def group_progress() -> dict[str, Any]:
    """What everyone has done together: activities, miles, and weeks in which every member logged something.

    Only totals of things every member can already see on posts. It never says who did
    how much, or who is missing from a week.
    """
    users = {u.id: u for u in db.session.scalars(select(User))}
    zones = {u.id: tz_for(u) for u in users.values()}
    posts = db.session.scalars(select(Post).where(Post.kind.in_(ACTIVITY_KINDS)).order_by(Post.occurred_at, Post.id))
    reached: list[dict[str, Any]] = []
    totals: dict[str, float] = {"activities": 0, "miles": 0, "weeks": 0}

    def add(kind: str, amount: float, at: datetime) -> None:
        before = totals[kind]
        totals[kind] = before + amount
        reached.extend(
            {"id": f"{kind}:{step}", "kind": kind, "target": step, "at": int(as_utc(at).timestamp() * 1000)}
            for step in _group_steps(kind, totals[kind])[:-1]
            if step > before
        )

    # week (its Monday) -> member -> when they first logged something in it
    weeks: dict[date, dict[int, datetime]] = {}
    for post in posts:
        add("activities", 1, post.occurred_at)
        miles = sum(float(st.get("distance") or 0) for _key, st in workout_sets(post))
        if miles:
            add("miles", miles, post.occurred_at)
        day = local_day(post.occurred_at, zones[post.user_id])
        weeks.setdefault(day - timedelta(days=day.weekday()), {}).setdefault(post.user_id, post.occurred_at)
    for monday in sorted(weeks):
        there = [u.id for u in users.values() if u.active and local_day(u.created_at, zones[u.id]) <= monday]
        if len(there) > 1 and all(uid in weeks[monday] for uid in there):
            add("weeks", 1, max(as_utc(weeks[monday][uid]) for uid in there))
    return {
        "totals": [{"kind": kind, "value": round(value, 1), "next": _group_steps(kind, value)[-1]} for kind, value in totals.items()],
        "reached": sorted(reached, key=lambda r: (-r["at"], r["id"])),
    }


# Plans without a time are announced from this hour on. Cron runs all night, and nobody wants that push at midnight.
MORNING = 8


def daily_reminders(user: User) -> None:
    """Create today's reminder notifications lazily, when the user next loads them."""
    from .models import CalendarPlan
    from .notify import notify

    if not user.notify_value("reminders"):
        return
    tz = tz_for(user)
    now_local = utcnow().astimezone(tz)
    today = now_local.date()
    plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id)).all()
    for plan in plans:
        if now_local.hour >= MORNING and plan.kind != "rest" and not plan.start_time and plan_occurs(plan, today) and today.isoformat() not in (plan.done_days or []):
            notify(user, "plan", text=f"Planned today: {plan.title}", dedupe_key=f"plan:{plan.id}:{today.isoformat()}")
    timed_reminders(user, plans)
    hour = int(user.notify_value("reminder_hour") or 19)
    if now_local.hour >= hour:
        logged = any(local_day(p.occurred_at, tz) == today for p in user_posts(user.id))
        if not logged and today not in rest_days(user.id):
            notify(user, "reminder", text="You haven't logged anything today. A short walk or stretch counts.", dedupe_key=f"reminder:{today.isoformat()}")


# A plan with a time is announced when it starts. After this long, it's too late to be useful.
REMIND_FOR = timedelta(hours=3)


def timed_reminders(user: User, plans: Iterable[CalendarPlan] | None = None) -> None:
    """Announce plans whose start time has come. Safe to call as often as you like."""
    from .notify import notify

    if not user.notify_value("reminders"):
        return
    if plans is None:
        plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id, CalendarPlan.start_time.is_not(None))).all()
    now = utcnow().astimezone(tz_for(user)).replace(tzinfo=None)
    today = now.date()
    for plan in plans:
        if not plan.start_time or plan.kind == "rest" or not plan_occurs(plan, today) or today.isoformat() in (plan.done_days or []):
            continue
        starts = datetime.combine(today, time.fromisoformat(plan.start_time))
        if starts <= now < starts + REMIND_FOR:
            clock = starts.strftime("%I:%M %p").lstrip("0")
            notify(user, "plan", text=f"Time for {plan.title} ({clock})", dedupe_key=f"plan:{plan.id}:{today.isoformat()}:{plan.start_time}")


def remind_everyone() -> None:
    """One round of start-time reminders, for the loop in run.py."""
    owners = select(CalendarPlan.user_id).where(CalendarPlan.start_time.is_not(None))
    for user in db.session.scalars(select(User).where(User.active.is_(True), User.id.in_(owners))).all():
        timed_reminders(user)
    db.session.commit()


def upcoming(user: User, days: int = 7) -> list[dict[str, Any]]:
    """What's planned from today on: the next time each plan comes up, soonest first."""
    today = today_for(user)
    out = []
    for plan in db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id, CalendarPlan.kind != "rest").order_by(CalendarPlan.id)):
        done = set(plan.done_days or [])
        for i in range(days):
            day = today + timedelta(days=i)
            if plan_occurs(plan, day) and day.isoformat() not in done:
                out.append({
                    "planId": str(plan.id), "title": plan.title, "kind": plan.kind, "day": day.isoformat(), "startTime": plan.start_time,
                    "routineId": str(plan.routine_id) if plan.routine_id else None, "exercises": len(plan.items or []),
                })
                break
    return sorted(out, key=lambda p: (p["day"], p["startTime"] or "24", int(p["planId"])))


def mark_done(plan: CalendarPlan, day: date) -> None:
    """What this plan was for was logged on `day`."""
    if not plan_occurs(plan, day):
        if plan.repeat == "weekly":
            return  # done on another day of the week: the planned one stays open
        day = plan.start_day
    plan.done_days = sorted({*(plan.done_days or []), day.isoformat()})


FOOD_KEYS = ("calories", "protein", "carbs", "fat")


def food_days(user: User, days: int = 7) -> list[dict[str, Any]]:
    """What the member's meals add up to per day, oldest first, today last. For their eyes only."""
    tz = tz_for(user)
    today = today_for(user)
    out = {
        (today - timedelta(days=i)).isoformat(): {"meals": 0, "logged": None, **dict.fromkeys(FOOD_KEYS, 0.0)}
        for i in reversed(range(days))
    }
    for post in user_posts(user.id, ("meal", "calories")):
        row = out.get(local_day(post.occurred_at, tz).isoformat())
        if row is None:
            continue
        if post.kind == "calories":
            row["logged"] = post.data.get("consumed")
            continue
        row["meals"] += 1
        for item in post.data.get("items", []):
            for key in FOOD_KEYS:
                row[key] += item.get(key) or 0
    return [{"day": day, **{k: round(v, 1) if k in FOOD_KEYS else v for k, v in row.items()}} for day, row in out.items()]


def plan_occurs(plan: Any, day: date, skips: bool = True) -> bool:
    """Whether a plan falls on `day`. With `skips` off, days taken out of a weekly plan count too."""
    if day < plan.start_day:
        return False
    if plan.until_day and day > plan.until_day:
        return False
    if plan.repeat == "weekly":
        if skips and day.isoformat() in (plan.skip_days or []):
            return False
        return day.weekday() in (plan.weekdays or [plan.start_day.weekday()])
    return day == plan.start_day


def now_utc() -> datetime:
    return datetime.now(UTC)
