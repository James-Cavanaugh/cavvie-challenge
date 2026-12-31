"""The calendar: one day of a weekly plan, ticks, moving, copying, joining, the group view and the feed."""

from datetime import date, timedelta

import pytest

from cavvie.extensions import db
from cavvie.models import User

TODAY = date.today()
MONDAY = TODAY - timedelta(days=TODAY.weekday())


@pytest.fixture(autouse=True)
def utc_today(monkeypatch):
    """Members in these tests live in UTC; keep "today" the same everywhere."""
    from datetime import datetime, timezone

    global TODAY, MONDAY
    TODAY = datetime.now(timezone.utc).date()
    MONDAY = TODAY - timedelta(days=TODAY.weekday())


def ahead(n=0):
    return (TODAY + timedelta(days=n)).isoformat()


def plan(client, **kw):
    body = {"title": "Leg day", "kind": "workout", "startDay": ahead(), **kw}
    response = client.post("/api/plans", json=body)
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def weekly(client, start, **kw):
    return plan(client, startDay=ahead(start), repeat="weekly", weekdays=[(TODAY + timedelta(days=start)).weekday()], **kw)


def days(client, first, last, handle="sam"):
    url = f"/api/users/{handle}/calendar" if handle else "/api/calendar"
    response = client.get(f"{url}?from={ahead(first)}&to={ahead(last)}")
    assert response.status_code == 200, response.get_json()
    return response.get_json()["days"]


def titles(cells, day):
    return [p["title"] for p in cells.get(ahead(day), {}).get("plans", [])]


def body_of(p, **kw):
    keys = ("title", "kind", "startDay", "repeat", "weekdays", "untilDay", "startTime", "notes")
    return {**{k: p[k] for k in keys}, **kw}


def lift(client, days_ago, **kw):
    at = f"{ahead(-days_ago)}T00:00:00Z"
    data = {"type": "workout", "exercises": [{"exerciseId": "pullup", "sets": [{"reps": 8, "done": True}]}]}
    response = client.post("/api/posts", json={"title": "Lift", "occurredAt": at, "data": data, **kw})
    assert response.status_code == 201, response.get_json()


# ---------- one day of a weekly plan


def test_changing_one_day_leaves_the_other_weeks_alone(sam):
    p = weekly(sam, -14)
    changed = sam.put(f"/api/plans/{p['id']}?scope=day&day={ahead(7)}", json=body_of(p, title="Easy day", startDay=ahead(8))).get_json()
    assert changed["id"] != p["id"] and changed["repeat"] == "none"
    cells = days(sam, -14, 14)
    assert titles(cells, 0) == titles(cells, 14) == ["Leg day"]
    assert titles(cells, 7) == [] and titles(cells, 8) == ["Easy day"]


def test_changing_the_later_ones_keeps_what_was_done(sam):
    p = weekly(sam, -14)
    assert sam.post(f"/api/plans/{p['id']}/done", json={"day": ahead(-14)}).status_code == 200
    later = sam.put(f"/api/plans/{p['id']}?scope=later&day={ahead(7)}", json=body_of(p, title="Heavy legs")).get_json()
    assert later["repeat"] == "weekly" and later["startDay"] == ahead(7)
    cells = days(sam, -14, 14)
    assert cells[ahead(-14)]["plans"][0]["ticked"] is True
    assert titles(cells, 0) == ["Leg day"] and titles(cells, 7) == titles(cells, 14) == ["Heavy legs"]


def test_changing_from_the_first_day_on_changes_the_plan_itself(sam):
    p = weekly(sam, 0)
    same = sam.put(f"/api/plans/{p['id']}?scope=later&day={ahead()}", json=body_of(p, title="New name")).get_json()
    assert same["id"] == p["id"] and same["title"] == "New name"


@pytest.mark.parametrize("scope,left", [("day", [-7, 7]), ("later", [-7])])
def test_removing_part_of_a_weekly_plan(sam, scope, left):
    p = weekly(sam, -7)
    assert sam.delete(f"/api/plans/{p['id']}?scope={scope}&day={ahead()}").status_code == 204
    cells = days(sam, -7, 7)
    assert [d for d in (-7, 0, 7) if titles(cells, d)] == left


