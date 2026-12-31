from datetime import UTC, datetime, timedelta

from cavvie.extensions import db
from cavvie.models import Post, utcnow
from cavvie.progress import ACHIEVEMENTS


def lift(client, weight, *, days_ago=0, key="bench"):
    when = (datetime.now(UTC) - timedelta(days=days_ago)).isoformat()
    body = {"title": "Lift", "occurredAt": when, "data": {"type": "workout", "exercises": [{"exerciseId": key, "sets": [{"weight": weight, "reps": 5}]}]}}
    res = client.post("/api/posts", json=body)
    assert res.status_code == 201, res.get_json()
    return res.get_json()


def badges(client):
    return {e["achievementId"] for e in client.get("/api/me/achievements").get_json()["earned"]} if client.get("/api/me/achievements").status_code == 200 else None


def badge_names(celebrations):
    return [b["name"] for c in celebrations for b in c["data"].get("badges", [])]


def test_catalogue_leans_on_consistency():
    ids = [a["id"] for a in ACHIEVEMENTS]
    assert len(ids) == len(set(ids)) >= 25
    for wanted in ("first-workout", "bendy", "under-budget", "busy-week", "perfect-week", "streak-100"):
        assert wanted in ids


def test_every_personal_best_is_celebrated(sam):
    lift(sam, 135, days_ago=3)
    first = lift(sam, 145, days_ago=2)
    assert any(c["data"]["variant"] == "pr" and "145" in c["data"]["detail"] for c in first["celebrations"])
    same = lift(sam, 140, days_ago=1)
    assert not any(c["data"]["variant"] == "pr" for c in same["celebrations"])
    second = lift(sam, 155)
    assert any(c["data"]["variant"] == "pr" and "155" in c["data"]["detail"] for c in second["celebrations"])


def test_first_workout_and_three_day_streak(sam):
    first = lift(sam, 100, days_ago=2)
    assert {"First step", "First rep"} <= set(badge_names(first["celebrations"]))
    lift(sam, 100, days_ago=1)
    third = lift(sam, 100)
    assert "Three in a row" in badge_names(third["celebrations"])


def test_badges_minutes_apart_share_a_post(app, sam, rosa):
    def feed(client):
        return [p for p in client.get("/api/posts?type=milestone").get_json()["items"] if p["data"]["variant"] == "achievement"]

    first = next(c for c in lift(sam, 100)["celebrations"] if c["data"]["variant"] == "achievement")
    before = len(first["data"]["badges"])
    assert rosa.put(f"/api/posts/{first['id']}/reaction", json={"emoji": "🔥"}).status_code == 200
    stretch = {"title": "Stretch", "data": {"type": "stretch", "stretches": [{"stretchId": "pigeon", "holdSec": 30, "rounds": 1}]}}
    second = next(c for c in sam.post("/api/posts", json=stretch).get_json()["celebrations"] if c["data"]["variant"] == "achievement")
    assert second["id"] == first["id"]
    assert len(second["data"]["badges"]) == before + 1 and second["data"]["added"] == 1
    assert second["title"] == f"Earned {before + 1} badges"
    assert second["reactions"] == {"🔥": [second["reactions"]["🔥"][0]]}  # cheers stay on it
    # Someone else's badges get their own post.
    lift(rosa, 50)
    assert len(feed(sam)) == 2

    # Later than five minutes: a new post.
    with app.app_context():
        post = db.session.get(Post, int(first["id"]))
        post.occurred_at = utcnow() - timedelta(minutes=6)
        db.session.commit()
    meal = {"title": "Lunch", "data": {"type": "meal", "mealType": "lunch", "items": [{"name": "Apple", "calories": 95}]}}
    third = next(c for c in sam.post("/api/posts", json=meal).get_json()["celebrations"] if c["data"]["variant"] == "achievement")
    assert third["id"] != first["id"]
    assert len(feed(sam)) == 3


def test_goal_badge_joins_the_recent_post(sam):
    lift(sam, 100)
    goal = {"title": "Lift once", "kind": "recurring", "metric": "workouts", "targetValue": 1, "period": "week", "isPublic": True}
    res = sam.post("/api/goals", json=goal)
    assert res.status_code == 201, res.get_json()
    stack = [c for c in res.get_json()["celebrations"] if c["data"]["variant"] == "achievement"]
    assert len(stack) == 1 and stack[0]["data"]["added"] == 1 and len(stack[0]["data"]["badges"]) > 1


def test_many_badges_at_once_make_one_post(sam):
    # A back-filled week: workout, stretch, weigh-in and meal all on day one.
    when = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    sam.post("/api/posts", json={"title": "Stretch", "occurredAt": when, "data": {"type": "stretch", "stretches": [{"stretchId": "pigeon", "holdSec": 30, "rounds": 1}]}})
    sam.post("/api/posts", json={"title": "Weigh-in", "occurredAt": when, "data": {"type": "weight", "value": 200, "shareNumber": True}})
    sam.post("/api/posts", json={"title": "Lunch", "occurredAt": when, "data": {"type": "meal", "mealType": "lunch", "items": [{"name": "Apple", "calories": 95}]}})
    res = lift(sam, 100)
    headlines = [c["data"]["headline"] for c in res["celebrations"] if c["data"]["variant"] == "achievement"]
    assert len(headlines) == 1  # first rep + all-rounder, not a wall of posts


def test_planned_rest_day_keeps_the_streak(sam):
    today = datetime.now(UTC).date()
    lift(sam, 100, days_ago=2)
    plan = {"title": "Rest", "kind": "rest", "startDay": (today - timedelta(days=1)).isoformat()}
    assert sam.post("/api/plans", json=plan).status_code == 201
    lift(sam, 100)
    dash = sam.get("/api/users/sam/dashboard").get_json()
    assert dash["streak"]["current"] == 2  # two active days, bridged by the planned rest day
