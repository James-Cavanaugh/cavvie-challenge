"""Database backups: a gzipped JSON snapshot of every table.

Portable between SQLite and PostgreSQL, so a production backup restores on a
laptop. Snapshots go to BACKUP_DIR and, when a bucket is configured, to
`backups/` in the bucket. Only the newest BACKUP_KEEP are kept in each place.

Schedule `flask backup` daily (a Railway cron service; see docs/DEPLOYMENT.md).
Restore with `flask restore <file>` into an empty, migrated database.
"""

from __future__ import annotations

import gzip
import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from flask import current_app
from sqlalchemy import Date, DateTime, func, select, text

from .extensions import db

FORMAT = "cavvie-backup/1"


def _encode(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def snapshot() -> dict[str, Any]:
    tables: dict[str, list[dict[str, Any]]] = {}
    for table in db.metadata.sorted_tables:
        rows = db.session.execute(select(table)).mappings().all()
        tables[table.name] = [{k: _encode(v) for k, v in row.items()} for row in rows]
    return {"format": FORMAT, "createdAt": datetime.now(UTC).isoformat(), "tables": tables}


def _backup_dir() -> Path:
    path = Path(current_app.config["BACKUP_DIR"])
    path.mkdir(parents=True, exist_ok=True)
    return path


def run_backup() -> dict[str, Any]:
    data = gzip.compress(json.dumps(snapshot(), separators=(",", ":")).encode())
    name = f"cavvie-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}.json.gz"
    (_backup_dir() / name).write_bytes(data)
    keep = int(current_app.config.get("BACKUP_KEEP") or 14)
    for old in sorted(_backup_dir().glob("cavvie-*.json.gz"))[:-keep]:
        old.unlink()
    uploaded = False
    if current_app.config.get("S3_BUCKET"):
        from .storage import _s3

        client = _s3()
        bucket = current_app.config["S3_BUCKET"]
        client.put_object(Bucket=bucket, Key=f"backups/{name}", Body=data, ContentType="application/gzip")
        listed = client.list_objects_v2(Bucket=bucket, Prefix="backups/").get("Contents", [])
        for obj in sorted(listed, key=lambda o: o["Key"])[:-keep]:
            client.delete_object(Bucket=bucket, Key=obj["Key"])
        uploaded = True
    return {"name": name, "bytes": len(data), "uploaded": uploaded}


def fetch(name: str) -> Path:
    """A backup as a local file: the file itself, or one downloaded from the bucket by its name."""
    path = Path(name)
    if path.is_file():
        return path
    if not current_app.config.get("S3_BUCKET"):
        raise ValueError(f"There is no file called {name}.")
    from botocore.exceptions import ClientError

    from .storage import _s3

    try:
        found = _s3().get_object(Bucket=current_app.config["S3_BUCKET"], Key=f"backups/{path.name}")
    except ClientError as exc:
        raise ValueError(f"There is no backup called {path.name} in the bucket.") from exc
    path = _backup_dir() / path.name
    path.write_bytes(found["Body"].read())
    return path


def list_backups() -> list[dict[str, Any]]:
    """Newest first. From the bucket when there is one: the server's own disk doesn't outlive a deploy."""
    if current_app.config.get("S3_BUCKET"):
        from botocore.exceptions import BotoCoreError, ClientError

        from .storage import _s3

        try:
            listed = _s3().list_objects_v2(Bucket=current_app.config["S3_BUCKET"], Prefix="backups/").get("Contents", [])
            return [{"name": o["Key"].removeprefix("backups/"), "bytes": o["Size"]} for o in sorted(listed, key=lambda o: o["Key"], reverse=True)]
        except (BotoCoreError, ClientError):  # the rest of the admin page still works
            current_app.logger.exception("Could not list the backups in the bucket")
    out = []
    for path in sorted(_backup_dir().glob("cavvie-*.json.gz"), reverse=True):
        out.append({"name": path.name, "bytes": path.stat().st_size})
    return out


def restore(path: Path) -> dict[str, int]:
    payload = json.loads(gzip.decompress(path.read_bytes()))
    if payload.get("format") != FORMAT:
        raise ValueError("Not a Cavvie backup file.")
    for table in db.metadata.sorted_tables:
        if db.session.scalar(select(func.count()).select_from(table)):
            raise ValueError(f"Table {table.name} isn't empty. Restore into a fresh database.")
    counts: dict[str, int] = {}
    # Foreign keys that close a cycle (invite_code.created_by_id <-> user.invite_id)
    # are inserted empty and filled in once every table is loaded.
    deferred: list[tuple[Any, str, int, Any]] = []
    with db.session.begin_nested():
        for table in db.metadata.sorted_tables:
            cyclic = {fk.parent.name for fk in table.foreign_keys if fk.use_alter}
            rows = payload["tables"].get(table.name, [])
            converted = []
            for row in rows:
                item = {}
                for column in table.columns:
                    if column.name not in row:
                        continue
                    value = row[column.name]
                    if value is not None and isinstance(column.type, DateTime):
                        value = datetime.fromisoformat(value)
                    elif value is not None and isinstance(column.type, Date):
                        value = date.fromisoformat(value)
                    if column.name in cyclic and value is not None:
                        deferred.append((table, column.name, row["id"], value))
                        value = None
                    item[column.name] = value
                converted.append(item)
            if converted:
                db.session.execute(table.insert(), converted)
            counts[table.name] = len(converted)
        for table, column, row_id, value in deferred:
            db.session.execute(table.update().where(table.c.id == row_id).values({column: value}))
    if db.engine.dialect.name == "postgresql":
        # Inserting explicit ids leaves sequences behind: move each past its max id.
        for table in db.metadata.sorted_tables:
            if "id" in table.columns:
                max_id = db.session.scalar(select(func.max(table.c.id))) or 0
                db.session.execute(
                    text("SELECT setval(pg_get_serial_sequence(:t, 'id'), :v, false)"),
                    {"t": f'"{table.name}"', "v": max_id + 1},
                )
    db.session.commit()
    return counts
