"""A member's plans as an iCalendar feed (RFC 5545), for Google Calendar, Apple Calendar and the like.

Those can't sign in, so the address itself is the key: a long random token the member can replace or
turn off. It holds plans only: no posts, no measurements, no planned weights.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

from flask import Blueprint, Response, abort, request
from sqlalchemy import select

from .extensions import db, limiter
from .models import CalendarPlan, User
from .progress import plan_occurs, today_for, tz_for

bp = Blueprint("feed", __name__)

PAST, AHEAD = timedelta(days=30), timedelta(days=180)
LENGTH = timedelta(hours=1)


def _text(value: str) -> str:
    value = value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    return value.replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")


def _fold(line: str) -> str:
    """At most 75 bytes per line; the rest goes on, indented. Never splits a character."""
    out, size = [], 0
    for ch in line:
        width = len(ch.encode())
        if size + width > 75:
            out.append("\r\n ")
            size = 1
        out.append(ch)
        size += width
    return "".join(out)


def render(user: User, site: str) -> str:
    today = today_for(user)
    zone = tz_for(user)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cavvie Challenge//Plans//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
        "X-WR-CALNAME:Cavvie Challenge", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
    ]
    plans = db.session.scalars(select(CalendarPlan).where(CalendarPlan.user_id == user.id).order_by(CalendarPlan.id)).all()
    for offset in range(-PAST.days, AHEAD.days + 1):
        day = today + timedelta(days=offset)
        for plan in plans:
            if not plan_occurs(plan, day):
                continue
            if plan.start_time:
                start = datetime.combine(day, time.fromisoformat(plan.start_time), tzinfo=zone).astimezone(timezone.utc)
                when = [f"DTSTART:{start:%Y%m%dT%H%M%SZ}", f"DTEND:{start + LENGTH:%Y%m%dT%H%M%SZ}"]
            else:
                when = [f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{day + timedelta(days=1):%Y%m%d}", "TRANSP:TRANSPARENT"]
            done = "✓ " if day.isoformat() in (plan.done_days or []) else ""
            lines += ["BEGIN:VEVENT", f"UID:plan-{plan.id}-{day:%Y%m%d}@cavvie-challenge", f"DTSTAMP:{stamp}", *when, f"SUMMARY:{_text(done + plan.title)}"]
            if plan.notes:
                lines.append(f"DESCRIPTION:{_text(plan.notes)}")
            lines += [f"URL:{site}calendar", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"


@bp.get("/calendar/<token>.ics")
@limiter.limit("60 per hour")
def plans(token: str):
    user = db.session.scalar(select(User).where(User.calendar_token == token, User.active.is_(True))) if len(token) >= 32 else None
    if user is None:
        abort(404, description="This calendar link doesn’t work anymore.")
    response = Response(render(user, request.host_url), mimetype="text/calendar")
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Content-Disposition"] = 'inline; filename="cavvie-challenge.ics"'
    response.headers["X-Robots-Tag"] = "noindex"
    return response
