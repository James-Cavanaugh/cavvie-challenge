from datetime import UTC, datetime, timedelta

from cavvie.progress import ACHIEVEMENTS


def lift(client, weight, *, days_ago=0, key="bench"):
    when = (datetime.now(UTC) - timedelta(days=days_ago)).isoformat()
    body = {"title": "Lift", "occurredAt": when, "data": {"type": "workout", "exercises": [{"exerciseId": key, "sets": [{"weight": weight, "reps": 5}]}]}}
    res = client.post("/api/posts", json=body)
    assert res.status_code == 201, res.get_json()
    return res.get_json()


def badges(client):
    return {e["achievementId"] for e in client.get("/api/me/achievements").get_json()["earned"]} if client.get("/api/me/achievements").status_code == 200 else None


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
    names = {c["data"]["headline"] for c in first["celebrations"]}
    assert {"First step", "First rep"} <= names
    lift(sam, 100, days_ago=1)
    third = lift(sam, 100)
    assert any(c["data"]["headline"] == "Three in a row" for c in third["celebrations"])


def test_many_badges_at_once_make_one_post(sam):
    # A back-filled week: workout, stretch, weigh-in and meal all on day one.
    when = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    sam.post("/api/posts", json={"title": "Stretch", "occurredAt": when, "data": {"type": "stretch", "stretches": [{"stretchId": "pigeon", "holdSec": 30, "rounds": 1}]}})
    sam.post("/api/posts", json={"title": "Weigh-in", "occurredAt": when, "data": {"type": "weight", "value": 200, "shareNumber": True}})
    sam.post("/api/posts", json={"title": "Lunch", "occurredAt": when, "data": {"type": "meal", "mealType": "lunch", "items": [{"name": "Apple", "calories": 95}]}})
    res = lift(sam, 100)
    headlines = [c["data"]["headline"] for c in res["celebrations"] if c["data"]["variant"] == "achievement"]
    assert len(headlines) <= 2  # first rep + all-rounder, not a wall of posts


def test_planned_rest_day_keeps_the_streak(sam):
    today = datetime.now(UTC).date()
    lift(sam, 100, days_ago=2)
    plan = {"title": "Rest", "kind": "rest", "startDay": (today - timedelta(days=1)).isoformat()}
    assert sam.post("/api/plans", json=plan).status_code == 201
    lift(sam, 100)
    dash = sam.get("/api/users/sam/dashboard").get_json()
    assert dash["streak"]["current"] == 2  # two active days, bridged by the planned rest day
