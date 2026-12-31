from datetime import UTC, datetime, timedelta

WORKOUT = {
    "title": "Push day",
    "caption": "Bench felt good @rosa",
    "data": {
        "type": "workout",
        "name": "Push day",
        "durationMin": 55,
        "exercises": [{"exerciseId": "bench", "sets": [{"weight": 185, "reps": 5}, {"weight": 185, "reps": 5}]}],
    },
}


def weigh_in(client, value, share=True, **extra):
    return client.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": value, "shareNumber": share}, **extra})


def test_create_workout_and_read_feed(sam):
    response = sam.post("/api/posts", json=WORKOUT)
    assert response.status_code == 201
    post = response.get_json()["post"]
    assert post["kind"] == "workout"
    assert post["data"]["exercises"][0]["sets"][0]["id"]
    feed = sam.get("/api/posts").get_json()
    assert [p["id"] for p in feed["items"] if p["kind"] == "workout"] == [post["id"]]


def test_unknown_exercise_is_rejected(sam):
    bad = {**WORKOUT, "data": {**WORKOUT["data"], "exercises": [{"exerciseId": "made-up", "sets": [{"reps": 1}]}]}}
    assert sam.post("/api/posts", json=bad).status_code == 422


def test_first_post_earns_achievement_and_celebration(sam):
    response = sam.post("/api/posts", json=WORKOUT).get_json()
    titles = [b["name"] for c in response["celebrations"] for b in c["data"].get("badges", [])]
    assert "First step" in titles


def make_private(app, post_id):
    """Turn a weigh-in into one from when they could be private."""
    from cavvie.extensions import db
    from cavvie.models import Post

    with app.app_context():
        post = db.session.get(Post, int(post_id))
        post.data = {**post.data, "shareNumber": False}
        db.session.commit()


def test_mention_notifies(sam, rosa):
    sam.post("/api/posts", json=WORKOUT)
    notes = rosa.get("/api/notifications").get_json()
    assert any(n["kind"] == "mention" for n in notes["items"])


def test_weight_change_is_computed(sam):
    weigh_in(sam, 210)
    second = weigh_in(sam, 208.5).get_json()["post"]
    assert second["data"]["change"] == -1.5


def test_weigh_ins_are_shared(sam, rosa):
    post = weigh_in(sam, 210).get_json()["post"]
    assert rosa.get(f"/api/posts/{post['id']}").get_json()["data"]["value"] == 210
    # There is no switch for it any more, and a stale page's "private" is refused, never published.
    assert sam.patch("/api/me", json={"privacy": {"weight": False}}).status_code == 422
    assert weigh_in(sam, 209, share=False).status_code == 422
    assert "weight" not in sam.get("/api/me").get_json()["privacy"]


def test_old_private_weigh_ins_stay_hidden(app, sam, rosa):
    old = weigh_in(sam, 220).get_json()["post"]
    make_private(app, old["id"])
    assert rosa.get(f"/api/posts/{old['id']}").get_json()["data"]["value"] is None
    assert sam.get(f"/api/posts/{old['id']}").get_json()["data"]["value"] == 220
    assert rosa.get("/api/users/sam/dashboard").get_json()["weight"] == []
    # Editing it doesn't publish it, and the next one doesn't say how far away it was.
    edited = sam.patch(f"/api/posts/{old['id']}", json={"data": {"type": "weight", "value": 221, "shareNumber": True}})
    assert edited.status_code == 200
    assert rosa.get(f"/api/posts/{old['id']}").get_json()["data"]["value"] is None
    assert weigh_in(sam, 214).get_json()["post"]["data"]["change"] is None


def test_calories_are_shared_until_hidden(sam, rosa):
    sam.post("/api/posts", json={"title": "Daily calories", "data": {"type": "calories", "consumed": 1800, "target": 2100, "shareNumber": True}})

    def eaten():
        return next(p for p in rosa.get("/api/posts").get_json()["items"] if p["kind"] == "calories")["data"]["consumed"]

    assert eaten() == 1800
    sam.patch("/api/me", json={"privacy": {"calories": False}})
    assert eaten() is None


def test_retroactive_logging(sam):
    when = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    post = weigh_in(sam, 210, occurredAt=when).get_json()["post"]
    assert abs(post["createdAt"] - (datetime.now(UTC) - timedelta(days=2)).timestamp() * 1000) < 5000
    future = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    assert weigh_in(sam, 210, occurredAt=future).status_code == 422


