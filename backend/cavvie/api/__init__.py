"""The JSON API. Every route here requires a signed-in member.

Anyone signed in is trusted (a private group), so most rows are readable by all
members; writes are limited to the row's owner (or an admin where noted).
"""

from __future__ import annotations

from typing import TypeVar

from flask import Blueprint, abort, request
from flask_login import current_user
from pydantic import BaseModel

from ..models import User

bp = Blueprint("api", __name__)

M = TypeVar("M", bound=BaseModel)


@bp.before_request
def require_member():
    if not current_user.is_authenticated:
        abort(401, description="Sign in to continue.")
    # A member with a reset password can still read their own profile; the
    # password change itself lives on the auth blueprint, outside this check.
    if current_user.must_change_password and request.endpoint not in ("api.get_me",):
        abort(403, description="Choose a new password to keep going.")


def me() -> User:
    return current_user._get_current_object()  # type: ignore[attr-defined]


def body(schema: type[M]) -> M:
    """Validate the JSON body. A missing or non-JSON body is a 415/400 from Flask."""
    return schema.model_validate(request.get_json())


def parse_id(value: str | int | None) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        abort(404)


from . import admin, chat, goals, library, media, plans, posts, search, users  # noqa: E402,F401
