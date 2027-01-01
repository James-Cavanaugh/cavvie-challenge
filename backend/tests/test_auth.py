import pytest

from cavvie.extensions import db
from cavvie.models import InviteCode, User
from conftest import PASSWORD


def signup(api, invite, **over):
    payload = {
        "username": "newbie",
        "displayName": "New Person",
        "password": "a long enough phrase",
        "passwordConfirm": "a long enough phrase",
        "inviteCode": invite,
        "phone": "(312) 555-0142",
    }
    payload.update(over)
    return api.post("/api/auth/signup", json=payload)


def test_signup_with_invite_logs_in(api, invite):
    response = signup(api, invite)
    assert response.status_code == 201
    assert response.get_json()["user"]["handle"] == "newbie"
    assert response.get_json()["user"]["isAdmin"] is True  # first account runs the group
    assert api.get("/api/bootstrap").status_code == 200


def test_signup_needs_a_phone_number(api, invite):
    assert signup(api, invite, phone="").status_code == 422
    assert signup(api, invite, phone="555-0142").status_code == 422
    assert signup(api, invite, phone=None).status_code == 422
    assert signup(api, invite).get_json()["user"]["phone"] == "+13125550142"
    assert api.patch("/api/me", json={"phone": "+44 7700 900123"}).get_json()["phone"] == "+447700900123"
    assert api.patch("/api/me", json={"phone": "nope"}).status_code == 422


def test_members_see_phone_numbers_until_someone_leaves(app, sam, make_user):
    gone = make_user("gone", phone="+13125550199")

    def seen():
        return next(u for u in sam.get("/api/bootstrap").get_json()["users"] if u["handle"] == "gone")

    assert seen()["phone"] == "+13125550199"
    with app.app_context():
        db.session.get(User, gone).active = False
        db.session.commit()
    assert "phone" not in seen()
    assert app.test_client().get("/api/bootstrap").status_code == 401


def test_signup_accepts_code_without_dashes_or_case(api, invite):
    assert signup(api, invite.replace("-", "").lower()).status_code == 201


def test_signup_rejects_bad_invite(api):
    response = signup(api, "AAAA-BBBB-CCCC")
    assert response.status_code == 400
    assert "invite" in response.get_json()["message"]


def test_signup_rejects_revoked_and_used_up_invites(app, api, invite):
    with app.app_context():
        row = db.session.scalars(db.select(InviteCode)).one()
        row.max_uses = 1
        db.session.commit()
    assert signup(api, invite).status_code == 201
    assert signup(api, invite, username="second").status_code == 400


def test_signup_password_rules(api, invite):
    assert signup(api, invite, passwordConfirm="something else entirely").status_code == 422
    for refused in ("7 chars", "Password", "sunshine"):  # one too short, two too easy
        assert signup(api, invite, password=refused, passwordConfirm=refused).status_code == 422
    weak = signup(api, invite, password="newbie-is-me-123", passwordConfirm="newbie-is-me-123")
    assert weak.status_code == 422 and "username" in weak.get_json()["message"]
    assert signup(api, invite, password="blue owl", passwordConfirm="blue owl").status_code == 201  # exactly 8


def test_signup_username_rules(api, invite, make_user):
    make_user("taken")
    assert signup(api, invite, username="taken").status_code == 409
    assert signup(api, invite, username="Has Space").status_code == 422
    assert signup(api, invite, extra="nope").status_code == 422


def test_password_is_argon2id(app, api, invite):
    signup(api, invite)
    with app.app_context():
        user = db.session.scalars(db.select(User)).one()
        assert user.password_hash.startswith("$argon2id$")


def test_login_same_message_for_unknown_user_and_wrong_password(api, make_user):
    make_user("sam")
    wrong = api.login("sam", "not the password")
    unknown = api.login("nobody", "not the password")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.get_json()["message"] == unknown.get_json()["message"]


def test_login_is_case_insensitive_and_sets_persistent_cookie(api, make_user):
    make_user("sam")
    response = api.login("SAM")
    assert response.status_code == 200
    cookies = response.headers.getlist("Set-Cookie")
    session_cookie = next(c for c in cookies if c.startswith("cavvie_session="))
    assert "Expires=" in session_cookie and "HttpOnly" in session_cookie and "SameSite=Lax" in session_cookie
    assert any(c.startswith("cavvie_remember=") for c in cookies)