def test_only_owner_edits(sam, rosa):
    post = sam.post("/api/posts", json=WORKOUT).get_json()["post"]
    assert rosa.patch(f"/api/posts/{post['id']}", json={"title": "Hacked"}).status_code == 404
    edited = sam.patch(f"/api/posts/{post['id']}", json={"title": "Push day (heavy)"}).get_json()["post"]
    assert edited["title"] == "Push day (heavy)" and edited["editedAt"]


def test_delete_by_owner_or_admin_only(sam, rosa):
    mine = sam.post("/api/posts", json=WORKOUT).get_json()["post"]
    rosas = weigh_in(rosa, 150).get_json()["post"]
    assert rosa.delete(f"/api/posts/{mine['id']}").status_code == 404
    assert sam.delete(f"/api/posts/{rosas['id']}").status_code == 204  # sam is admin
    assert sam.delete(f"/api/posts/{mine['id']}").status_code == 204


def test_several_reactions_each_toggle(sam, rosa):
    post = sam.post("/api/posts", json=WORKOUT).get_json()["post"]
    url = f"/api/posts/{post['id']}/reaction"
    assert list(rosa.put(url, json={"emoji": "🔥"}).get_json()["reactions"]) == ["🔥"]
    assert set(rosa.put(url, json={"emoji": "💪"}).get_json()["reactions"]) == {"🔥", "💪"}
    assert list(rosa.put(url, json={"emoji": "🔥"}).get_json()["reactions"]) == ["💪"]
    assert rosa.put(url, json={"emoji": "💪"}).get_json()["reactions"] == {}
    kinds = [n["kind"] for n in sam.get("/api/notifications").get_json()["items"]]
    assert kinds.count("reaction") == 1  # told once, not once per emoji
    assert rosa.put(url, json={"emoji": "🍕"}).status_code == 422


def test_comment_notifies_author(sam, rosa):
    post = sam.post("/api/posts", json=WORKOUT).get_json()["post"]
    response = rosa.post(f"/api/posts/{post['id']}/comments", json={"text": "Nice!"})
    assert response.status_code == 201
    kinds = [n["kind"] for n in sam.get("/api/notifications").get_json()["items"]]
    assert "comment" in kinds


def test_feed_pagination_and_filters(sam):
    for value in range(200, 205):
        weigh_in(sam, value)
    sam.post("/api/posts", json=WORKOUT)
    page = sam.get("/api/posts?limit=3&type=weight").get_json()
    assert len(page["items"]) == 3 and page["nextCursor"]
    rest = sam.get("/api/posts", query_string={"limit": 3, "type": "weight", "before": page["nextCursor"]}).get_json()
    assert len(rest["items"]) == 2
    assert {p["kind"] for p in page["items"] + rest["items"]} == {"weight"}


def test_search_finds_exercise_names(sam):
    sam.post("/api/posts", json={**WORKOUT, "caption": ""})
    found = sam.get("/api/search?q=bench").get_json()
    assert found["posts"] and found["exercises"]


def test_chat_message_with_post_ref(sam, rosa):
    post = sam.post("/api/posts", json=WORKOUT).get_json()["post"]
    sent = rosa.post("/api/messages", json={"text": "Look @sam", "postId": post["id"]})
    assert sent.status_code == 201 and sent.get_json()["postRef"] == post["id"]
    assert sam.get("/api/messages").get_json()["items"][-1]["text"] == "Look @sam"
    assert rosa.post("/api/messages", json={"text": ""}).status_code == 422


def test_html_is_stored_as_text(sam):
    post = sam.post("/api/posts", json={**WORKOUT, "caption": "<script>alert(1)</script>"}).get_json()["post"]
    # Stored verbatim; React escapes on render and the CSP blocks inline scripts.
    assert post["caption"] == "<script>alert(1)</script>"


