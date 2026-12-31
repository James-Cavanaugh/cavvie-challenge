"""Demo group: the fictional Delgado/Becker family and friends, with ~4 months of history.

Recent, hand-written posts and chat come from demo_seed.json (exported from the
original prototype); older history is generated with a fixed random seed so every
demo database looks the same. Achievements are awarded silently with past dates
so the feed isn't flooded with celebrations.
"""

from __future__ import annotations

import json
import random
import secrets
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select

from .cli import make_invite
from .extensions import db
from .models import (
    CalendarPlan,
    Comment,
    DailyMetric,
    EarnedAchievement,
    Goal,
    GoalCheckin,
    Message,
    MessageReaction,
    Notification,
    Post,
    Reaction,
    Routine,
    SavedMeal,
    User,
    utcnow,
)
from .library_seed import DEFAULT_FOODS, macros_of
from .progress import evaluate
from .security import hash_password

SEED_FILE = Path(__file__).with_name("demo_seed.json")
HISTORY_DAYS = 120
CURATED_WINDOW = timedelta(days=3, hours=6)  # generated history stops here; curated posts lead the feed

TIMEZONE = "America/Chicago"
ZONE = ZoneInfo(TIMEZONE)


def _at(now: datetime, days_ago: int, hour: int, minute: int = 0) -> datetime:
    """A wall-clock time in the demo time zone, as UTC."""
    local = (now.astimezone(ZONE) - timedelta(days=days_ago)).replace(hour=hour, minute=minute, second=0, microsecond=0)
    return local.astimezone(UTC)


def _sets(weight: float | None, reps: int, count: int, warmup: float | None = None) -> list[dict]:
    out = []
    if warmup:
        out.append({"id": "w", "kind": "warmup", "weight": warmup, "reps": 8, "done": True})
    for i in range(count):
        out.append({"id": f"s{i}", "kind": "normal", "weight": weight, "reps": reps, "done": True})
    return out


def _today() -> date:
    return utcnow().astimezone(ZONE).date()


def _round5(value: float) -> float:
    return float(round(value / 5) * 5)


def _workout(name: str, minutes: int, entries: list[tuple[str, list[dict]]]) -> dict:
    return {
        "type": "workout",
        "name": name,
        "durationMin": minutes,
        "exercises": [{"id": f"e{i}", "exerciseId": key, "note": "", "sets": sets} for i, (key, sets) in enumerate(entries)],
    }


def _cardio(key: str, minutes: float, miles: float | None) -> list[dict]:
    return [{"id": "s0", "kind": "normal", "weight": None, "reps": None, "minutes": round(minutes), "distance": miles, "done": True}]


STRETCH_SETS = {
    "rosa": ["neck-tilt", "cat-cow", "hamstring-fold", "hip-flexor", "child-pose"],
    "priya": ["quad-pull", "calf-wall", "seated-ham", "glute-figure4", "down-dog"],
    "sam": ["doorway-chest", "cross-shoulder", "hip-flexor", "pigeon"],
    "jess": ["cat-cow", "spinal-twist", "butterfly", "cobra"],
}

MEALS = [
    ("breakfast", [("Oatmeal", 150, "1 cup cooked"), ("Banana", 105, "1 medium"), ("Coffee with milk", 40, "12 oz")]),
    ("breakfast", [("Egg, large", 144, "2"), ("Whole wheat toast", 160, "2 slices")]),
    ("lunch", [("Chicken breast", 280, "6 oz"), ("White rice", 205, "1 cup"), ("Broccoli", 55, "1 cup")]),
    ("lunch", [("Tortilla", 140, "1 large"), ("Ground beef, 90% lean", 300, "6 oz"), ("Cheddar cheese", 115, "1 oz")]),
    ("dinner", [("Salmon fillet", 350, "6 oz"), ("Sweet potato", 115, "1 medium"), ("Mixed salad", 50, "2 cups")]),
    ("dinner", [("Pasta", 440, "2 cups cooked"), ("Mixed salad", 50, "2 cups"), ("Olive oil", 120, "1 tbsp")]),
    ("snack", [("Greek yogurt", 130, "170 g"), ("Almonds", 165, "1 oz")]),
    ("snack", [("Apple", 95, "1 medium"), ("Peanut butter", 190, "2 tbsp")]),
]


