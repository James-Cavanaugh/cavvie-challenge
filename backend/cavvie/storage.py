"""Image uploads: validate, strip metadata (GPS included), resize, store.

Every image is decoded and re-encoded, so nothing from the original file
survives except pixels: EXIF, GPS, XMP and embedded thumbnails are dropped.
Storage is a Railway bucket (S3 API) when FLASK_S3_BUCKET is set, otherwise a
local folder (instance/uploads).
"""

from __future__ import annotations

import io
import secrets
from pathlib import Path
from typing import IO

from flask import abort, current_app
from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.datastructures import FileStorage

from .extensions import db
from .models import Upload, User

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "GIF", "MPO"}  # MPO = multi-picture JPEG from some phones
MAX_PIXELS = 40_000_000  # refuse decompression bombs before decoding
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


def _s3():
    import boto3  # imported lazily: local runs never need it

    cfg = current_app.config
    return boto3.client(
        "s3",
        endpoint_url=cfg.get("S3_ENDPOINT_URL") or None,
        region_name=cfg.get("S3_REGION") or "auto",
        aws_access_key_id=cfg.get("S3_ACCESS_KEY_ID"),
        aws_secret_access_key=cfg.get("S3_SECRET_ACCESS_KEY"),
    )


def _local_dir() -> Path:
    path = Path(current_app.config["UPLOAD_DIR"])
    path.mkdir(parents=True, exist_ok=True)
    return path


def process_image(raw: bytes, max_side: int) -> tuple[bytes, int, int]:
    try:
        with Image.open(io.BytesIO(raw)) as probe:
            fmt = probe.format
            probe.verify()  # structural check without a full decode
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError):
        abort(415, description="That file isn't a photo we can read. Use a JPEG, PNG or WebP.")
    if fmt not in ALLOWED_FORMATS:
        abort(415, description="Use a JPEG, PNG or WebP photo.")
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.seek(0)
            img = ImageOps.exif_transpose(img)  # keep the photo upright, then drop EXIF
            img = img.convert("RGBA") if img.mode in ("P", "LA", "RGBA") else img.convert("RGB")
            if img.mode == "RGBA":
                flat = Image.new("RGB", img.size, (12, 12, 12))
                flat.paste(img, mask=img.getchannel("A"))
                img = flat
            img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
            clean = Image.new("RGB", img.size)
            clean.paste(img)  # a fresh image carries no info/metadata dict
            out = io.BytesIO()
            clean.save(out, "WEBP", quality=82, method=4)
            return out.getvalue(), clean.width, clean.height
    except (OSError, Image.DecompressionBombError, ValueError):
        abort(415, description="That photo couldn't be processed. Try another.")


def save_upload(file: FileStorage, user: User) -> Upload:
    cfg = current_app.config
    raw = file.stream.read(cfg["UPLOAD_MAX_BYTES"] + 1)
    if not raw:
        abort(400, description="Choose a photo to upload.")
    if len(raw) > cfg["UPLOAD_MAX_BYTES"]:
        abort(413, description="That photo is over 10 MB. Try a smaller one.")
    data, width, height = process_image(raw, int(cfg["UPLOAD_MAX_SIDE"]))
    key = f"{secrets.token_urlsafe(18)}.webp"
    if cfg.get("S3_BUCKET"):
        _s3().put_object(Bucket=cfg["S3_BUCKET"], Key=f"uploads/{key}", Body=data, ContentType="image/webp")
    else:
        (_local_dir() / key).write_bytes(data)
    upload = Upload(key=key, user_id=user.id, content_type="image/webp", size=len(data), width=width, height=height)
    db.session.add(upload)
    db.session.commit()
    return upload


def open_upload(key: str) -> IO[bytes] | None:
    cfg = current_app.config
    if cfg.get("S3_BUCKET"):
        try:
            obj = _s3().get_object(Bucket=cfg["S3_BUCKET"], Key=f"uploads/{key}")
        except Exception:
            return None
        return obj["Body"]
    path = _local_dir() / key
    return path.open("rb") if path.is_file() else None


def delete_upload(key: str) -> None:
    cfg = current_app.config
    if cfg.get("S3_BUCKET"):
        try:
            _s3().delete_object(Bucket=cfg["S3_BUCKET"], Key=f"uploads/{key}")
        except Exception:
            current_app.logger.warning("Could not delete upload %s from the bucket", key)
        return
    path = _local_dir() / key
    if path.is_file():
        path.unlink()
