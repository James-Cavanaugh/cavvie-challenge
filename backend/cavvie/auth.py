"""Login, signup (invite code), logout and password change.

Hardening, in order of what an attacker would try:
- Brute force: per-IP and per-username rate limits on login; per-IP on signup.
- Username probing: one message for unknown user and wrong password, and a dummy
  Argon2 verification so both take the same time.
- Session fixation: the session is cleared on login and on logout.
- Stolen cookies: the remember cookie carries User.session_version; changing the
  password or an admin sign-out bumps it and every old cookie stops working.
- CSRF: every state-changing request carries the X-CSRFToken header (Flask-WTF);
  cookies are HttpOnly and SameSite=Lax, and Secure in production.
- Invite codes are stored hashed and compared after hashing.
"""

from __future__ import annotations

from flask import Blueprint, Flask, abort, current_app, jsonify, request, session
from flask_login import current_user, login_required, login_user, logout_user
from flask_wtf.csrf import generate_csrf
from sqlalchemy import func, select

from .extensions import db, limiter, login_manager
from .models import InviteCode, User, utcnow
from .schemas import LoginIn, PasswordChangeIn, SignupIn
from .security import hash_invite_code, hash_password, needs_rehash, password_problem, verify_password
from .serializers import user_me

bp = Blueprint("auth", __name__)

BAD_LOGIN = "That username and password don't match."


def init_login(app: Flask) -> None:
    login_manager.session_protection = "basic"

    @login_manager.user_loader
    def load_user(token: str) -> User | None:
        try:
            raw_id, raw_version = token.split(":", 1)
            user = db.session.get(User, int(raw_id))
        except (ValueError, TypeError):
            return None
        if user is None or str(user.session_version) != raw_version or not user.active:
            return None
        return user

    @login_manager.unauthorized_handler
    def unauthorized():
        return jsonify(error="Unauthorized", message="Sign in to continue."), 401


def _username_key() -> str:
    # Rate-limit key for "this account", independent of the caller's IP.
    data = request.get_json(silent=True) if request.is_json else None
    name = str((data or {}).get("username", ""))[:64].strip().lower()
    return f"login-user:{name}"


def _session_payload(user: User | None):
    return {"user": user_me(user) if user else None, "csrfToken": generate_csrf()}


def _login(user: User, remember: bool) -> None:
    session.clear()  # new session id: nothing from before the login survives
    session.permanent = True
    login_user(user, remember=remember)
    user.last_login_at = utcnow()
    db.session.commit()


@bp.get("/session")
def get_session():
    """Who am I, plus a CSRF token. Called on every app load."""
    user = current_user if current_user.is_authenticated else None
    return _session_payload(user)


@bp.post("/login")
@limiter.limit("8 per minute; 40 per hour")
@limiter.limit("10 per 15 minutes", key_func=_username_key)
def login():
    data = LoginIn.model_validate(request.get_json())
    username = data.username.strip().lower()
    user = db.session.scalar(select(User).where(func.lower(User.username) == username))
    ok = verify_password(user.password_hash if user else None, data.password)
    if not ok or user is None:
        abort(401, description=BAD_LOGIN)
    if not user.active:
        abort(403, description="This account is turned off. Ask an admin to turn it back on.")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    _login(user, data.remember)
    return _session_payload(user)


@bp.post("/signup")
@limiter.limit("20 per hour; 60 per day")  # a whole family may join from one network
def signup():
    data = SignupIn.model_validate(request.get_json())
    now = utcnow()
    invite = db.session.scalar(select(InviteCode).where(InviteCode.code_hash == hash_invite_code(data.inviteCode)))
    if invite is None or not invite.usable(now):
        abort(400, description="That invite code isn't valid. Check it with whoever sent it.")
    problem = password_problem(data.password, data.username)
    if problem:
        abort(422, description=problem)
    taken = db.session.scalar(select(User.id).where(func.lower(User.username) == data.username))
    if taken is not None:
        abort(409, description="That username is taken. Try another.")

    is_first = db.session.scalar(select(func.count(User.id))) == 0
    user = User(
        username=data.username,
        display_name=data.displayName,
        password_hash=hash_password(data.password),
        is_admin=is_first,  # the very first account runs the group
        timezone=data.timezone or "UTC",
        phone=data.phone,
        hue=sum(map(ord, data.username)) * 37 % 360,
        invite_id=invite.id,
    )
    invite.uses += 1
    db.session.add(user)
    db.session.commit()
    _login(user, remember=True)
    current_app.logger.info("New account %s via invite %s", user.username, invite.hint)
    return _session_payload(user), 201


@bp.post("/logout")
def logout():
    # Clear first: logout_user() then marks the remember cookie for deletion,
    # and clearing afterwards would erase that mark and keep the user signed in.
    session.clear()
    logout_user()
    return _session_payload(None)


@bp.post("/password")
@login_required
@limiter.limit("5 per 15 minutes")
def change_password():
    data = PasswordChangeIn.model_validate(request.get_json())
    user: User = current_user._get_current_object()  # type: ignore[attr-defined]
    if not verify_password(user.password_hash, data.currentPassword):
        abort(403, description="Your current password isn't right.")
    problem = password_problem(data.newPassword, user.username)
    if problem:
        abort(422, description=problem)
    user.password_hash = hash_password(data.newPassword)
    user.must_change_password = False
    user.session_version += 1  # sign out every other device
    db.session.commit()
    _login(user, remember=True)
    return _session_payload(user)
