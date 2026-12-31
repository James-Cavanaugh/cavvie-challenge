"""JSON errors for everything under /api/. Never HTML, never exception text."""

from __future__ import annotations

import logging

from flask import Flask, jsonify, request
from flask_wtf.csrf import CSRFError
from pydantic import ValidationError
from werkzeug.exceptions import HTTPException, InternalServerError

log = logging.getLogger(__name__)


def _wants_json() -> bool:
    return request.path.startswith("/api/") or request.path.startswith("/socket.io")


def _friendly(errors: list[dict]) -> list[dict]:
    out = []
    for err in errors:
        loc = [str(part) for part in err.get("loc", ())]
        msg = err.get("msg", "Invalid value.")
        # Pydantic prefixes custom validator messages with "Value error, ".
        if msg.startswith("Value error, "):
            msg = msg[len("Value error, ") :]
        out.append({"field": ".".join(loc), "message": msg})
    return out


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(ValidationError)
    def validation_error(exc: ValidationError):
        errors = _friendly(exc.errors(include_input=False, include_url=False, include_context=False))
        message = errors[0]["message"] if errors else "Some fields need another look."
        return jsonify(error="Unprocessable Entity", message=message, fields=errors), 422

    @app.errorhandler(CSRFError)
    def csrf_error(exc: CSRFError):
        if _wants_json():
            return jsonify(error="Bad Request", message="Your session expired. Reload the page and try again.", code="csrf"), 400
        return exc

    @app.errorhandler(HTTPException)
    def http_error(exc: HTTPException):
        if not _wants_json():
            return exc
        status = exc.code or 500
        message = exc.description if status < 500 else "Something went wrong on our side."
        if status == 429:
            message = "Too many tries. Wait a few minutes and try again."
        # Flask-Limiter adds Retry-After and the rate-limit headers itself.
        return jsonify(error=exc.name, message=message), status

    @app.errorhandler(Exception)
    def unhandled(exc: Exception):
        if isinstance(exc, HTTPException):
            return http_error(exc)
        log.exception("Unhandled error on %s %s", request.method, request.path)
        if _wants_json():
            return jsonify(error="Internal Server Error", message="Something went wrong on our side."), 500
        return InternalServerError()
