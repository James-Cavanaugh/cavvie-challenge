import io
from datetime import date, timedelta

import pytest
from botocore.exceptions import ClientError
from PIL import Image

from cavvie.extensions import db
from cavvie.models import Upload


def test_target_weight_goal_progress(sam):
    sam.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": 220}})
    goal = sam.post("/api/goals", json={"title": "Lose 10", "kind": "target", "metric": "weight", "startValue": 220, "targetValue": 210}).get_json()["goal"]
    assert goal["pct"] == 0
    response = sam.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": 210}}).get_json()
    assert any(c["kind"] == "milestone" and c["data"]["variant"] == "goal" for c in response["celebrations"])
    goals = sam.get("/api/goals").get_json()["items"]
    assert goals[0]["done"] and goals[0]["completedAt"]


def test_deleted_goal_takes_its_checkins_along(app, sam):
    old = sam.post("/api/goals", json={"title": "No soda", "kind": "habit", "metric": "checkin", "targetValue": 5}).get_json()["goal"]
    sam.post(f"/api/goals/{old['id']}/checkin", json={})
    assert sam.delete(f"/api/goals/{old['id']}").status_code == 204
    new = sam.post("/api/goals", json={"title": "No candy", "kind": "habit", "metric": "checkin", "targetValue": 5}).get_json()["goal"]
    assert new["current"] == 0
    from cavvie.models import GoalCheckin

    with app.app_context():
        assert db.session.query(GoalCheckin).count() == 0


def test_recurring_workout_goal(sam):
    goal = sam.post("/api/goals", json={"title": "Lift 2×", "kind": "recurring", "metric": "workouts", "targetValue": 2}).get_json()["goal"]
    assert goal["period"] == "week" and goal["current"] == 0
    workout = {"title": "Lift", "data": {"type": "workout", "exercises": [{"exerciseId": "squat", "sets": [{"weight": 100, "reps": 5}]}]}}
    sam.post("/api/posts", json=workout)
    assert sam.get("/api/goals").get_json()["items"][0]["current"] == 1


def test_habit_checkins(sam):
    goal = sam.post("/api/goals", json={"title": "Stretch daily", "kind": "habit", "metric": "checkin", "targetValue": 7}).get_json()["goal"]
    done = sam.post(f"/api/goals/{goal['id']}/checkin", json={}).get_json()["goal"]
    assert done["current"] == 1 and done["checkedToday"]
    undone = sam.post(f"/api/goals/{goal['id']}/checkin", json={"done": False}).get_json()["goal"]
    assert undone["current"] == 0


def test_private_goals_hidden_from_others(sam, rosa):
    sam.post("/api/goals", json={"title": "Secret", "kind": "target", "metric": "custom", "targetValue": 5, "isPublic": False})
    assert rosa.get("/api/users/sam").get_json()["goals"] == []
    assert len(sam.get("/api/users/sam").get_json()["goals"]) == 1


def test_metrics_privacy(sam, rosa):
    today = date.today().isoformat()
    sam.put("/api/metrics", json={"day": today, "steps": 9000, "sleepHours": 7})
    sam.patch("/api/me", json={"privacy": {"sleep": False}})
    seen = rosa.get("/api/users/sam/metrics").get_json()["items"][0]
    assert seen["steps"] == 9000 and seen["sleepHours"] is None


def test_retired_numbers_are_ignored(sam):
    """A tab left open on an older version still sends them."""
    row = sam.put("/api/metrics", json={"day": date.today().isoformat(), "steps": 500, "waterGlasses": 4, "energy": 3})
    assert row.status_code == 200 and row.get_json()["steps"] == 500
    assert "waterGlasses" not in row.get_json() and "energy" not in row.get_json()
    saved = sam.patch("/api/me", json={"privacy": {"steps": False, "water": True}}).get_json()["privacy"]
    assert saved["steps"] is False and "water" not in saved


def test_calendar_expands_weekly_plans(sam):
    start = date.today().replace(day=1)
    sam.post("/api/plans", json={"title": "Push", "kind": "workout", "startDay": start.isoformat(), "repeat": "weekly", "weekdays": [start.weekday()]})
    cal = sam.get("/api/users/sam/calendar").get_json()
    days_with_plans = [d for d, v in cal["days"].items() if v["plans"]]
    assert len(days_with_plans) >= 4


def test_dashboard_has_heatmap_and_reports(sam):
    sam.post("/api/posts", json={"title": "Lift", "data": {"type": "workout", "exercises": [{"exerciseId": "bench", "sets": [{"weight": 135, "reps": 5}]}]}})
    dash = sam.get("/api/users/sam/dashboard").get_json()
    assert dash["streak"]["current"] == 1
    assert dash["heatmap"][-1]["count"] == 1
    assert dash["lifts"][0]["exerciseId"] == "bench"
    assert dash["reports"]["week"]["workouts"] == 1


