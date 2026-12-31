"""Scheduled workouts, calorie plans, macros and other names."""

from datetime import UTC, date, datetime, timedelta

import pytest

from cavvie.aliases import EXERCISE_ALIASES, STRETCH_ALIASES, TRACKING_FIXES
from cavvie.library_seed import DEFAULT_FOODS, all_exercises, all_stretches
from cavvie.macros import FOOD_MACROS
from cavvie.nutrition import macro_targets, maintenance

SETS = [{"kind": "normal", "weight": None, "reps": 8, "done": True}]


def workout(sam, plan=None, days_ago=0, exercise="pullup", sets=SETS):
    when = (datetime.now(UTC) - timedelta(days=days_ago)).isoformat()
    body = {"title": "Pull", "occurredAt": when, "data": {"type": "workout", "name": "Pull", "durationMin": 30, "exercises": [{"exerciseId": exercise, "sets": sets}]}}
    if plan:
        body["planId"] = int(plan["id"])
    response = sam.post("/api/posts", json=body)
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def make_plan(client, **kw):
    body = {"title": "Pull", "kind": "workout", "startDay": datetime.now(UTC).date().isoformat(), **kw}
    response = client.post("/api/plans", json=body)
    assert response.status_code == 201, response.get_json()
    return response.get_json()


@pytest.fixture
def utc(app, sam):
    """Sam's clock on UTC, so the tests can name days and times."""
    sam.patch("/api/me", json={"timezone": "UTC"})
    return app


# ---------- library


def test_other_names_point_at_real_entries():
    exercises, stretches = {e["key"] for e in all_exercises()}, {s["key"] for s in all_stretches()}
    assert not set(EXERCISE_ALIASES) - exercises
    assert not set(TRACKING_FIXES) - exercises
    assert not set(STRETCH_ALIASES) - stretches
    for names in [*EXERCISE_ALIASES.values(), *STRETCH_ALIASES.values()]:
        assert all(2 <= len(n) <= 80 for n in names) and len(names) <= 12


def test_bodyweight_exercises_never_ask_for_weight():
    assert [e["name"] for e in all_exercises() if e["equipment"] == "bodyweight" and e["metric"] == "weight-reps"] == []


def test_every_food_has_macros_that_add_up():
    alcohol = {"Beer", "Light beer", "Wine", "Liquor"}
    assert set(FOOD_MACROS) == {f["name"] for f in DEFAULT_FOODS}
    for food in DEFAULT_FOODS:
        if food["name"] in alcohol:
            continue
        energy = 4 * food["protein"] + 4 * food["carbs"] + 9 * food["fat"]
        assert abs(energy - food["calories"]) <= max(14, 0.1 * food["calories"]), food["name"]


def test_custom_entries_keep_names_muscles_and_maker(sam, rosa):
    ex = rosa.post("/api/exercises", json={"name": "Dock pull", "aliases": ["Edge pull"], "primary": ["back", "biceps", "forearms", "core", "shoulders"], "equipment": "bodyweight", "metric": "reps"})
    assert ex.status_code == 201, ex.get_json()
    st = rosa.post("/api/stretches", json={"name": "Dock hang", "areas": ["back", "forearms"], "aliases": []})
    assert st.status_code == 201, st.get_json()
    library = sam.get("/api/library").get_json()
    mine = next(e for e in library["exercises"] if e["name"] == "Dock pull")
    assert mine["aliases"] == ["Edge pull"] and len(mine["primary"]) == 5
    hang = next(s for s in library["stretches"] if s["name"] == "Dock hang")
    assert hang["areas"] == ["back", "forearms"]
    assert mine["createdBy"] == hang["createdBy"] == rosa.get("/api/me").get_json()["id"]


def test_search_takes_the_names_the_app_worked_out(sam):
    workout(sam)
    assert sam.get("/api/search?q=pullupp").get_json()["posts"] == []
    assert len(sam.get("/api/search?q=pullupp&also=pull-up").get_json()["posts"]) == 1