def test_state_changes_require_csrf_token(sam):
    response = sam.client.post("/api/posts", json={"title": "x", "data": {"type": "weight", "value": 200}})
    assert response.status_code == 400
    assert response.get_json()["code"] == "csrf"


def test_api_requires_login(api):
    response = api.get("/api/bootstrap")
    assert response.status_code == 401
    assert response.is_json


def test_logout(sam):
    assert sam.post("/api/auth/logout").status_code == 200
    assert sam.get("/api/bootstrap").status_code == 401


def test_password_change_signs_out_other_devices(make_user, new_api):
    make_user("sam")
    laptop, phone = new_api(), new_api()
    laptop.login("sam")
    phone.login("sam")
    response = laptop.post(
        "/api/auth/password",
        json={"currentPassword": PASSWORD, "newPassword": "a brand new phrase", "newPasswordConfirm": "a brand new phrase"},
    )
    assert response.status_code == 200
    assert laptop.get("/api/bootstrap").status_code == 200
    assert phone.get("/api/bootstrap").status_code == 401
    assert new_api().login("sam", "a brand new phrase").status_code == 200


def test_password_change_needs_current_password(sam):
    response = sam.post(
        "/api/auth/password",
        json={"currentPassword": "wrong one", "newPassword": "a brand new phrase", "newPasswordConfirm": "a brand new phrase"},
    )
    assert response.status_code == 403


def test_inactive_account_cannot_log_in(api, make_user):
    make_user("gone", active=False)
    assert api.login("gone").status_code == 403


@pytest.mark.config(RATELIMIT_ENABLED=True)
def test_login_is_rate_limited_per_ip(make_user, api):
    make_user("sam")
    statuses = [api.login("sam", "wrong password").status_code for _ in range(9)]
    assert statuses[:8] == [401] * 8
    assert statuses[8] == 429


@pytest.mark.config(RATELIMIT_ENABLED=True, CLIENT_IP_HEADER="X-Real-IP")
def test_limits_follow_the_visitor_not_the_proxy(make_user, api):
    def attempt(i, visitor):
        return api.post(
            "/api/auth/login",
            json={"username": f"nobody{i}", "password": "wrong password"},
            environ_base={"REMOTE_ADDR": f"10.0.0.{i}"},
            headers={"X-Real-IP": visitor},
        ).status_code

    assert [attempt(i, "203.0.113.7") for i in range(9)] == [401] * 8 + [429]
    assert attempt(9, "203.0.113.8") == 401


@pytest.mark.config(RATELIMIT_ENABLED=True)
def test_login_is_rate_limited_per_username_across_ips(make_user, api):
    make_user("sam")
    statuses = [
        api.post(
            "/api/auth/login",
            json={"username": "sam", "password": "wrong password"},
            environ_base={"REMOTE_ADDR": f"10.0.0.{i}"},
        ).status_code
        for i in range(11)
    ]
    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429


@pytest.mark.config(RATELIMIT_ENABLED=True)
def test_signup_is_rate_limited(api, invite):
    statuses = [signup(api, invite, username=f"user{i}").status_code for i in range(21)]
    assert 429 not in statuses[:20]
    assert statuses[-1] == 429


def test_new_members_share_everything(api, invite):
    assert all(signup(api, invite).get_json()["user"]["privacy"].values())


def test_new_members_get_the_setup_questions_once(api, invite):
    assert signup(api, invite).get_json()["user"]["setupDone"] is False
    assert api.patch("/api/me", json={"heightIn": 70, "nutrition": {"birthYear": 1990, "sex": "male"}}).get_json()["setupDone"] is False
    assert api.patch("/api/me", json={"setupDone": True}).get_json()["setupDone"] is True
    assert api.get("/api/bootstrap").get_json()["me"]["setupDone"] is True
    # Settings can ask for them again.
    assert api.patch("/api/me", json={"setupDone": False}).get_json()["setupDone"] is False
