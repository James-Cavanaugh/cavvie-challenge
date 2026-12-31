"""Write the data behind the public preview (frontend/src/preview/data).

    python tools/export_preview.py

Everything comes from the fictional demo group in cavvie/demo.py, seeded into a
throwaway in-memory database. The real database is never opened, so nothing a
member wrote can end up in the public bundle.

Also writes the Flask app's own answers for that data to
frontend/src/preview/__tests__/expected.json, which the unit tests compare with
the browser version of the same rules.

Times are stored relative to the moment of the export so the group always looks
recent: see `recent()` and `past()` here and `rebase()` in frontend/src/preview/db.ts.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from cavvie import create_app  # noqa: E402
from cavvie.cli import seed_library  # noqa: E402
from cavvie.demo import CURATED_WINDOW, SEED_FILE, ZONE, seed_demo  # noqa: E402
from cavvie.extensions import db  # noqa: E402
from cavvie.models import (  # noqa: E402
    CalendarPlan,
    Comment,
    DailyMetric,
    EarnedAchievement,
    Exercise,
    Goal,
    GoalCheckin,
    Message,
    MessageReaction,
    Post,
    Reaction,
    Routine,
    SavedMeal,
    Stretch,
    User,
    as_utc,
    utcnow,
)
from cavvie.notify import MENTION_RE  # noqa: E402
from cavvie.planning import calendar_days  # noqa: E402
from cavvie.nutrition import fuel  # noqa: E402
from cavvie.progress import ACHIEVEMENTS, dashboard, food_days, group_progress, member_summary, upcoming  # noqa: E402
from cavvie.api.library import library_payload  # noqa: E402
from cavvie.api.users import visible_goals  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "preview"


def write(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} kB")


def main() -> None:
    app = create_app({
        "TESTING": True,
        "SECRET_KEY": "export-only",
        "SQLALCHEMY_DATABASE_URI": "sqlite://",
        "SQLALCHEMY_ENGINE_OPTIONS": {},
    })
    with app.app_context():
        db.create_all()
        seed_library()
        seed_demo("not-a-real-account")
        export()


def export() -> None:
    now = utcnow()
    today = now.astimezone(ZONE).date()

    def rows(model):
        return db.session.scalars(select(model).order_by(model.id)).all()

    def recent(value: datetime) -> int:
        """Hand-written items: minus the milliseconds before now."""
        return -max(1, round((now - as_utc(value)).total_seconds() * 1000))

    def past(value: datetime) -> int:
        """Generated history: days ago * 1440 + the minute of the day."""
        local = as_utc(value).astimezone(ZONE)
        return (today - local.date()).days * 1440 + local.hour * 60 + local.minute

    def ago(day: date | None) -> int | None:
        return None if day is None else (today - day).days

    reactions: dict[int, list] = {}
    for r in rows(Reaction):
        reactions.setdefault(r.post_id, []).append([r.user_id, r.emoji])

    message_reactions: dict[int, list] = {}
    for r in rows(MessageReaction):
        message_reactions.setdefault(r.message_id, []).append([r.user_id, r.emoji])

    def undated(value):
        """Hand-written text that names the month follows the calendar; see rebase()."""
        text = json.dumps(value, ensure_ascii=False).replace("in December", "in {month}").replace(", with 2 days to spare", "")
        return json.loads(text)

    users = rows(User)
    sam = users[0]
    posts = rows(Post)
    by_id = {p.id: p for p in posts}
    # seed_demo() adds the generated history first and the hand-written posts after it.
    written = {p.id for p in posts[-len(json.loads(SEED_FILE.read_text(encoding="utf-8"))["posts"]) :]}
    comments = rows(Comment)
    messages = rows(Message)

    def mentions_sam(text: str) -> bool:
        return sam.username in {m.lower() for m in MENTION_RE.findall(text or "")}

    # What Sam would have been told about over the last few days.
    notes: list[tuple[datetime, dict]] = []
    for c in comments:
        post = by_id[c.post_id]
        if c.user_id == sam.id or now - as_utc(c.created_at) > CURATED_WINDOW:
            continue
        if mentions_sam(c.body):
            notes.append((c.created_at, {"kind": "mention", "actorId": c.user_id, "postId": post.id, "text": f"mentioned you on “{post.title}”"}))
        elif post.user_id == sam.id:
            notes.append((c.created_at, {"kind": "comment", "actorId": c.user_id, "postId": post.id, "text": f"commented on “{post.title}”"}))
    for p in posts:
        if p.user_id != sam.id and mentions_sam(p.caption):
            notes.append((p.created_at, {"kind": "mention", "actorId": p.user_id, "postId": p.id, "text": f"mentioned you in “{p.title}”"}))
    for m in messages:
        if m.user_id != sam.id and mentions_sam(m.body):
            notes.append((m.created_at, {"kind": "mention", "actorId": m.user_id, "messageId": m.id, "text": "mentioned you in the group chat"}))
    notes.sort(key=lambda n: as_utc(n[0]))

    group = {
        "weekday": today.weekday(),
        "users": [
            {
                "id": u.id, "handle": u.username, "name": u.display_name, "relation": u.relation, "bio": u.bio, "focus": u.focus,
                "hue": u.hue, "joined": as_utc(u.created_at).date().isoformat(), "isAdmin": u.is_admin, "heightIn": u.height_in, "phone": u.phone,
                "calorieTarget": u.calorie_target, "nutrition": u.nutrition, "training": u.training,
                "privacy": {k: u.privacy_value(k) for k in ("calories", "height", "steps", "sleep", "rest_days", "water", "energy")},
            }
            for u in users
        ],
        "posts": [
            {
                "id": p.id, "userId": p.user_id, "kind": p.kind, "title": undated(p.title), "caption": p.caption, "data": undated(p.data), "photo": p.photo_key,
                "at": (recent if p.id in written else past)(p.occurred_at), "reactions": reactions.get(p.id, []),
            }
            for p in posts
        ],
        "comments": [{"id": c.id, "postId": c.post_id, "userId": c.user_id, "text": c.body, "at": recent(c.created_at)} for c in comments],
        "messages": [{"id": m.id, "userId": m.user_id, "text": m.body, "postId": m.post_id, "replyTo": m.reply_to_id, "reactions": message_reactions.get(m.id, []), "at": recent(m.created_at)} for m in messages],
        "notifications": [{"id": i + 1, **n, "at": recent(t), "read": now - as_utc(t) > timedelta(days=2)} for i, (t, n) in enumerate(notes)],
        "routines": [{"id": r.id, "userId": r.user_id, "name": r.name, "notes": r.notes, "items": r.items, "shared": r.shared} for r in rows(Routine)],
        "meals": [{"id": m.id, "userId": m.user_id, "name": m.name, "items": m.items, "shared": m.shared, "uses": m.use_count} for m in rows(SavedMeal)],
        "goals": [
            {
                "id": g.id, "userId": g.user_id, "title": g.title.replace(today.strftime("%B"), "{month}"), "kind": g.kind, "metric": g.metric,
                "exerciseId": g.exercise_key, "unit": g.unit, "startValue": g.start_value, "target": g.target_value, "threshold": g.threshold,
                "manual": g.manual_value, "period": g.period, "dueAgo": ago(g.due_date), "isPublic": g.is_public, "completedAt": recent(g.completed_at) if g.completed_at else None,
            }
            for g in rows(Goal)
        ],
        "checkins": [[c.goal_id, ago(c.day)] for c in rows(GoalCheckin)],
        "metrics": [
            {"userId": m.user_id, "ago": ago(m.day), "steps": m.steps, "sleepHours": m.sleep_hours, "waterGlasses": m.water_glasses, "energy": m.energy, "restDay": m.rest_day}
            for m in rows(DailyMetric)
        ],
        "plans": [
            {"id": p.id, "userId": p.user_id, "title": p.title, "kind": p.kind, "startAgo": ago(p.start_day), "repeat": p.repeat, "weekdays": p.weekdays or [], "startTime": p.start_time, "notes": p.notes, "hostPlanId": p.host_plan_id, "hostAgo": ago(p.host_day)}
            for p in rows(CalendarPlan)
        ],
        "earned": [{"userId": e.user_id, "key": e.key, "ago": ago(as_utc(e.earned_at).astimezone(ZONE).date())} for e in rows(EarnedAchievement)],
        "achievements": ACHIEVEMENTS,
    }
    write(OUT / "data" / "group.json", group)
    write(OUT / "data" / "library.json", library_payload())
    write(OUT / "data" / "howto.json", {
        "exercises": {e.key: e.instructions for e in rows(Exercise) if e.instructions},
        "stretches": {s.key: s.instructions for s in rows(Stretch) if s.instructions},
    })
    write(OUT / "__tests__" / "expected.json", {
        "now": round(now.timestamp() * 1000),
        "members": {str(u.id): member_summary(u) for u in users},
        "group": group_progress(),
        "goals": [g for u in users for g in visible_goals(u, sam)],
        "fuel": {str(u.id): fuel(u, today) for u in users},
        "food": food_days(sam),
        "upcoming": upcoming(sam),
        "calendar": calendar_days([sam], sam, today - timedelta(days=3), today + timedelta(days=30)),
        "groupCalendar": calendar_days(list(users), sam, today - timedelta(days=3), today + timedelta(days=30), group=True),
        "dashboards": {u.username: dashboard(u, sam) for u in users if u.username in ("sam", "marcus", "dee", "jess")},
    })


if __name__ == "__main__":
    main()