def _jpeg_with_gps() -> bytes:
    img = Image.new("RGB", (800, 600), (200, 50, 50))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"
    gps = {1: "N", 2: (40.0, 26.0, 46.0), 3: "W", 4: (79.0, 58.0, 56.0)}
    exif[0x8825] = gps
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def test_upload_strips_location_metadata(app, sam):
    raw = _jpeg_with_gps()
    assert Image.open(io.BytesIO(raw)).getexif().get_ifd(0x8825)  # the fixture really has GPS
    response = sam.post("/api/uploads", data={"file": (io.BytesIO(raw), "beach.jpg")}, content_type="multipart/form-data")
    assert response.status_code == 201
    stored = sam.get(response.get_json()["url"])
    assert stored.status_code == 200 and stored.mimetype == "image/webp"
    image = Image.open(io.BytesIO(stored.get_data()))
    assert not image.getexif()
    assert "exif" not in image.info and "xmp" not in image.info


def test_upload_rejects_non_images_and_large_files(sam):
    fake = sam.post("/api/uploads", data={"file": (io.BytesIO(b"<?php echo 1;"), "x.jpg")}, content_type="multipart/form-data")
    assert fake.status_code == 415
    big = sam.post("/api/uploads", data={"file": (io.BytesIO(b"0" * (11 * 1024 * 1024)), "big.jpg")}, content_type="multipart/form-data")
    assert big.status_code == 413


def test_photo_must_belong_to_poster(app, sam, rosa):
    buf = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buf, "PNG")
    key = rosa.post("/api/uploads", data={"file": (io.BytesIO(buf.getvalue()), "a.png")}, content_type="multipart/form-data").get_json()["key"]
    response = sam.post("/api/posts", json={"title": "W", "photoKey": key, "data": {"type": "weight", "value": 200}})
    assert response.status_code == 422


def test_media_requires_login(app, sam, api):
    buf = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buf, "PNG")
    url = sam.post("/api/uploads", data={"file": (io.BytesIO(buf.getvalue()), "a.png")}, content_type="multipart/form-data").get_json()["url"]
    assert api.get(url).status_code == 401


def test_admin_invites_and_reset(sam, rosa, new_api):
    created = sam.post("/api/admin/invites", json={"label": "Cousin", "maxUses": 1}).get_json()
    assert len(created["code"]) == 14 and created["invite"]["hint"] == created["code"][-4:]
    assert rosa.post("/api/admin/invites", json={}).status_code == 403

    rosa_id = next(a["id"] for a in sam.get("/api/admin/overview").get_json()["accounts"] if a["handle"] == "rosa")
    temp = sam.post(f"/api/admin/users/{rosa_id}/reset-password").get_json()["temporaryPassword"]
    assert rosa.get("/api/bootstrap").status_code == 401  # old session revoked
    fresh = new_api()
    assert fresh.login("rosa", temp).get_json()["user"]["mustChangePassword"] is True
    assert fresh.get("/api/bootstrap").status_code == 403
    changed = fresh.post("/api/auth/password", json={"currentPassword": temp, "newPassword": "fresh new phrase", "newPasswordConfirm": "fresh new phrase"})
    assert changed.status_code == 200
    assert fresh.get("/api/bootstrap").status_code == 200


def test_cannot_remove_last_admin(sam):
    sam_id = sam.get("/api/me").get_json()["id"]
    assert sam.patch(f"/api/admin/users/{sam_id}", json={"isAdmin": False}).status_code == 422


def test_admin_turns_off_account(sam, rosa):
    rosa_id = rosa.get("/api/me").get_json()["id"]
    assert sam.patch(f"/api/admin/users/{rosa_id}", json={"active": False}).status_code == 200
    assert rosa.get("/api/bootstrap").status_code == 401


def test_backup_and_restore_roundtrip(app, sam, tmp_path):
    sam.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": 200}})
    result = sam.post("/api/admin/backups").get_json()
    path = tmp_path / "backups" / result["name"]
    assert path.exists()
    from cavvie import create_app
    from cavvie.backup import restore

    other = create_app({"TESTING": True, "SECRET_KEY": "y" * 32, "SQLALCHEMY_DATABASE_URI": "sqlite://", "RATELIMIT_ENABLED": False})
    with other.app_context():
        db.create_all()
        counts = restore(path)
        assert counts["post"] >= 1 and counts["user"] == 1
        db.drop_all()


class FakeBucket:
    """The four S3 calls backups make, kept in memory."""

    def __init__(self):
        self.objects = {}

    def put_object(self, *, Bucket, Key, Body, ContentType):
        self.objects[Key] = Body

    def get_object(self, *, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.objects[Key])}

    def delete_object(self, *, Bucket, Key):
        del self.objects[Key]

    def list_objects_v2(self, *, Bucket, Prefix):
        return {"Contents": [{"Key": k, "Size": len(v)} for k, v in self.objects.items() if k.startswith(Prefix)]}