def test_added_weight_on_a_bodyweight_move(sam):
    workout(sam, days_ago=1, sets=[{"kind": "normal", "weight": 10, "reps": 8, "done": True}])
    done = workout(sam, sets=[{"kind": "normal", "weight": 25, "reps": 8, "done": True}])
    record = next(c for c in done["celebrations"] if c["data"]["variant"] == "pr")
    assert "+25 lb" in record["data"]["detail"]
    lift = next(x for x in sam.get("/api/users/sam/dashboard").get_json()["lifts"] if x["exerciseId"] == "pullup")
    assert lift["added"] is True


# ---------- plans


def test_a_scheduled_workout_keeps_its_exercises_and_gets_done(utc, sam, rosa):
    items = [{"exerciseId": "pullup", "sets": 3, "reps": 8, "weight": None}]
    plan = make_plan(sam, startTime="17:30", items=items)
    assert plan["items"][0]["exerciseId"] == "pullup" and plan["startTime"] == "17:30"
    assert [p["planId"] for p in sam.get("/api/plans/upcoming").get_json()["items"]] == [plan["id"]]
    assert rosa.get(f"/api/plans/{plan['id']}").status_code == 404
    month = plan["startDay"][:7]
    seen = rosa.get(f"/api/users/sam/calendar?month={month}")
    if seen.status_code == 200:
        assert "items" not in seen.get_json()["plans"][0]
    workout(sam, plan)
    assert sam.get("/api/plans/upcoming").get_json()["items"] == []
    assert sam.get(f"/api/plans/{plan['id']}").get_json()["doneDays"] == [plan["startDay"]]


def test_someone_elses_plan_is_not_ticked_off(sam, rosa):
    plan = make_plan(rosa)
    workout(sam, plan)
    assert rosa.get(f"/api/plans/{plan['id']}").get_json()["doneDays"] == []


def test_a_weekly_plan_comes_up_again_next_week(utc, sam):
    today = datetime.now(UTC).date()
    plan = make_plan(sam, repeat="weekly", weekdays=[today.weekday()])
    workout(sam, plan)
    assert sam.get("/api/plans/upcoming").get_json()["items"] == []  # next one is a week away
    assert sam.get(f"/api/plans/{plan['id']}").get_json()["doneDays"] == [today.isoformat()]


@pytest.mark.parametrize("bad", ["24:00", "7:30", "17:60", "soon"])
def test_plan_times_are_checked(sam, bad):
    assert sam.post("/api/plans", json={"title": "x", "kind": "workout", "startDay": "2027-01-04", "startTime": bad}).status_code == 422


def test_a_timed_plan_is_announced_once_when_it_starts(utc, sam, monkeypatch):
    from cavvie import progress

    now = datetime(2027, 1, 4, 17, 0, tzinfo=UTC)
    monkeypatch.setattr(progress, "utcnow", lambda: now)
    make_plan(sam, title="Push day", startDay="2027-01-04", startTime="17:30")

    def announced():
        with utc.app_context():
            progress.remind_everyone()
        return [n["text"] for n in sam.get("/api/notifications").get_json()["items"] if n["kind"] == "plan"]

    assert announced() == []
    now = datetime(2027, 1, 4, 17, 31, tzinfo=UTC)
    assert announced() == ["Time for Push day (5:30 PM)"]
    assert len(announced()) == 1
    now = datetime(2027, 1, 5, 17, 31, tzinfo=UTC)
    assert len(announced()) == 1


def test_a_missed_start_time_is_left_alone(utc, sam, monkeypatch):
    from cavvie import progress

    monkeypatch.setattr(progress, "utcnow", lambda: datetime(2027, 1, 4, 23, 0, tzinfo=UTC))
    make_plan(sam, startDay="2027-01-04", startTime="06:00")
    with utc.app_context():
        progress.remind_everyone()
    assert [n for n in sam.get("/api/notifications").get_json()["items"] if n["kind"] == "plan"] == []


# ---------- calories and macros


def test_maintenance_matches_the_formula():
    # 80 kg, 180 cm, 30 years: 800 + 1125 - 150 = 1775 before sex.
    height, weight = 180 / 2.54, 80 / 0.45359237
    assert maintenance(height, weight, "male", 30, "sitting") == 2140  # 1780 * 1.2 = 2136
    assert maintenance(height, weight, "female", 30, "sitting") == 1940  # 1614 * 1.2 = 1936.8
    assert maintenance(height, weight, None, 30, "sitting") == 2040  # halfway


