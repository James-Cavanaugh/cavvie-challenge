"""Web Push: notifications on a member's phone or computer, even with the app closed.

Turned on by setting FLASK_VAPID_PUBLIC_KEY, FLASK_VAPID_PRIVATE_KEY and
FLASK_VAPID_SUBJECT (`flask vapid-keys` prints a fresh pair). Without them
everything here is a no-op and the in-app bell still works.

Sending happens on a background thread so a slow push service never holds up
the request that caused the notification. Subscriptions the push service
reports as gone (404/410) are deleted.
"""

from __future__ import annotations

import json
import logging
import threading
from typing import Any

from flask import Flask, current_app
from sqlalchemy import delete, select

from .extensions import db
from .models import Notification, PushSubscription, User

log = logging.getLogger(__name__)
_threads: list[threading.Thread] = []


def enabled(app: Flask | None = None) -> bool:
    cfg = (app or current_app).config
    return bool(cfg.get("VAPID_PUBLIC_KEY") and cfg.get("VAPID_PRIVATE_KEY") and cfg.get("VAPID_SUBJECT"))


def link_for(note: Notification) -> str:
    """Where tapping the notification opens. Mirrors hrefFor() in Notifications.tsx."""
    if note.post_id:
        return f"/post/{note.post_id}" + ("#comments" if note.kind in ("comment", "mention") else "")
    if note.message_id:
        return "/chat"
    return {"wave": "/", "plan": "/calendar", "join": "/calendar", "reminder": "/log", "goal": "/progress", "achievement": "/progress"}.get(note.kind, "/notifications")


def payload_for(note: Notification, actor: User | None) -> dict[str, Any]:
    body = f"{actor.display_name} {note.text}" if actor is not None else note.text
    return {"title": "Cavvie Challenge", "body": body[:240], "url": link_for(note), "tag": f"{note.kind}-{note.post_id or note.message_id or note.id}"}


def queue(note: Notification, actor: User | None) -> None:
    """Send `note` to every device its member subscribed. Call after the row is flushed."""
    if not enabled():
        return
    subs = db.session.execute(
        select(PushSubscription.id, PushSubscription.endpoint, PushSubscription.p256dh, PushSubscription.auth).where(PushSubscription.user_id == note.user_id)
    ).all()
    if not subs:
        return
    app = current_app._get_current_object()  # type: ignore[attr-defined]
    data = json.dumps(payload_for(note, actor))
    if app.testing:
        app.extensions.setdefault("webpush_sent", []).append({"user_id": note.user_id, "payload": json.loads(data), "devices": len(subs)})
        return
    thread = threading.Thread(target=_send_all, args=(app, [tuple(s) for s in subs], data), daemon=True)
    thread.start()
    _threads[:] = [t for t in _threads if t.is_alive()] + [thread]


def wait(timeout: float = 30.0) -> None:
    """Let queued sends finish. CLI commands call this before the process exits."""
    for thread in list(_threads):
        thread.join(timeout)


def _send_all(app: Flask, subs: list[tuple[int, str, str, str]], data: str) -> None:
    from pywebpush import WebPushException, webpush

    gone: list[int] = []
    for sub_id, endpoint, p256dh, auth in subs:
        try:
            webpush(
                subscription_info={"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}},
                data=data,
                vapid_private_key=app.config["VAPID_PRIVATE_KEY"],
                vapid_claims={"sub": app.config["VAPID_SUBJECT"]},
                ttl=60 * 60 * 12,
                timeout=10,
            )
        except WebPushException as err:
            status = getattr(err.response, "status_code", None)
            if status in (404, 410):
                gone.append(sub_id)
            else:
                log.warning("Web push failed (%s)", status or err)
        except Exception:  # pragma: no cover - network trouble must not kill the thread
            log.exception("Web push failed")
    if gone:
        with app.app_context():
            db.session.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
            db.session.commit()
