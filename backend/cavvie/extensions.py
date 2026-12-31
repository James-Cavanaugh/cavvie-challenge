"""Unbound extension objects. The factory in cavvie/__init__.py binds them."""

import sqlite3

from flask import current_app, request
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_login import LoginManager
from flask_migrate import Migrate
from flask_socketio import SocketIO
from flask_sqlalchemy import SQLAlchemy
from flask_wtf.csrf import CSRFProtect
from sqlalchemy import MetaData, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    # Named constraints so Alembic can alter or drop them later (and batch-copy on SQLite).
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


@event.listens_for(Engine, "connect")
def _sqlite_foreign_keys(dbapi_connection, _record) -> None:
    """SQLite ignores foreign keys (and so every ondelete="CASCADE") unless each
    connection turns them on. Without this, deleting a goal or post on the local
    database leaves its check-ins or reactions behind, and SQLite hands the freed id
    to the next new row, which then inherits them. PostgreSQL always enforces them."""
    if isinstance(dbapi_connection, sqlite3.Connection):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")


db = SQLAlchemy(model_class=Base)
migrate = Migrate()
csrf = CSRFProtect()
login_manager = LoginManager()
# Limits are declared per route (auth only); storage comes from RATELIMIT_STORAGE_URI.
def client_address() -> str:
    """Who a rate limit counts. Behind Railway's edge the last proxy address changes from request to
    request, so the limits would never add up. CLIENT_IP_HEADER names the header with the visitor's own."""
    header = current_app.config.get("CLIENT_IP_HEADER")
    return (request.headers.get(header) if header else None) or get_remote_address()


limiter = Limiter(key_func=client_address, default_limits=[])
socketio = SocketIO()