def weigh(client, value):
    assert client.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": value}}).status_code == 201


def test_target_follows_the_plan_and_the_scale(sam, rosa):
    me = sam.get("/api/me").get_json()
    assert me["calorieTarget"] == 2100 and me["fuel"]["maintenance"] is None
    sam.patch("/api/me", json={"heightIn": 71, "nutrition": {"sex": "male", "birthYear": 1990, "activity": "light"}})
    weigh(sam, 212)
    me = sam.get("/api/me").get_json()
    assert me["calorieTarget"] == 2100  # nothing changes until a plan is chosen
    before = me["fuel"]["maintenance"]
    me = sam.patch("/api/me", json={"nutrition": {"adjust": -500}}).get_json()
    assert me["calorieTarget"] == before - 500
    assert me["nutrition"]["sex"] == "male"  # only what was sent changes
    weigh(sam, 200)
    assert sam.get("/api/me").get_json()["calorieTarget"] < before - 500
    theirs = rosa.get("/api/users/sam").get_json()
    assert "fuel" not in str(theirs) and "nutrition" not in str(theirs)


def test_a_deficit_has_limits(sam):
    this_year = date.today().year
    sam.patch("/api/me", json={"heightIn": 62, "nutrition": {"sex": "female", "birthYear": this_year - 60, "activity": "sitting", "adjust": -1000}})
    weigh(sam, 130)
    fuel = sam.get("/api/me").get_json()["fuel"]
    assert fuel["target"] == 1200 and fuel["floored"] is True
    # Growing, or already underweight: maintenance is the lowest target.
    fuel = sam.patch("/api/me", json={"nutrition": {"birthYear": this_year - 15}}).get_json()["fuel"]
    assert fuel["canCut"] is False and fuel["target"] == fuel["maintenance"]
    sam.patch("/api/me", json={"nutrition": {"birthYear": this_year - 30}})
    weigh(sam, 95)
    fuel = sam.get("/api/me").get_json()["fuel"]
    assert fuel["canCut"] is False and fuel["target"] == fuel["maintenance"]


def test_macro_targets():
    assert macro_targets(2000, {"split": "balanced", "grams": None}) == {"protein": 125, "carbs": 225, "fat": 67}
    grams = {"protein": 180, "carbs": 150, "fat": 60}
    assert macro_targets(2000, {"split": "custom", "grams": grams}) == grams


def test_macros_are_optional_and_private_with_calories(sam, rosa):
    sam.patch("/api/me", json={"privacy": {"calories": False}})
    items = [{"name": "Eggs", "calories": 140, "protein": 12, "carbs": 1, "fat": 10}, {"name": "Toast", "calories": 80}]
    post = sam.post("/api/posts", json={"title": "Breakfast", "data": {"type": "meal", "mealType": "breakfast", "items": items}}).get_json()["post"]
    assert post["data"]["items"][0]["protein"] == 12 and post["data"]["items"][1]["protein"] is None
    seen = rosa.get(f"/api/posts/{post['id']}").get_json()["data"]["items"][0]
    assert seen["calories"] is None and seen["protein"] is None and seen["fat"] is None
    today = sam.get("/api/me/food").get_json()["days"][-1]
    assert today["calories"] == 220 and today["protein"] == 12 and today["meals"] == 1
    recent = {f["name"]: f for f in sam.get("/api/foods/recent").get_json()["items"]}
    assert recent["Eggs"]["protein"] == 12
    assert sam.get("/api/me").get_json()["fuel"]["macros"] is None  # off until switched on


def test_rest_timer_is_off_until_asked_for(sam):
    assert sam.get("/api/me").get_json()["training"] == {"restTimer": False, "restSec": 90}
    assert sam.patch("/api/me", json={"training": {"restTimer": True}}).get_json()["training"] == {"restTimer": True, "restSec": 90}
    assert sam.patch("/api/me", json={"training": {"restSec": 5}}).status_code == 422
