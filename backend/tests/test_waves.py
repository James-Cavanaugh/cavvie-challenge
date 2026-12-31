"""Saying hello to someone who has been quiet for a few days."""

from datetime import date, timedelta

from cavvie.extensions import db
from cavvie.models import User, utcnow
from cavvie.progress import away_since

DAY = date(2026, 12, 31)


def ago(n):
    return DAY - timedelta(days=n)


def test_three_quiet_days_make_away():
    assert away_since({ago(2)}, DAY, set(), ago(90)) is None
    assert away_since({ago(3), ago(9)}, DAY, set(), ago(90)) == ago(3)
    assert away_since({DAY}, DAY, set(), ago(90)) is None


def test_rest_days_do_not_count():
    assert away_since({ago(4)}, DAY, {ago(1), ago(2)}, ago(90)) is None
    assert away_since({ago(5)}, DAY, {ago(1), ago(2)}, ago(90)) == ago(5)


def test_never_logged_counts_from_joining():
    assert away_since(set(), DAY, set(), ago(1)) is None
    assert away_since(set(), DAY, set(), ago(3)) == ago(3)


def member(client, username):
    data = client.get("/api/bootstrap").get_json()
    return data["members"][next(u["id"] for u in data["users"] if u["handle"] == username)]


def backdate(app, username, days):
    with app.app_context():
        user = db.session.query(User).filter_by(username=username).one()
        user.created_at = utcnow() - timedelta(days=days)
        db.session.commit()


def test_wave(app, sam, rosa, new_api):
    assert rosa.post("/api/users/sam/wave").status_code == 409  # Sam only just joined
    backdate(app, "sam", 10)
    assert member(rosa, "sam")["away"] is True
    rosa_id = str(rosa.get("/api/me").get_json()["id"])
    for _ in range(2):  # a second wave changes nothing
        assert rosa.post("/api/users/sam/wave").get_json()["waves"] == [rosa_id]
    notes = [n for n in sam.get("/api/notifications").get_json()["items"] if n["kind"] == "wave"]
    assert [(n["actorId"], n["text"]) for n in notes] == [(rosa_id, "waved at you 👋")]
    assert sam.post("/api/users/sam/wave").status_code == 422
    assert rosa.post("/api/users/nobody/wave").status_code == 404
    assert new_api().post("/api/users/sam/wave").status_code == 401

    # Logging ends it, waves included.
    sam.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": 200, "shareNumber": True}})
    assert member(rosa, "sam") == {"streak": 1, "checkedIn": True, "away": False, "waves": []}
    assert rosa.post("/api/users/sam/wave").status_code == 409


def test_wave_respects_notification_choice(app, sam, rosa):
    backdate(app, "sam", 10)
    sam.patch("/api/me", json={"notify": {"reactions": False}})
    assert len(rosa.post("/api/users/sam/wave").get_json()["waves"]) == 1  # still on the card
    assert not [n for n in sam.get("/api/notifications").get_json()["items"] if n["kind"] == "wave"]