def test_a_skipped_day_can_be_put_back_and_does_not_count_as_rest(sam):
    p = weekly(sam, 0, kind="rest", title="Rest")
    sam.post(f"/api/plans/{p['id']}/skip", json={"day": ahead()})
    assert titles(days(sam, 0, 7), 0) == []
    sam.post(f"/api/plans/{p['id']}/skip", json={"day": ahead(), "skipped": False})
    assert titles(days(sam, 0, 7), 0) == ["Rest"]


def test_only_a_day_it_is_on_and_only_your_own(sam, rosa):
    p = weekly(sam, 0)
    assert sam.delete(f"/api/plans/{p['id']}?scope=day&day={ahead(1)}").status_code == 422
    assert sam.put(f"/api/plans/{p['id']}?scope=some&day={ahead()}", json=body_of(p)).status_code == 400
    for path, body in (("done", {}), ("skip", {}), ("move", {"to": ahead(1)})):
        assert rosa.post(f"/api/plans/{p['id']}/{path}", json={"day": ahead(), **body}).status_code == 404


# ---------- done


def test_any_kind_of_plan_can_be_ticked_off_and_back(sam):
    p = plan(sam, kind="other", title="Pack gym bag")
    done = sam.post(f"/api/plans/{p['id']}/done", json={"day": ahead()}).get_json()
    assert done["doneDays"] == [ahead()]
    assert sam.get("/api/plans/upcoming").get_json()["items"] == []
    assert sam.post(f"/api/plans/{p['id']}/done", json={"day": ahead(), "done": False}).get_json()["doneDays"] == []


def test_a_day_that_has_not_come_cannot_be_done(sam):
    p = plan(sam, startDay=ahead(3))
    assert sam.post(f"/api/plans/{p['id']}/done", json={"day": ahead(3)}).status_code == 422


def test_a_past_plan_is_done_when_its_kind_was_logged_one_post_per_plan(sam):
    plan(sam, startDay=ahead(-2), title="Morning", startTime="07:00")
    plan(sam, startDay=ahead(-2), title="Evening", startTime="18:00")
    plan(sam, startDay=ahead(-2), title="Stretch", kind="stretch")
    plan(sam, title="Today")
    lift(sam, 2)
    lift(sam, 0)
    cells = days(sam, -2, 0)
    assert {p["title"]: p["done"] for p in cells[ahead(-2)]["plans"]} == {"Morning": True, "Evening": False, "Stretch": False}
    assert cells[ahead()]["plans"][0]["done"] is False  # today's might still be coming


# ---------- moving and copying


def test_moving_one_day_of_a_weekly_plan(sam):
    p = weekly(sam, 0)
    moved = sam.post(f"/api/plans/{p['id']}/move", json={"day": ahead(7), "to": ahead(9)}).get_json()
    assert moved["startDay"] == ahead(9) and moved["repeat"] == "none"
    cells = days(sam, 0, 14)
    assert [d for d in range(15) if titles(cells, d)] == [0, 9, 14]


def test_a_done_plan_stays_put(sam):
    p = plan(sam)
    sam.post(f"/api/plans/{p['id']}/done", json={"day": ahead()})
    assert sam.post(f"/api/plans/{p['id']}/move", json={"day": ahead(), "to": ahead(1)}).status_code == 422


def test_copying_a_week_adds_only_what_is_missing(sam):
    monday, following = MONDAY.isoformat(), (MONDAY + timedelta(days=7)).isoformat()
    plan(sam, startDay=monday, title="Swim", kind="cardio", startTime="07:00")
    plan(sam, startDay=monday, title="Every week", repeat="weekly", weekdays=[0])
    first = sam.post("/api/plans/copy-week", json={"week": monday, "to": following}).get_json()["items"]
    assert [(p["title"], p["startDay"], p["startTime"]) for p in first] == [("Swim", following, "07:00")]
    assert sam.post("/api/plans/copy-week", json={"week": monday, "to": following}).get_json()["items"] == []
    assert sam.post("/api/plans/copy-week", json={"week": monday, "to": monday}).status_code == 422


# ---------- joining


def join(client, p, day):
    return client.post(f"/api/plans/{p['id']}/join", json={"day": ahead(day)})


