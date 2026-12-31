from sqlalchemy import func, select

from cavvie.cli import seed_library
from cavvie.extensions import db
from cavvie.library_seed import DEFAULT_FOODS, STRETCH_ROUTINES, all_exercises, all_stretches
from cavvie.models import Exercise, FoodItem, Stretch


def test_library_is_big_and_common_items_come_first(sam):
    lib = sam.get("/api/library").get_json()
    assert len(lib["exercises"]) >= 800
    assert len(lib["stretches"]) >= 140
    assert len(lib["foods"]) >= 250
    assert len(lib["stretchRoutines"]) >= 10
    assert lib["exercises"][0]["common"] is True
    first_rare = next(i for i, e in enumerate(lib["exercises"]) if not e["common"])
    assert all(not e["common"] for e in lib["exercises"][first_rare:])
    # The list payload leaves instructions out; they come from the detail endpoint.
    assert "instructions" not in lib["exercises"][0]
    assert {c["id"] for c in lib["foodCategories"]} >= {f["category"] for f in lib["foods"]}


def test_every_default_item_is_complete():
    for ex in all_exercises():
        assert ex["name"] and ex["primary"] and ex["equipment"] and ex["category"] and ex["metric"], ex["key"]
        assert not set(ex["primary"]) & set(ex["secondary"]), ex["key"]
    stretch_keys = {s["key"] for s in all_stretches()}
    for routine in STRETCH_ROUTINES:
        missing = [k for k in routine["stretchKeys"] if k not in stretch_keys]
        assert not missing, (routine["id"], missing)
    assert len({f["name"].lower() for f in DEFAULT_FOODS}) == len(DEFAULT_FOODS)


def test_exercise_detail_has_instructions(sam):
    bench = sam.get("/api/exercises/bench").get_json()
    assert bench["name"] == "Bench press"
    assert bench["level"] == "beginner" and len(bench["instructions"]) >= 3
    assert sam.get("/api/stretches/pigeon").get_json()["instructions"]
    assert sam.get("/api/exercises/no-such-thing").status_code == 404


def test_seed_is_idempotent_and_keeps_custom_items(app, sam):
    sam.post("/api/exercises", json={"name": "Garage sled pull", "primary": ["quads"], "equipment": "other", "metric": "duration", "category": "cardio"})
    with app.app_context():
        before = db.session.scalar(select(func.count()).select_from(Exercise))
        assert seed_library() == {"exercises": 0, "stretches": 0, "foods": 0}
        assert db.session.scalar(select(func.count()).select_from(Exercise)) == before
        assert db.session.scalar(select(Exercise).where(Exercise.name == "Garage sled pull")).is_default is False
        assert db.session.scalar(select(func.count()).select_from(Stretch)) >= 140
        assert db.session.scalar(select(func.count()).select_from(FoodItem)) >= 250


def test_recent_exercises_ranks_by_use(sam):
    def workout(*keys):
        exercises = [{"exerciseId": k, "sets": [{"weight": 50, "reps": 8}]} for k in keys]
        assert sam.post("/api/posts", json={"title": "Lift", "data": {"type": "workout", "exercises": exercises}}).status_code == 201

    workout("bench", "row")
    workout("bench", "squat")
    assert sam.get("/api/exercises/recent").get_json()["items"][0] == "bench"


def test_members_can_add_stretches(sam, rosa):
    res = sam.post("/api/stretches", json={"name": "Doorframe lat lean", "areas": ["back"], "holdSec": 40, "perSide": True})
    assert res.status_code == 201
    st = res.get_json()["stretch"]
    assert st["custom"] and st["holdSec"] == 40
    again = rosa.post("/api/stretches", json={"name": "doorframe lat lean", "areas": ["back"]}).get_json()
    assert again["existing"] and again["stretch"]["id"] == st["id"]
    assert sam.post("/api/stretches", json={"name": "x", "areas": ["back"]}).status_code == 422


def test_search_finds_stretches_and_foods(sam):
    found = sam.get("/api/search?q=pigeon").get_json()
    assert any(s["id"] == "pigeon" for s in found["stretches"])
    assert any(f["name"] == "Pepperoni pizza" for f in sam.get("/api/search?q=pepperoni").get_json()["foods"])
