"""Photo upload and download. Photos are members-only: there are no public URLs."""

from __future__ import annotations

import re

from flask import Response, abort, request, stream_with_context
from sqlalchemy import select

from ..extensions import db, limiter
from ..models import Upload
from ..storage import open_upload, save_upload
from . import bp, me

KEY_RE = re.compile(r"^[A-Za-z0-9_-]{20,40}\.webp$")


@bp.post("/uploads")
@limiter.limit("30 per hour")
def upload():
    file = request.files.get("file")
    if file is None:
        abort(400, description="Choose a photo to upload.")
    item = save_upload(file, me())
    return {"key": item.key, "url": f"/api/media/{item.key}", "width": item.width, "height": item.height}, 201


@bp.get("/media/<key>")
def media(key: str):
    if not KEY_RE.match(key) or db.session.scalar(select(Upload.id).where(Upload.key == key)) is None:
        abort(404)
    stream = open_upload(key)
    if stream is None:
        abort(404)

    def chunks():
        try:
            while chunk := stream.read(64 * 1024):
                yield chunk
        finally:
            stream.close()

    response = Response(stream_with_context(chunks()), mimetype="image/webp")
    # Keys are random and never reused: safe to cache, but only in this browser.
    response.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    return response