def _with_macros(item: dict) -> dict:
    """Macros for the default foods, scaled to the portion's calories."""
    usual = next((f["calories"] for f in DEFAULT_FOODS if f["name"] == item["name"]), 0)
    return {**item, **macros_of(item["name"], item["calories"] / usual if usual else 1)}


def _meal(rng: random.Random, meal_type: str | None = None) -> dict:
    choices = [m for m in MEALS if meal_type is None or m[0] == meal_type]
    kind, items = rng.choice(choices)
    return {
        "type": "meal",
        "mealType": kind,
        "items": [_with_macros({"id": f"i{i}", "name": n, "calories": c, "amount": a}) for i, (n, c, a) in enumerate(items)],
    }


def _stretch(who: str, rng: random.Random) -> dict:
    keys = STRETCH_SETS[who]
    picked = rng.sample(keys, k=min(len(keys), rng.randint(3, len(keys))))
    return {
        "type": "stretch",
        "feel": rng.choice(["tight", "okay", "loose", "okay"]),
        "stretches": [{"stretchId": k, "holdSec": 30, "rounds": 2} for k in picked],
    }


def _history(handle: str, start_days_ago: int, rng: random.Random) -> list[tuple[int, int, str, str, dict]]:
    """(days_ago, hour, kind, title, data) for one person's generated history."""
    out: list[tuple[int, int, str, str, dict]] = []
    span = start_days_ago - 4

    def progress(day: int, lo: float, hi: float) -> float:
        # Linear progress from lo (oldest) to hi (most recent), plus a little noise.
        t = 1 - (day - 4) / max(1, span)
        return lo + (hi - lo) * t

    for day in range(start_days_ago, 3, -1):
        weekday = (_today() - timedelta(days=day)).weekday()
        if handle == "sam":
            if weekday in (0, 2, 4, 5) and rng.random() < 0.85:
                bench = _round5(progress(day, 165, 190))
                squat = _round5(progress(day, 205, 245))
                dl = _round5(progress(day, 245, 295))
                plan = [
                    ("Push day", [("bench", _sets(bench, 6, 3, warmup=135)), ("incline-db", _sets(_round5(bench * 0.3), 10, 3)), ("ohp", _sets(_round5(bench * 0.55), 8, 3)), ("pushdown", _sets(50, 12, 3))]),
                    ("Pull day", [("deadlift", _sets(dl, 5, 3, warmup=185)), ("lat-pull", _sets(_round5(dl * 0.45), 10, 3)), ("row", _sets(_round5(dl * 0.5), 8, 3)), ("curl", _sets(30, 10, 3))]),
                    ("Leg day", [("squat", _sets(squat, 5, 3, warmup=135)), ("rdl", _sets(_round5(squat * 0.7), 8, 3)), ("leg-press", _sets(_round5(squat * 1.6), 10, 3)), ("calf-raise", _sets(120, 12, 3))]),
                ][(day // 2) % 3]
                out.append((day, 6, "workout", plan[0], _workout(plan[0], rng.randint(52, 70), plan[1])))
            if weekday == 6:
                out.append((day, 7, "weight", "Weigh-in", {"type": "weight", "value": round(progress(day, 228.0, 212.4) + rng.uniform(-0.6, 0.6), 1), "shareNumber": True}))
            if rng.random() < 0.3:
                out.append((day, 21, "stretch", "Evening stretch", _stretch("sam", rng)))
            if rng.random() < 0.25:
                out.append((day, 8, "meal", "Breakfast", _meal(rng, "breakfast")))
        elif handle == "rosa":
            if rng.random() < 0.8:
                miles = round(rng.uniform(1.4, 2.6), 1)
                out.append((day, 7, "workout", "Morning walk with Biscuit", _workout("Morning walk with Biscuit", round(miles * 19), [("walk", _cardio("walk", miles * 19, miles))])))
            if weekday in (0, 1, 3, 4, 5) and rng.random() < 0.85:
                out.append((day, 6, "stretch", "Morning wake-up", _stretch("rosa", rng)))
            if rng.random() < 0.15:
                out.append((day, 18, "meal", "Dinner", _meal(rng, "dinner")))
        elif handle == "marcus":
            if weekday in (0, 1, 3, 4, 5) and rng.random() < 0.9:
                squat = _round5(progress(day, 285, 310))
                plan = [
                    ("Leg day", [("squat", _sets(squat, 5, 4, warmup=185)), ("rdl", _sets(_round5(squat * 0.75), 8, 3)), ("leg-curl", _sets(90, 12, 3))]),
                    ("Upper", [("bench", _sets(_round5(squat * 0.72), 5, 4)), ("pullup", _sets(None, 10, 3)), ("ohp", _sets(_round5(squat * 0.45), 6, 3))]),
                ][day % 2]
                out.append((day, 17, "workout", plan[0], _workout(plan[0], rng.randint(60, 80), plan[1])))
            if weekday == 0:
                out.append((day, 7, "weight", "Weigh-in", {"type": "weight", "value": round(progress(day, 192, 196) + rng.uniform(-0.8, 0.8), 1), "shareNumber": True}))
            if rng.random() < 0.3:
                out.append((day, 18, "calories", "Daily calories", {"type": "calories", "consumed": rng.randint(2700, 3300), "target": 3000, "burned": rng.randint(400, 700), "shareNumber": True}))
        elif handle == "priya":
            if weekday in (1, 3, 5, 6) and rng.random() < 0.9:
                miles = round(rng.uniform(3.1, 4.5) if weekday != 6 else progress(day, 7, 10), 1)
                pace = rng.uniform(9.2, 10.1)
                out.append((day, 18, "workout", "Long run" if weekday == 6 else "Easy run", _workout("Long run" if weekday == 6 else "Easy run", round(miles * pace), [("run", _cardio("run", miles * pace, miles))])))
                if rng.random() < 0.6:
                    out.append((day, 19, "stretch", "After-run stretch", _stretch("priya", rng)))
            if weekday in (0, 2) and rng.random() < 0.7:
                out.append((day, 7, "workout", "Yoga flow", _workout("Yoga flow", 40, [("yoga", [{"id": "s0", "kind": "normal", "weight": None, "reps": None, "minutes": 40, "done": True}])])))
        elif handle == "tom":
            if weekday in (1, 4) and rng.random() < 0.85:
                out.append((day, 18, "workout", "Beginner full body", _workout("Beginner full body", rng.randint(32, 42), [("goblet", _sets(_round5(progress(day, 25, 45)), 10, 3)), ("pushup", _sets(None, int(progress(day, 5, 12)), 3)), ("lat-pull", _sets(_round5(progress(day, 60, 90)), 10, 3)), ("plank", [{"id": "s0", "kind": "normal", "weight": None, "reps": None, "minutes": 1, "done": True}])])))
            if rng.random() < 0.45:
                miles = round(rng.uniform(0.8, 1.8), 1)
                out.append((day, 12, "workout", "Lunch walk", _workout("Lunch walk", round(miles * 21), [("walk", _cardio("walk", miles * 21, miles))])))
            if weekday in (0, 3):
                out.append((day, 7, "weight", "Weigh-in", {"type": "weight", "value": round(progress(day, 258.6, 249.2) + rng.uniform(-0.7, 0.7), 1), "shareNumber": True}))
        elif handle == "jess":
            for meal_type, hour in (("breakfast", 8), ("lunch", 12), ("dinner", 19)):
                if rng.random() < 0.45:
                    out.append((day, hour, "meal", meal_type.capitalize(), _meal(rng, meal_type)))
            if rng.random() < 0.5:
                out.append((day, 21, "calories", "Daily calories", {"type": "calories", "consumed": rng.randint(1650, 2050), "target": 1900, "burned": rng.randint(150, 400), "shareNumber": True}))
            if weekday in (1, 3) and rng.random() < 0.8:
                out.append((day, 18, "workout", "Pilates", _workout("Pilates", 50, [("yoga", [{"id": "s0", "kind": "normal", "weight": None, "reps": None, "minutes": 50, "done": True}])])))
            if weekday == 6 and rng.random() < 0.7:
                out.append((day, 20, "stretch", "Sunday reset", _stretch("jess", rng)))
        elif handle == "kenji":
            if weekday in (0, 1, 3, 5) and rng.random() < 0.9:
                dl = _round5(progress(day, 405, 450))
                plan = [
                    ("Deadlift day", [("deadlift", _sets(dl, 3, 3, warmup=315)), ("row", _sets(_round5(dl * 0.5), 8, 3)), ("hip-thrust", _sets(_round5(dl * 0.6), 8, 3))]),
                    ("Squat day", [("squat", _sets(_round5(dl * 0.8), 3, 4, warmup=225)), ("leg-press", _sets(_round5(dl * 1.2), 8, 3))]),
                    ("Bench day", [("bench", _sets(_round5(dl * 0.62), 3, 4, warmup=185)), ("dip", _sets(None, 10, 3)), ("face-pull", _sets(40, 15, 3))]),
                ][day % 3]
                out.append((day, 19, "workout", plan[0], _workout(plan[0], rng.randint(70, 90), plan[1])))
            if weekday == 0:
                out.append((day, 8, "weight", "Weigh-in", {"type": "weight", "value": round(198 + rng.uniform(-1, 1), 1), "shareNumber": True}))
        elif handle == "dee":
            if weekday in (0, 2, 5) and rng.random() < 0.8:
                out.append((day, 18, "workout", "Spin class", _workout("Spin class", 45, [("bike", [{"id": "s0", "kind": "normal", "weight": None, "reps": None, "minutes": 45, "done": True}])])))
            if weekday == 5:
                out.append((day, 8, "weight", "Weigh-in", {"type": "weight", "value": round(progress(day, 188.0, 182.2) + rng.uniform(-0.6, 0.6), 1), "shareNumber": True}))
            if rng.random() < 0.2:
                out.append((day, 12, "meal", "Lunch", _meal(rng, "lunch")))
    return out


def _goal_rows(ids: dict[str, int], today: date) -> list[Goal]:
    def g(handle: str, **kw: Any) -> Goal:
        return Goal(user_id=ids[handle], is_public=True, **kw)

    return [
        g("sam", title="Lose 25 lb", kind="target", metric="weight", unit="lb", start_value=228, target_value=203, due_date=date(2027, 3, 31)),
        g("sam", title="Work out 4× a week", kind="recurring", metric="workouts", unit="workouts", target_value=4, period="week"),
        g("sam", title="Bench 225", kind="target", metric="lift", exercise_key="bench", unit="lb", start_value=165, target_value=225, due_date=date(2027, 6, 30)),
        g("sam", title="Stretch 10 minutes a day", kind="habit", metric="checkin", unit="days", target_value=7, period="week"),
        g("rosa", title=f"Walk 60 miles in {today.strftime('%B')}", kind="recurring", metric="distance", unit="miles", target_value=60, period="month"),
        g("rosa", title="Stretch 5× a week", kind="recurring", metric="stretches", unit="sessions", target_value=5, period="week"),
        g("marcus", title="Squat 335", kind="target", metric="lift", exercise_key="squat", unit="lb", start_value=285, target_value=335),
        g("priya", title="Run 20 miles a week", kind="recurring", metric="distance", unit="miles", target_value=20, period="week"),
        g("tom", title="Lose 30 lb", kind="target", metric="weight", unit="lb", start_value=258.6, target_value=228.6),
        g("tom", title="8,000 steps, 5 days a week", kind="recurring", metric="steps", unit="days", threshold=8000, target_value=5, period="week"),
        g("jess", title="Meal prep every Sunday", kind="habit", metric="checkin", unit="Sundays", target_value=4, period="month"),
        g("kenji", title="Deadlift 500", kind="target", metric="lift", exercise_key="deadlift", unit="lb", start_value=405, target_value=500, due_date=date(2027, 12, 31)),
        g("dee", title="Spin 3× a week", kind="recurring", metric="workouts", unit="classes", target_value=3, period="week"),
    ]


# What the first two would have filled in: one cutting with macros on, one bulking.
NUTRITION: dict[str, dict[str, Any]] = {
    "sam": {"sex": "male", "birthYear": 1984, "activity": "light", "adjust": -500, "macros": True, "split": "protein"},
    "marcus": {"sex": "male", "birthYear": 1996, "activity": "active", "adjust": 250},
}


def seed_demo(password: str | None = None) -> dict[str, Any]:
    seed = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    password = password or secrets.token_urlsafe(9)
    rng = random.Random(7)
    now = utcnow()
    today = _today()
    pw_hash = hash_password(password)

    ids: dict[str, int] = {}
    users: dict[str, User] = {}
    for i, raw in enumerate(seed["users"]):
        joined = datetime.fromisoformat(raw["joined"]).replace(tzinfo=now.tzinfo)
        user = User(
            username=raw["handle"],
            display_name=raw["name"],
            password_hash=pw_hash,
            is_admin=i == 0,
            bio=raw["bio"],
            relation=raw["relation"],
            focus=raw["focus"],
            hue=raw["hue"],
            height_in=raw.get("heightIn"),
            phone=f"+1312555{100 + i:04d}",  # 555-01xx: reserved for fiction
            timezone=TIMEZONE,
            setup_done=True,
            nutrition=NUTRITION.get(raw["handle"]),
            calorie_target={"jess": 1900, "marcus": 3000}.get(raw["handle"], 2100),
            privacy={k: v == "public" for k, v in raw["privacy"].items() if k != "weight"}
            | {"steps": True, "sleep": True, "rest_days": True},
            created_at=min(joined, now - timedelta(days=HISTORY_DAYS + 5)),
        )
        db.session.add(user)
        db.session.flush()
        ids[raw["id"]] = user.id
        users[raw["id"]] = user

    # Generated history
    starts = {"sam": 120, "rosa": 118, "marcus": 115, "priya": 110, "tom": 88, "jess": 88, "kenji": 80, "dee": 70}
    count = 0
    for handle, start in starts.items():
        for days_ago, hour, kind, title, data in _history(handle, start, rng):
            when = _at(now, days_ago, hour, rng.randint(0, 50))
            db.session.add(Post(user_id=ids[handle], kind=kind, title=title, caption="", data=data, occurred_at=when, created_at=when, search_text=title.lower()))
            count += 1
    db.session.flush()

    # Weight change on generated weigh-ins
    for handle in starts:
        prev = None
        for post in db.session.scalars(select(Post).where(Post.user_id == ids[handle], Post.kind == "weight").order_by(Post.occurred_at)):
            value = post.data["value"]
            post.data = {**post.data, "change": round(value - prev, 1) if prev is not None else None}
            prev = value

    # Curated recent posts, with their reactions and comments
    post_ids: dict[str, int] = {}
    for raw in seed["posts"]:
        when = now - timedelta(milliseconds=raw["ago"])
        data = raw["data"]
        if data["type"] == "weight":
            data["shareNumber"] = True
        if data["type"] == "meal":
            data["items"] = [_with_macros(i) for i in data["items"]]
        if data["type"] == "workout":
            for entry in data["exercises"]:
                for st in entry["sets"]:
                    st.setdefault("kind", "normal")
        post = Post(
            user_id=ids[raw["userId"]],
            kind=raw["kind"],
            title=raw["title"],
            caption=raw.get("caption") or "",
            data=data,
            photo_key=raw.get("photo") if str(raw.get("photo") or "").startswith("art:") else None,
            occurred_at=when,
            created_at=when,
            search_text=" ".join([raw["title"], raw.get("caption") or ""]).lower(),
        )
        db.session.add(post)
        db.session.flush()
        post_ids[raw["id"]] = post.id
        for emoji, who in raw["reactions"].items():
            for handle in who:
                db.session.add(Reaction(post_id=post.id, user_id=ids[handle], emoji=emoji, created_at=when + timedelta(minutes=rng.randint(5, 90))))
        for c in raw["comments"]:
            db.session.add(Comment(post_id=post.id, user_id=ids[c["userId"]], body=c["text"], created_at=now - timedelta(milliseconds=c["ago"])))
        count += 1

    # Light reactions on generated history so it doesn't look ignored
    handles = list(starts)
    for post in db.session.scalars(select(Post).where(Post.id.not_in(list(post_ids.values()) or [0]))):
        for handle in rng.sample(handles, k=rng.randint(0, 3)):
            if ids[handle] != post.user_id:
                db.session.add(Reaction(post_id=post.id, user_id=ids[handle], emoji=rng.choice(["🔥", "💪", "👏", "❤️"])))

    message_ids: dict[str, int] = {}
    for raw in seed["messages"]:
        message = Message(
            user_id=ids[raw["userId"]], body=raw["text"], post_id=post_ids.get(raw.get("postRef") or ""),
            reply_to_id=message_ids.get(raw.get("replyTo") or ""), created_at=now - timedelta(milliseconds=raw["ago"]),
        )
        db.session.add(message)
        db.session.flush()
        message_ids[raw["id"]] = message.id
        for emoji, who in raw.get("reactions", {}).items():
            db.session.add_all(MessageReaction(message_id=message.id, user_id=ids[handle], emoji=emoji) for handle in who)

    for raw in seed["routines"]:
        db.session.add(
            Routine(
                user_id=ids[raw["ownerId"]],
                name=raw["name"],
                items=[{"exerciseId": key, "sets": 3, "reps": 8, "weight": None} for key in raw["exerciseIds"]],
                shared=raw["shared"],
            )
        )
    for raw in seed["savedMeals"]:
        db.session.add(SavedMeal(user_id=ids["sam"], name=raw["name"], items=[_with_macros(i) for i in raw["items"]], shared=True))

    # Daily metrics: steps, sleep, rest days
    for days_ago in range(0, 60):
        day = today - timedelta(days=days_ago)
        for handle, steps, sleep in (("sam", 7400, 6.9), ("rosa", 9800, None), ("priya", 11200, 7.8), ("tom", 6200, None), ("marcus", None, 7.6)):
            db.session.add(
                DailyMetric(
                    user_id=ids[handle],
                    day=day,
                    steps=int(rng.gauss(steps, steps * 0.18)) if steps else None,
                    sleep_hours=round(rng.gauss(sleep, 0.6), 1) if sleep else None,
                    rest_day=handle in ("sam", "marcus") and day.weekday() == 6,
                )
            )

    goals = _goal_rows(ids, today)
    db.session.add_all(goals)
    db.session.flush()
    for goal in goals:
        if goal.kind == "habit":
            for days_ago in range(0, 40):
                day = today - timedelta(days=days_ago)
                if (goal.unit == "Sundays" and day.weekday() == 6) or (goal.unit == "days" and rng.random() < 0.6):
                    db.session.add(GoalCheckin(goal_id=goal.id, day=day))

    monday = today - timedelta(days=today.weekday())
    db.session.add_all(
        [
            CalendarPlan(user_id=ids["sam"], title="Push day", kind="workout", start_day=monday - timedelta(days=28), start_time="17:30", repeat="weekly", weekdays=[0]),
            CalendarPlan(user_id=ids["sam"], title="Pull day", kind="workout", start_day=monday - timedelta(days=28), repeat="weekly", weekdays=[2]),
            CalendarPlan(user_id=ids["sam"], title="Leg day", kind="workout", start_day=monday - timedelta(days=28), repeat="weekly", weekdays=[4]),
            CalendarPlan(user_id=ids["sam"], title="Rest", kind="rest", start_day=monday - timedelta(days=28), repeat="weekly", weekdays=[6]),
            CalendarPlan(user_id=ids["sam"], title="Hike with everyone", kind="cardio", start_day=monday + timedelta(days=5), notes="Trailhead at 8"),
            CalendarPlan(user_id=ids["rosa"], title="Morning walk", kind="cardio", start_day=monday - timedelta(days=28), repeat="weekly", weekdays=[0, 1, 2, 3, 4, 5, 6]),
            CalendarPlan(user_id=ids["priya"], title="Evening yoga", kind="stretch", start_day=monday - timedelta(days=28), start_time="19:00", repeat="weekly", weekdays=[1, 3]),
        ]
    )
    db.session.flush()
    # Plans people do together: the host's, and a copy on the calendar of whoever joined.
    hike = db.session.scalar(select(CalendarPlan).where(CalendarPlan.title == "Hike with everyone"))
    track = CalendarPlan(user_id=ids["marcus"], title="Track intervals", kind="cardio", start_day=today + timedelta(days=2), start_time="06:30", notes="Meet at the school track")
    db.session.add(track)
    db.session.flush()
    for host, guests in ((hike, ("tom", "rosa")), (track, ("rosa",))):
        for handle in guests:
            db.session.add(
                CalendarPlan(
                    user_id=ids[handle], title=host.title, kind=host.kind, start_day=host.start_day, start_time=host.start_time, notes=host.notes,
                    host_plan_id=host.id, host_day=host.start_day,
                )
            )
    db.session.flush()

    # Award achievements silently: drop the celebration posts and notifications evaluate() makes.
    for handle in starts:
        evaluate(users[handle])
    db.session.flush()
    milestone_ids = set(post_ids.values())
    db.session.execute(delete(Notification))
    for post in db.session.scalars(select(Post).where(Post.kind == "milestone", Post.id.not_in(list(milestone_ids)))):
        db.session.delete(post)
    for earned in db.session.scalars(select(EarnedAchievement)):
        earned.earned_at = now - timedelta(days=rng.randint(4, 60))
    for goal in goals:
        if goal.completed_at is not None:
            goal.completed_at = now - timedelta(days=rng.randint(2, 20))

    invite = make_invite(label="Demo spare", max_uses=5, days=30)
    db.session.commit()
    return {
        "users": len(users),
        "posts": db.session.scalar(select(func.count(Post.id))),
        "handles": [raw["handle"] for raw in seed["users"][1:]],
        "password": password,
        "invite": invite,
    }
