"""Chat replies and reactions, and what the group reaches together."""

from datetime import datetime, timedelta

from cavvie.extensions import db
from cavvie.models import User, utcnow


def say(client, text="Hello", **extra):
    response = client.post("/api/messages", json={"text": text, **extra})
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def notes(client):
    """Without the daily reminder, which appears only when the tests run in the evening."""
    return [(n["kind"], n["text"]) for n in client.get("/api/notifications").get_json()["items"] if n["kind"] != "reminder"]


def test_reply_quotes_the_original_and_tells_its_author(sam, rosa):
    first = say(sam, "Who wants to hike?")
    reply = say(rosa, "Me!", replyTo=int(first["id"]))
    assert reply["replyTo"] == {"id": first["id"], "userId": first["userId"], "text": "Who wants to hike?"}
    assert sam.get("/api/messages").get_json()["items"][-1]["replyTo"]["text"] == "Who wants to hike?"
    assert ("comment", "replied to you in the group chat") in notes(sam)


def test_reply_with_a_mention_notifies_once(sam, rosa):
    first = say(sam, "Hi")
    say(rosa, "Hi @sam", replyTo=int(first["id"]))
    assert [kind for kind, _text in notes(sam)] == ["mention"]


def test_replying_to_yourself_is_quiet_and_missing_originals_are_refused(sam):
    first = say(sam, "One")
    say(sam, "Two", replyTo=int(first["id"]))
    assert notes(sam) == []
    assert sam.post("/api/messages", json={"text": "x", "replyTo": 999}).status_code == 422


def test_reply_outlives_the_original(sam, rosa):
    first = say(sam, "Never mind")
    reply = say(rosa, "What?", replyTo=int(first["id"]))
    assert sam.delete(f"/api/messages/{first['id']}").status_code == 204
    items = sam.get("/api/messages").get_json()["items"]
    assert [m["id"] for m in items] == [reply["id"]]
    assert items[0]["replyTo"] == {"id": first["id"], "userId": None, "text": ""}


def test_react_change_and_take_back(sam, rosa, new_api):
    message = say(sam)
    url = f"/api/messages/{message['id']}/reaction"
    rosa_id = str(rosa.get("/api/me").get_json()["id"])
    assert message["reactions"] == {}
    assert rosa.put(url, json={"emoji": "🔥"}).get_json()["reactions"] == {"🔥": [rosa_id]}
    assert rosa.put(url, json={"emoji": "👏"}).get_json()["reactions"] == {"👏": [rosa_id]}
    assert sam.get("/api/messages").get_json()["items"][-1]["reactions"] == {"👏": [rosa_id]}
    assert rosa.put(url, json={"emoji": "👏"}).get_json()["reactions"] == {}
    rosa.put(url, json={"emoji": "👏"})
    assert len([n for n in notes(sam) if n[0] == "reaction"]) == 1  # told once, not every time
    assert rosa.put(url, json={"emoji": "🧨"}).status_code == 422
    assert rosa.put("/api/messages/999/reaction", json={"emoji": "🔥"}).status_code == 404
    assert new_api().put(url, json={"emoji": "🔥"}).status_code == 401
    assert sam.delete(f"/api/messages/{message['id']}").status_code == 204  # reactions go with it


def workout(client, miles, when=None):
    sets = [{"id": "s", "kind": "normal", "done": True, "distance": miles, "minutes": 30}]
    payload = {"title": "Run", "data": {"type": "workout", "name": "Run", "durationMin": 30, "exercises": [{"id": "e", "exerciseId": "run", "note": "", "sets": sets}]}}
    if when:
        payload["occurredAt"] = when.isoformat()
    response = client.post("/api/posts", json=payload)
    assert response.status_code == 201, response.get_json()


def test_group_totals_and_milestones(app, sam, rosa):
    with app.app_context():
        for user in db.session.query(User):
            user.created_at = utcnow() - timedelta(days=60)
        db.session.commit()
    monday: datetime = utcnow().replace(hour=12, minute=0) - timedelta(days=utcnow().weekday() + 7)
    workout(sam, 30, monday)
    group = sam.get("/api/group").get_json()
    totals = {t["kind"]: (t["value"], t["next"]) for t in group["totals"]}
    assert totals == {"activities": (1, 50), "miles": (30, 50), "weeks": (0, 1)}
    assert group["reached"] == []
    workout(rosa, 25.5, monday + timedelta(days=2))
    group = rosa.get("/api/bootstrap").get_json()["group"]
    assert {r["id"] for r in group["reached"]} == {"miles:50", "weeks:1"}
    assert {t["kind"]: t["next"] for t in group["totals"]} == {"activities": 50, "miles": 100, "weeks": 4}
