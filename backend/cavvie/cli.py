"""`flask ...` commands: library seeding, first admin, invites, backups, demo data."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import click
from flask import Flask
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .extensions import db
from .library_seed import DEFAULT_FOODS, all_exercises, all_stretches
from .models import Exercise, FoodItem, InviteCode, Notification, Stretch, User, utcnow
from .security import hash_invite_code, hash_password, new_invite_code, password_problem


def _merged(ours: list[str], theirs: list[str] | None) -> list[str]:
    """Our other names plus any an admin added."""
    return list(dict.fromkeys([*ours, *(theirs or [])]))


def seed_library() -> dict[str, int]:
    """Insert or update the default library by key. Never deletes, never touches custom items."""
    added = {"exercises": 0, "stretches": 0, "foods": 0}
    exercises = {e.key: e for e in db.session.scalars(select(Exercise))}
    for item in all_exercises():
        ex = exercises.get(item["key"])
        if ex is None:
            ex = Exercise(key=item["key"], is_default=True)
            db.session.add(ex)
            added["exercises"] += 1
        elif not ex.is_default:
            continue  # a member's custom exercise that happens to share the key
        ex.name = item["name"]
        ex.aliases = _merged(item["aliases"], ex.aliases)
        ex.primary_muscles = item["primary"]
        ex.secondary_muscles = item["secondary"]
        ex.equipment, ex.category, ex.metric = item["equipment"], item["category"], item["metric"]
        ex.level, ex.mechanic = item.get("level"), item.get("mechanic")
        ex.instructions, ex.common = item.get("instructions") or [], item["common"]
    stretches = {s.key: s for s in db.session.scalars(select(Stretch))}
    for item in all_stretches():
        st = stretches.get(item["key"])
        if st is None:
            st = Stretch(key=item["key"], is_default=True)
            db.session.add(st)
            added["stretches"] += 1
        elif not st.is_default:
            continue
        st.name, st.area, st.hold_sec, st.per_side = item["name"], item["area"], item["hold_sec"], item["per_side"]
        st.aliases = _merged(item["aliases"], st.aliases)
        st.instructions, st.common = item.get("instructions") or [], item["common"]
    existing_foods = {f.name.lower(): f for f in db.session.scalars(select(FoodItem))}
    for item in DEFAULT_FOODS:
        food = existing_foods.get(item["name"].lower())
        if food is None:
            db.session.add(FoodItem(**item))
            added["foods"] += 1
            continue
        if not food.category:
            food.category = item["category"]  # leave admin edits to calories alone
        if food.calories == item["calories"] and food.protein is None and food.carbs is None and food.fat is None:
            food.protein, food.carbs, food.fat = item["protein"], item["carbs"], item["fat"]
    db.session.commit()
    return added


def make_invite(label: str = "", max_uses: int | None = None, days: int | None = None, created_by: int | None = None) -> str:
    code = new_invite_code()
    db.session.add(
        InviteCode(
            code_hash=hash_invite_code(code),
            hint=code[-4:],
            label=label,
            max_uses=max_uses,
            expires_at=utcnow() + timedelta(days=days) if days else None,
            created_by_id=created_by,
        )
    )
    db.session.commit()
    return code


def register_cli(app: Flask) -> None:
    @app.cli.command("seed-library")
    def seed_library_command():
        """Add the default exercises, stretches and foods (safe to re-run)."""
        added = seed_library()
        click.echo(f"Library ready: +{added['exercises']} exercises, +{added['stretches']} stretches, +{added['foods']} foods.")

    @app.cli.command("create-admin")
    @click.argument("username")
    @click.option("--name", "display_name", default=None, help="Display name (defaults to the username).")
    @click.password_option(help="You'll be asked if you leave this out.")
    def create_admin(username: str, display_name: str | None, password: str):
        """Create an admin account (the first person in the group)."""
        username = username.strip().lower()
        if db.session.scalar(select(User.id).where(func.lower(User.username) == username)) is not None:
            raise click.ClickException("That username is taken.")
        problem = password_problem(password, username)
        if problem:
            raise click.ClickException(problem)
        db.session.add(User(username=username, display_name=display_name or username, password_hash=hash_password(password), is_admin=True))
        db.session.commit()
        click.echo(f"Admin @{username} created. Sign in, then make invite codes from the admin panel.")

    @app.cli.command("create-invite")
    @click.option("--label", default="", help="Who it's for, to recognise it later.")
    @click.option("--uses", type=int, default=1, show_default=True, help="How many accounts it can create (0 = unlimited).")
    @click.option("--days", type=int, default=14, show_default=True, help="Days until it expires (0 = never).")
    def create_invite(label: str, uses: int, days: int):
        """Print a new invite code. It is shown once and stored hashed."""
        code = make_invite(label, uses or None, days or None)
        click.echo(code)

    @app.cli.command("backup")
    def backup_command():
        """Write a database snapshot (and upload it to the bucket, if configured)."""
        from .backup import run_backup

        result = run_backup()
        where = " and the bucket" if result["uploaded"] else ""
        click.echo(f"Backup {result['name']} ({result['bytes']:,} bytes) saved to {app.config['BACKUP_DIR']}{where}.")

    @app.cli.command("restore")
    @click.argument("backup")
    def restore_command(backup: str):
        """Load a snapshot (a file, or the name of one in the bucket) into an empty, migrated database."""
        from .backup import fetch, restore

        try:
            counts = restore(fetch(backup))
        except ValueError as exc:
            raise click.ClickException(str(exc)) from exc
        click.echo("Restored: " + ", ".join(f"{k} {v}" for k, v in counts.items() if v))

    @app.cli.command("send-reminders")
    def send_reminders_command():
        """Create due reminders for everyone and push them. Safe to run every few minutes from cron."""
        from . import webpush
        from .progress import daily_reminders

        users = db.session.scalars(select(User).where(User.active.is_(True))).all()
        before = db.session.scalar(select(func.count(Notification.id))) or 0
        for user in users:
            try:
                daily_reminders(user)
                db.session.commit()
            except IntegrityError:  # they opened the app this second, and it made the same reminder
                db.session.rollback()
        webpush.wait()
        made = (db.session.scalar(select(func.count(Notification.id))) or 0) - before
        click.echo(f"Checked {len(users)} members, {made} new reminders" + ("" if webpush.enabled() else " (push is off: no VAPID keys)") + ".")

    @app.cli.command("vapid-keys")
    def vapid_keys_command():
        """Print a new key pair for Web Push. Set them once; changing them drops every device."""
        import base64

        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec

        key = ec.generate_private_key(ec.SECP256R1())
        raw_private = key.private_numbers().private_value.to_bytes(32, "big")
        raw_public = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)

        def b64(data: bytes) -> str:
            return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

        click.echo(f"FLASK_VAPID_PUBLIC_KEY={b64(raw_public)}")
        click.echo(f"FLASK_VAPID_PRIVATE_KEY={b64(raw_private)}")
        click.echo("FLASK_VAPID_SUBJECT=mailto:you@example.org  # a contact address push services can reach")

    @app.cli.command("seed-demo")
    @click.option("--password", default=None, help="Password for every demo account (random if left out).")
    def seed_demo_command(password: str | None):
        """Fill an empty database with the Delgado/Becker demo group and months of history."""
        from .demo import seed_demo

        if db.session.scalar(select(func.count(User.id))):
            raise click.ClickException("The database already has accounts. Demo data only goes into an empty one.")
        seed_library()
        result = seed_demo(password)
        click.echo(f"Demo group ready: {result['users']} people, {result['posts']} posts.")
        click.echo(f"Sign in as @sam (admin) or any of: {', '.join(result['handles'])}")
        click.echo(f"Password for every demo account: {result['password']}")
        click.echo(f"Spare invite code: {result['invite']}")