def told(client):
    return [n["text"] for n in client.get("/api/notifications").get_json()["items"] if n["kind"] == "join"]


def test_joining_puts_it_on_both_calendars_without_the_weights(sam, rosa):
    p = weekly(sam, 1, items=[{"exerciseId": "pullup", "sets": 3, "reps": 8, "weight": 45}])
    mine = join(rosa, p, 8).get_json()
    assert mine["startDay"] == ahead(8) and mine["repeat"] == "none" and mine["items"][0]["weight"] is None
    assert join(rosa, p, 8).get_json()["id"] == mine["id"]  # twice is once
    ids = {u["handle"]: u["id"] for u in sam.get("/api/bootstrap").get_json()["users"]}
    assert days(sam, 1, 8)[ahead(8)]["plans"][0]["going"] == [ids["rosa"]]
    assert days(sam, 1, 8)[ahead(1)]["plans"][0]["going"] == []
    assert days(rosa, 1, 8, "rosa")[ahead(8)]["plans"][0]["going"] == [ids["sam"]]
    assert len(told(sam)) == 1 and "is in for Leg day" in told(sam)[0]


def test_leaving_again(sam, rosa):
    p = plan(sam, startDay=ahead(2))
    join(rosa, p, 2)
    url = f"/api/plans/{p['id']}/join?day={ahead(2)}"
    assert rosa.delete(url).status_code == 204
    assert rosa.delete(url).status_code == 404
    assert titles(days(rosa, 2, 2, "rosa"), 2) == [] and titles(days(sam, 2, 2), 2) == ["Leg day"]


def test_who_can_join_what(sam, rosa):
    mine = plan(sam)
    assert join(sam, mine, 0).status_code == 422
    assert join(rosa, plan(sam, startDay=ahead(-3)), -3).status_code == 422
    assert join(rosa, plan(sam, kind="rest", title="Rest"), 0).status_code == 404
    assert join(rosa, mine, 1).status_code == 422
    assert rosa.post("/api/plans/99999/join", json={"day": ahead()}).status_code == 404


def test_guests_follow_a_move_and_keep_a_plan_that_is_called_off(sam, rosa):
    p = plan(sam, startDay=ahead(2), startTime="17:30")
    copy = join(rosa, p, 2).get_json()
    sam.post(f"/api/plans/{p['id']}/move", json={"day": ahead(2), "to": ahead(4)})
    assert rosa.get(f"/api/plans/{copy['id']}").get_json()["startDay"] == ahead(4)
    sam.put(f"/api/plans/{p['id']}", json=body_of(p, startDay=ahead(4), startTime="18:00"))
    assert rosa.get(f"/api/plans/{copy['id']}").get_json()["startTime"] == "18:00"
    sam.delete(f"/api/plans/{p['id']}")
    left = rosa.get(f"/api/plans/{copy['id']}").get_json()
    assert left["joined"] is False and left["startDay"] == ahead(4)
    assert [t.split(" Leg day")[0] for t in told(rosa)] == ["called off", "moved", "moved"]


@pytest.mark.parametrize("call", [
    lambda c, p: c.delete(f"/api/plans/{p['id']}?scope=day&day={ahead(7)}"),
    lambda c, p: c.delete(f"/api/plans/{p['id']}?scope=later&day={ahead(7)}"),
    lambda c, p: c.post(f"/api/plans/{p['id']}/skip", json={"day": ahead(7)}),
], ids=["day", "later", "skip"])
def test_leaving_out_a_joined_day_tells_the_guest(sam, rosa, call):
    p = weekly(sam, 0)
    copy = join(rosa, p, 7).get_json()
    assert call(sam, p).status_code < 300
    assert rosa.get(f"/api/plans/{copy['id']}").get_json()["joined"] is False
    assert len(told(rosa)) == 1


def test_a_split_keeps_guests_on_their_day(sam, rosa):
    p = weekly(sam, 0)
    join(rosa, p, 7)
    sam.put(f"/api/plans/{p['id']}?scope=later&day={ahead(7)}", json=body_of(p, title="Heavy legs"))
    assert len(days(sam, 0, 7)[ahead(7)]["plans"][0]["going"]) == 1
    assert told(rosa) == []


