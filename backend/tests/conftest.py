import os

import pytest

from cavvie import create_app
from cavvie.cli import make_invite, seed_library
from cavvie.extensions import db, limiter
from cavvie.models import User
from cavvie.security import hash_password

PASSWORD = "correct horse battery"


def pytest_configure(config):
    config.addinivalue_line("markers", "config(**settings): extra test_config")


# Foreign keys on SQLite are switched on by the app itself (cavvie/extensions.py),
# so the tests run with exactly the enforcement the local database gets.


@pytest.fixture
def app(request, tmp_path):
    test_config = {
        "TESTING": True,
        "SECRET_KEY": "x" * 32,
        # A new in-memory SQLite database per app. TEST_DATABASE_URL may name a
        # throwaway PostgreSQL database instead: every table is dropped afterwards.
        "SQLALCHEMY_DATABASE_URI": os.environ.get("TEST_DATABASE_URL", "sqlite://"),
        "RATELIMIT_ENABLED": False,
        "UPLOAD_DIR": str(tmp_path / "uploads"),
        "BACKUP_DIR": str(tmp_path / "backups"),
        "FRONTEND_DIST": str(tmp_path / "dist"),
    }
    marker = request.node.get_closest_marker("config")
    if marker is not None:
        test_config.update(marker.kwargs)
    app = create_app(test_config)
    with app.app_context():
        db.create_all()
        seed_library()
    if app.config["RATELIMIT_ENABLED"]:
        limiter.reset()  # the limiter object is shared between test apps
    yield app
    with app.app_context():
        db.drop_all()
        db.engine.dispose()


def _add_user(app, username, *, admin=False, **extra):
    with app.app_context():
        user = User(username=username, display_name=username.title(), password_hash=hash_password(PASSWORD), is_admin=admin, **extra)
        db.session.add(user)
        db.session.commit()
        return user.id


@pytest.fixture
def make_user(app):
    return lambda username, **kw: _add_user(app, username, **kw)


@pytest.fixture
def invite(app):
    with app.app_context():
        return make_invite("test", max_uses=5, days=7)


class ApiClient:
    """A test client that behaves like the SPA: it fetches and sends the CSRF token."""

    def __init__(self, client):
        self.client = client
        self.token = client.get("/api/auth/session").get_json()["csrfToken"]

    def _send(self, method, url, **kw):
        headers = kw.pop("headers", {})
        headers.setdefault("X-CSRFToken", self.token)
        response = getattr(self.client, method)(url, headers=headers, **kw)
        data = response.get_json(silent=True)
        if isinstance(data, dict) and "csrfToken" in data:
            self.token = data["csrfToken"]
        return response

    def get(self, url, **kw):
        return self.client.get(url, **kw)

    def post(self, url, **kw):
        return self._send("post", url, **kw)

    def put(self, url, **kw):
        return self._send("put", url, **kw)

    def patch(self, url, **kw):
        return self._send("patch", url, **kw)

    def delete(self, url, **kw):
        return self._send("delete", url, **kw)

    def login(self, username, password=PASSWORD):
        return self.post("/api/auth/login", json={"username": username, "password": password})


@pytest.fixture
def api(app):
    return ApiClient(app.test_client())


@pytest.fixture
def new_api(app):
    return lambda: ApiClient(app.test_client())


@pytest.fixture
def sam(app, make_user, new_api):
    make_user("sam", admin=True)
    client = new_api()
    assert client.login("sam").status_code == 200
    return client


@pytest.fixture
def rosa(app, make_user, new_api):
    make_user("rosa")
    client = new_api()
    assert client.login("rosa").status_code == 200
    return client
