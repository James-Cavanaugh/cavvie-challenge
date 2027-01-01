"""Password hashing (Argon2id), invite codes, and HTTP security headers."""

from __future__ import annotations

import hashlib
import hmac
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from flask import Flask, Response, request

# argon2-cffi defaults are RFC 9106's "low memory" profile for Argon2id
# (t=3, m=64 MiB, p=4): strong, and fast enough for a small group's logins.
_hasher = PasswordHasher()
# Verified against when the username does not exist, so a miss costs the same time as a hit.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))

PASSWORD_MIN = 8  # the forms say so too: frontend/src/lib/password.ts
PASSWORD_MAX = 256

# The most common passwords that still meet the length rule. Not exhaustive; length does most of the work.
_COMMON = {
    "password", "password1", "passw0rd", "p@ssw0rd", "p@ssword", "12345678", "123456789", "87654321", "987654321",
    "qwertyui", "qwerty12", "qwerty123", "1q2w3e4r", "1qaz2wsx", "q1w2e3r4", "asdfghjk", "asdfghjkl", "zaq12wsx",
    "iloveyou", "iloveyou1", "sunshine", "princess", "football", "football1", "baseball", "baseball1", "superman",
    "trustno1", "welcome1", "letmein1", "abcd1234", "abc12345", "a1b2c3d4", "starwars", "whatever", "computer",
    "michelle", "jennifer", "corvette", "mercedes", "liverpool", "charlie1", "monkey123", "admin123", "changeme",
    "dragon123", "shadow123", "master123", "pokemon1", "basketball", "test1234", "internet",
    "password123", "password1234", "1234567890", "qwertyuiop", "iloveyou12", "letmein123",
    "welcome123", "abc1234567", "passw0rd123", "football123", "baseball123", "qwerty1234",
    "1q2w3e4r5t", "changeme123", "trustno1234", "1234512345", "0987654321", "1111111111",
}


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(stored_hash: str | None, password: str) -> bool:
    """Constant-ish time: always runs one Argon2 verification."""
    try:
        return _hasher.verify(stored_hash or _DUMMY_HASH, password) and stored_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(stored_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(stored_hash)
    except InvalidHashError:
        return True


def password_problem(password: str, username: str = "") -> str | None:
    """Human-readable reason a password is refused, or None."""
    if len(password) < PASSWORD_MIN:
        return f"Use at least {PASSWORD_MIN} characters."
    if len(password) > PASSWORD_MAX:
        return f"Use at most {PASSWORD_MAX} characters."
    lowered = password.lower()
    if lowered in _COMMON or len(set(password)) < 4:
        return "That password is too easy to guess. Try a short phrase instead."
    if username and username.lower() in lowered:
        return "Don't include your username in your password."
    return None


# ---------- Invite codes ----------

_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O/1/I/L: easy to read aloud


def new_invite_code() -> str:
    raw = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(12))
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"


def normalize_invite_code(code: str) -> str:
    return "".join(ch for ch in code.upper() if ch.isalnum())


def hash_invite_code(code: str) -> str:
    return hashlib.sha256(normalize_invite_code(code).encode()).hexdigest()


def codes_match(a: str, b: str) -> bool:
    return hmac.compare_digest(a, b)


def temporary_password() -> str:
    return "-".join(secrets.token_urlsafe(4) for _ in range(3))


# ---------- Headers ----------


def install_security_headers(app: Flask) -> None:
    @app.after_request
    def _headers(response: Response) -> Response:
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        if not app.debug:
            # The SPA is self-hosted: scripts, styles and fonts only from this origin.
            # Images allow data:/blob: for the in-browser photo preview.
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                "font-src 'self'; connect-src 'self' ws: wss:; object-src 'none'; "
                "base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
            )
        if request.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        if app.config.get("SESSION_COOKIE_SECURE"):
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
        return response