def test_moving_a_joined_plan_means_you_go_alone(sam, rosa):
    p = plan(sam, startDay=ahead(2))
    copy = join(rosa, p, 2).get_json()
    assert rosa.post(f"/api/plans/{copy['id']}/move", json={"day": ahead(2), "to": ahead(3)}).get_json()["joined"] is False
    assert days(sam, 2, 3)[ahead(2)]["plans"][0]["going"] == []


def test_a_time_is_the_same_moment_for_someone_elsewhere(app, sam, rosa):
    with app.app_context():
        db.session.scalar(db.select(User).where(User.username == "rosa")).timezone = "Asia/Tokyo"
        db.session.commit()
    p = plan(sam, startDay=ahead(2), startTime="17:30")
    mine = join(rosa, p, 2).get_json()
    assert (mine["startDay"], mine["startTime"]) == (ahead(3), "02:30")


# ---------- the group


def test_the_group_calendar_shows_a_shared_plan_once_and_no_rest_days(sam, rosa):
    p = plan(sam, startDay=ahead(1))
    join(rosa, p, 1)
    plan(rosa, startDay=ahead(1), kind="rest", title="Rest")
    lift(rosa, 1)
    cells = days(sam, -1, 1, handle=None)
    assert [(x["title"], len(x["going"])) for x in cells[ahead(1)]["plans"]] == [("Leg day", 1)]
    assert [x["title"] for x in cells[ahead(-1)]["posts"]] == ["Lift"]


def test_hidden_rest_days_hide_planned_rest_too(sam, rosa):
    plan(rosa, kind="rest", title="Rest")
    rosa.patch("/api/me", json={"privacy": {"restDays": False}})
    seen = sam.get("/api/users/rosa/calendar").get_json()
    assert seen["plans"] == [] and not any(d["plans"] or d["rest"] for d in seen["days"].values())
    rosa.patch("/api/me", json={"privacy": {"restDays": True}})
    assert len(sam.get("/api/users/rosa/calendar").get_json()["plans"]) == 1


@pytest.mark.parametrize("query", ["from=x&to=2027-01-01", "from=2027-01-02&to=2027-01-01", "from=2027-01-01&to=2027-06-01", "month=soon"])
def test_strange_ranges_are_refused(sam, query):
    assert sam.get(f"/api/calendar?{query}").status_code == 400


# ---------- the feed


def test_the_feed_is_off_until_asked_for_and_can_be_replaced(app, sam):
    assert sam.get("/api/me/calendar-link").get_json() == {"url": None}
    first = sam.post("/api/me/calendar-link").get_json()["url"]
    assert sam.get("/api/me/calendar-link").get_json()["url"] == first
    outsider = app.test_client()  # nobody is signed in here
    assert outsider.get(first).status_code == 200
    second = sam.post("/api/me/calendar-link").get_json()["url"]
    assert outsider.get(first).status_code == 404 and outsider.get(second).status_code == 200
    sam.delete("/api/me/calendar-link")
    assert outsider.get(second).status_code == 404
    assert outsider.get("/api/calendar/x.ics").status_code == 404


def test_what_the_feed_says(app, sam):
    plan(sam, startDay=ahead(1), startTime="17:30", title="Run; then, swim", notes="Bring:\n" + "é" * 80, items=[{"exerciseId": "pullup", "sets": 3, "reps": 8, "weight": 45}])
    weekly(sam, 0, title="All day")
    lift(sam, 1)
    response = app.test_client().get(sam.post("/api/me/calendar-link").get_json()["url"])
    text = response.get_data(as_text=True)
    assert response.mimetype == "text/calendar" and "no-store" in response.headers["Cache-Control"]
    assert all(len(line.encode()) <= 75 for line in text.split("\r\n"))
    flat = text.replace("\r\n ", "")
    assert "SUMMARY:Run\\; then\\, swim" in flat and "DESCRIPTION:Bring:\\n" + "é" * 80 in flat
    assert f"DTSTART:{ahead(1).replace('-', '')}T173000Z" in flat and f"DTSTART;VALUE=DATE:{ahead().replace('-', '')}" in flat
    assert "Lift" not in flat and "45" not in flat.split("SUMMARY")[1]
    assert flat.count("BEGIN:VEVENT") == flat.count("END:VEVENT") == 1 + 26