@pytest.mark.config(S3_BUCKET="photos")
def test_backups_live_in_the_bucket(app, sam, monkeypatch):
    bucket = FakeBucket()
    monkeypatch.setattr("cavvie.storage._s3", lambda: bucket)
    bucket.objects["uploads/photo.webp"] = b"photo"
    for day in range(1, 15):
        bucket.objects[f"backups/cavvie-202001{day:02}-100000.json.gz"] = b"old"

    result = app.test_cli_runner().invoke(args=["backup"])
    assert result.exit_code == 0 and "the bucket" in result.output
    names = [b["name"] for b in sam.get("/api/admin/overview").get_json()["backups"]]
    assert names[0] > "cavvie-2020" and names[1] == "cavvie-20200114-100000.json.gz"
    assert "backups/cavvie-20200101-100000.json.gz" not in bucket.objects  # only the latest 14 stay
    assert "uploads/photo.webp" in bucket.objects

    # A new server has none of these files on its own disk.
    from cavvie.backup import _backup_dir, fetch

    with app.app_context():
        for path in _backup_dir().iterdir():
            path.unlink()
        assert fetch(names[0]).read_bytes() == bucket.objects[f"backups/{names[0]}"]
        with pytest.raises(ValueError, match="no backup"):
            fetch("cavvie-nope.json.gz")


def test_unknown_api_route_is_json_404(sam):
    response = sam.get("/api/nope")
    assert response.status_code == 404 and response.is_json


def test_spa_fallback_serves_index(app, tmp_path):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>app</title>")
    (dist / "assets").mkdir()
    (dist / "assets" / "a.js").write_text("console.log(1)")
    client = app.test_client()
    assert b"app" in client.get("/progress").data
    asset = client.get("/assets/a.js")
    assert "immutable" in asset.headers["Cache-Control"]
    for probe in ("/../.env", "/%2e%2e/%2e%2e/backend/.env", "/assets/../../.env"):
        assert b"SECRET" not in client.get(probe).data


def test_security_headers(app):
    response = app.test_client().get("/api/auth/session")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert response.headers["Cache-Control"] == "no-store"


def test_restore_handles_invites_made_by_admins(app, sam, tmp_path):
    sam.post("/api/admin/invites", json={"label": "x"})
    name = sam.post("/api/admin/backups").get_json()["name"]
    from cavvie import create_app
    from cavvie.backup import restore
    from cavvie.models import InviteCode

    other = create_app({"TESTING": True, "SECRET_KEY": "y" * 32, "SQLALCHEMY_DATABASE_URI": "sqlite://", "RATELIMIT_ENABLED": False})
    with other.app_context():
        db.create_all()
        restore(tmp_path / "backups" / name)
        invite = db.session.scalars(db.select(InviteCode)).one()
        assert invite.created_by_id is not None
        db.drop_all()


def test_health_check_needs_no_login(app):
    res = app.test_client().get("/api/health")
    assert res.status_code == 200
    assert res.get_json() == {"ok": True}


def test_admin_announcement(sam, rosa):
    # sam is the admin in the fixtures; rosa is a member.
    assert rosa.post("/api/admin/announcements", json={"headline": "January challenge"}).status_code == 403
    res = sam.post("/api/admin/announcements", json={"headline": "January challenge", "detail": "Log 20 active days this month."})
    assert res.status_code == 201
    post = res.get_json()["post"]
    assert post["data"]["variant"] == "announcement"
    feed = rosa.get("/api/posts").get_json()["items"]
    assert any(p["id"] == post["id"] for p in feed)
    notes = rosa.get("/api/notifications").get_json()["items"]
    assert any(n["kind"] == "announcement" and n["postId"] == post["id"] for n in notes)
    assert sam.post("/api/admin/announcements", json={"headline": "x"}).status_code == 422


def test_appearance_is_saved_validated_and_private(sam, rosa):
    look = {
        "theme": "flow", "mode": "dark", "palette": "custom", "custom": "#3366ff", "intensity": 40,
        "speed": 80, "motion": "system", "cursor": True, "decor": False, "updatedAt": 1798650000000,
    }
    assert sam.get("/api/me").get_json()["appearance"] is None
    assert sam.patch("/api/me", json={"appearance": look}).get_json()["appearance"] == look
    for bad in ({"theme": "x"}, {"custom": "red"}, {"intensity": 101}, {"extra": 1}):
        assert sam.patch("/api/me", json={"appearance": {**look, **bad}}).status_code == 422
    assert sam.get("/api/me").get_json()["appearance"] == look
    assert all("appearance" not in u for u in rosa.get("/api/bootstrap").get_json()["users"])


def test_feed_knows_the_shape_of_a_photo(sam):
    """The page can leave room for it before it loads."""
    up = sam.post("/api/uploads", data={"file": (io.BytesIO(_jpeg_with_gps()), "photo.jpg")}, content_type="multipart/form-data").get_json()
    post = sam.post("/api/posts", json={"title": "W", "photoKey": up["key"], "data": {"type": "weight", "value": 200}}).get_json()["post"]
    assert post["photoSize"] == [800, 600]
    feed = sam.get("/api/posts").get_json()["items"]
    assert next(p for p in feed if p["id"] == post["id"])["photoSize"] == [800, 600]
