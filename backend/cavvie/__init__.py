"""Cavvie Challenge: application factory.

Configuration comes from FLASK_* environment variables (a git-ignored `.env`
locally, Railway variables in production). See `.env.example`.
"""

from __future__ import annotations

import logging
import os
from datetime import timedelta
from pathlib import Path
from typing import Any

from flask import Flask
from werkzeug.middleware.proxy_fix import ProxyFix

from .extensions import csrf, db, limiter, login_manager, migrate, socketio

REQUIRED_SETTINGS = ("SECRET_KEY", "SQLALCHEMY_DATABASE_URI")

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_FRONTEND_DIST = BACKEND_DIR.parent / "frontend" / "dist"


def _normalise_db_url(url: str) -> str:
    # Railway hands out postgres:// or postgresql:// URLs; SQLAlchemy 2.1 maps
    # postgresql:// to psycopg 3, which is what requirements.txt installs.
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    return url


def create_app(test_config: dict[str, Any] | None = None) -> Flask:
    app = Flask(__name__, instance_relative_config=True, static_folder=None)

    app.config.from_mapping(
        # Logins persist: the session cookie lasts 30 days and the remember
        # cookie 60, both revoked server-side by bumping User.session_version.
        PERMANENT_SESSION_LIFETIME=timedelta(days=30),
        REMEMBER_COOKIE_DURATION=timedelta(days=60),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        REMEMBER_COOKIE_HTTPONLY=True,
        REMEMBER_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_NAME="cavvie_session",
        REMEMBER_COOKIE_NAME="cavvie_remember",
        # CSRF tokens live as long as the session instead of one hour.
        WTF_CSRF_TIME_LIMIT=None,
        WTF_CSRF_SSL_STRICT=True,
        MAX_CONTENT_LENGTH=12 * 1024 * 1024,  # uploads are capped at 10 MB; JSON far below
        UPLOAD_MAX_BYTES=10 * 1024 * 1024,
        UPLOAD_MAX_SIDE=2048,
        UPLOAD_DIR=None,  # default: <instance>/uploads
        BACKUP_DIR=None,  # default: <instance>/backups
        BACKUP_KEEP=14,
        S3_BUCKET=None,
        S3_ENDPOINT_URL=None,
        S3_REGION="auto",
        S3_ACCESS_KEY_ID=None,
        S3_SECRET_ACCESS_KEY=None,
        # Web Push (phone and desktop notifications). Generate with `flask vapid-keys`.
        VAPID_PUBLIC_KEY=None,
        VAPID_PRIVATE_KEY=None,
        VAPID_SUBJECT=None,  # mailto: or https: contact for push services, e.g. mailto:admin@example.org
        RATELIMIT_STORAGE_URI="memory://",
        RATELIMIT_HEADERS_ENABLED=True,
        PROXY_FIX=0,  # number of trusted proxies in front of the app (Railway: 1)
        CLIENT_IP_HEADER=None,  # header the host puts the visitor's address in (Railway: X-Real-IP)
        FRONTEND_DIST=str(DEFAULT_FRONTEND_DIST),
        SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True},
    )
    app.config.from_prefixed_env()  # FLASK_SECRET_KEY -> SECRET_KEY, JSON-parsed
    if test_config is not None:
        app.config.from_mapping(test_config)

    missing = [key for key in REQUIRED_SETTINGS if not app.config.get(key)]
    if missing:
        raise RuntimeError(
            "Missing settings: "
            + ", ".join(f"FLASK_{key}" for key in missing)
            + ". Copy backend/.env.example to backend/.env (or run `python run.py setup`)."
        )
    if len(str(app.config["SECRET_KEY"])) < 32 and not app.testing:
        raise RuntimeError("FLASK_SECRET_KEY must be at least 32 characters (python -c \"import secrets; print(secrets.token_hex())\").")
    app.config["SQLALCHEMY_DATABASE_URI"] = _normalise_db_url(app.config["SQLALCHEMY_DATABASE_URI"])

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    if not app.config.get("UPLOAD_DIR"):
        app.config["UPLOAD_DIR"] = str(Path(app.instance_path) / "uploads")
    if not app.config.get("BACKUP_DIR"):
        app.config["BACKUP_DIR"] = str(Path(app.instance_path) / "backups")

    proxies = int(app.config.get("PROXY_FIX") or 0)
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies, x_proto=proxies, x_host=proxies)  # type: ignore[method-assign]

    if not app.debug and not app.testing:
        logging.basicConfig(level=logging.INFO)
        if os.environ.get("RAILWAY_ENVIRONMENT") and not app.config.get("S3_BUCKET"):
            # Railway's disk is wiped on every deploy: photos and local backups would vanish.
            app.logger.warning(
                "FLASK_S3_BUCKET is not set. Photos and backups are being written to the "
                "container's disk and will be lost on the next deploy. Attach a Railway bucket."
            )

    db.init_app(app)
    migrate.init_app(app, db, render_as_batch=True)
    csrf.init_app(app)
    login_manager.init_app(app)
    limiter.init_app(app)
    socketio.init_app(
        app,
        async_mode="threading",
        # Same origin only: the SPA is served by this app.
        cors_allowed_origins=app.config.get("SOCKETIO_CORS_ORIGINS") or None,
        manage_session=False,
        # waitress (local runs) can't hold WebSockets: run.py turns upgrades off so
        # clients stay on long-polling. gunicorn with threads (Railway) upgrades.
        allow_upgrades=app.config.get("SOCKETIO_ALLOW_UPGRADES", True),
    )

    from . import auth, errors, feed, security, sockets, spa
    from .api import bp as api_bp
    from .cli import register_cli

    errors.register_error_handlers(app)
    security.install_security_headers(app)
    auth.init_login(app)
    app.register_blueprint(auth.bp, url_prefix="/api/auth")
    app.register_blueprint(api_bp, url_prefix="/api")
    app.register_blueprint(feed.bp, url_prefix="/api")
    sockets.register(socketio)
    register_cli(app)

    @app.get("/api/health")
    def health():
        """Liveness for the host's health check: the app is up and the database answers."""
        from sqlalchemy import text

        db.session.execute(text("SELECT 1"))
        return {"ok": True}

    spa.register(app)  # last: catch-all for client-side routes

    return app