def test_goal_resting_on_a_private_weigh_in_shows_no_numbers(app, sam, rosa):
    make_private(app, weigh_in(sam, 220).get_json()["post"]["id"])
    goal = sam.post("/api/goals", json={"title": "Cut", "kind": "target", "metric": "weight", "targetValue": 210, "isPublic": True}).get_json()["goal"]
    weigh_in(sam, 215)
    theirs = next(g for g in rosa.get("/api/users/sam").get_json()["goals"] if g["id"] == goal["id"])
    assert theirs["hidden"] is True and theirs["current"] is None and theirs["startValue"] is None
    mine = next(g for g in sam.get("/api/goals").get_json()["items"] if g["id"] == goal["id"])
    assert mine["current"] == 215 and "unseen" not in mine


def test_private_calories_hide_meal_item_calories(sam, rosa):
    sam.patch("/api/me", json={"privacy": {"calories": False}})
    meal = {"title": "Lunch", "data": {"type": "meal", "mealType": "lunch", "items": [{"name": "Chicken burrito", "calories": 1000, "amount": "1 large"}]}}
    post = sam.post("/api/posts", json=meal).get_json()["post"]
    seen = rosa.get(f"/api/posts/{post['id']}").get_json()["data"]
    assert seen["items"][0]["name"] == "Chicken burrito"
    assert seen["items"][0]["calories"] is None and seen["caloriesHidden"]
    assert sam.get(f"/api/posts/{post['id']}").get_json()["data"]["items"][0]["calories"] == 1000
    sam.patch("/api/me", json={"privacy": {"calories": True}})
    assert rosa.get(f"/api/posts/{post['id']}").get_json()["data"]["items"][0]["calories"] == 1000


def test_reports_use_only_shared_numbers(app, sam, rosa):
    make_private(app, weigh_in(sam, 220).get_json()["post"]["id"])
    weigh_in(sam, 214, share=True)
    weigh_in(sam, 212, share=True)
    week = rosa.get("/api/users/sam/dashboard").get_json()["reports"]["week"]
    assert week["weightChange"] == -2  # the unshared 220 is left out
    assert sam.get("/api/users/sam/dashboard").get_json()["reports"]["week"]["weightChange"] == -8


def test_editing_a_caption_only_notifies_new_mentions(sam, rosa):
    post = sam.post("/api/posts", json={"title": "Weigh-in", "caption": "thanks @rosa", "data": {"type": "weight", "value": 200}}).get_json()["post"]

    def mention_count():
        return sum(1 for n in rosa.get("/api/notifications").get_json()["items"] if n["kind"] == "mention")

    assert mention_count() == 1
    sam.patch(f"/api/posts/{post['id']}", json={"caption": "thanks @rosa, again"})
    assert mention_count() == 1


def test_forced_password_change_still_reads_me(app, sam):
    from cavvie.extensions import db
    from cavvie.models import User

    with app.app_context():
        user = db.session.scalar(db.select(User).where(User.username == "sam"))
        user.must_change_password = True
        db.session.commit()
    assert sam.get("/api/me").status_code == 200
    assert sam.get("/api/posts").status_code == 403


def test_workout_remembers_its_routine(sam):
    routine = sam.post("/api/routines", json={"name": "Push day", "items": [{"exerciseId": "bench", "sets": 3, "reps": 8}]}).get_json()
    routine = routine.get("routine", routine)
    body = {**WORKOUT, "routineId": int(routine["id"])}
    post = sam.post("/api/posts", json=body).get_json()["post"]
    assert post["routineId"] == routine["id"] and post["data"]["routineName"] == "Push day"
    edited = sam.patch(f"/api/posts/{post['id']}", json={"data": WORKOUT["data"]}).get_json()
    assert edited.get("post", edited)["data"]["routineName"] == "Push day"
    updated = sam.put(f"/api/routines/{routine['id']}", json={"name": "Push day B", "items": [{"exerciseId": "bench", "sets": 4, "reps": 6}, {"exerciseId": "ohp", "sets": 3}], "shared": False})
    assert updated.status_code == 200


def test_typing_reaches_the_group_and_stores_nothing(app, sam, rosa, new_api, monkeypatch):
    sent = []
    monkeypatch.setattr("cavvie.api.chat.push", lambda event, payload, **kw: sent.append((event, payload)))
    before = len(sam.get("/api/messages").get_json()["items"])
    assert rosa.post("/api/typing").status_code == 204
    assert [e for e, _p in sent] == ["typing"]
    assert list(sent[0][1]) == ["userId"]
    assert len(sam.get("/api/messages").get_json()["items"]) == before
    assert new_api().post("/api/typing").status_code == 401
