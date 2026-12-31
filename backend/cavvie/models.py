"""Database models (SQLAlchemy 2.0 typed declarative).

Conventions:
- Every timestamp is timezone-aware UTC (`utcnow()`); SQLite hands them back naive,
  so serializers treat naive values as UTC.
- Activity payloads (sets, foods, stretches) live in Post.data as JSON, validated by
  Pydantic schemas before they are written (cavvie/schemas.py).
- Exercises and stretches are referenced by their string `key` so posts and routines
  survive library edits and the frontend keeps stable ids.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from flask_login import UserMixin
from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy import false as sa_false
from sqlalchemy import text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .extensions import db


def utcnow() -> datetime:
    return datetime.now(UTC)


def as_utc(value: datetime | None) -> datetime | None:
    """SQLite drops tzinfo; PostgreSQL keeps it. Normalise both to aware UTC."""
    if value is None:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


# Goal metrics whose numbers follow the privacy setting of the same name.
GOAL_PRIVACY = {"steps": "steps", "sleep": "sleep"}

DEFAULT_PRIVACY: dict[str, bool] = {
    # True = visible to the group. New members share everything until they change it in Settings.
    # Posts are always public; these hide numbers.
    # Weigh-ins are always shared; ones logged as private before that rule stay hidden (shareNumber).
    "calories": True,
    "height": True,
    "steps": True,
    "sleep": True,
    "rest_days": True,
}

DEFAULT_NOTIFY: dict[str, Any] = {
    "mentions": True,
    "comments": True,
    "reactions": True,
    "reminders": True,
    "reminder_hour": 19,  # local hour after which "haven't logged today" appears
}


class User(UserMixin, db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(60))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Bumped on password change/reset or admin sign-out: invalidates every cookie.
    session_version: Mapped[int] = mapped_column(Integer, default=1)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)

    bio: Mapped[str] = mapped_column(String(500), default="")
    relation: Mapped[str] = mapped_column(String(40), default="")
    focus: Mapped[str] = mapped_column(String(60), default="")
    avatar_key: Mapped[str | None] = mapped_column(String(80))
    hue: Mapped[int] = mapped_column(Integer, default=200)
    height_in: Mapped[float | None] = mapped_column(Float)
    # "+15550100123". Required at sign-up; empty for accounts older than that. Members see each other's.
    phone: Mapped[str | None] = mapped_column(String(16))
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    # Used until height, a weigh-in and a plan make a computed target possible (cavvie/nutrition.py).
    calorie_target: Mapped[int] = mapped_column(Integer, default=2100)
    # See DEFAULT_NUTRITION and DEFAULT_TRAINING in cavvie/nutrition.py. Sent only to their owner.
    nutrition: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    training: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    privacy: Mapped[dict[str, Any]] = mapped_column(JSON, default=lambda: dict(DEFAULT_PRIVACY))
    notify: Mapped[dict[str, Any]] = mapped_column(JSON, default=lambda: dict(DEFAULT_NOTIFY))
    # Look and feel, sent only to its owner. NULL until they change something.
    appearance: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    # Whether they have been through, or skipped, the questions that follow sign-up.
    setup_done: Mapped[bool] = mapped_column(Boolean, default=False)
    # The secret in the address other calendars read this member's plans from. Empty = off.
    calendar_token: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    invite_id: Mapped[int | None] = mapped_column(ForeignKey("invite_code.id", ondelete="SET NULL"))

    @property
    def is_active(self) -> bool:  # Flask-Login refuses inactive users
        return bool(self.active)

    def get_id(self) -> str:
        # The version makes the remember cookie revocable (see load_user).
        return f"{self.id}:{self.session_version}"

    def privacy_value(self, key: str) -> bool:
        merged = {**DEFAULT_PRIVACY, **(self.privacy or {})}
        return bool(merged.get(key, False))

    def notify_value(self, key: str) -> Any:
        merged = {**DEFAULT_NOTIFY, **(self.notify or {})}
        return merged.get(key)


class InviteCode(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    # Only a SHA-256 of the code is stored; the code itself is shown once at creation.
    code_hash: Mapped[str] = mapped_column(String(64), unique=True)
    hint: Mapped[str] = mapped_column(String(8))  # last characters, to tell codes apart
    label: Mapped[str] = mapped_column(String(80), default="")
    max_uses: Mapped[int | None] = mapped_column(Integer)
    uses: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL", use_alter=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    def usable(self, now: datetime | None = None) -> bool:
        now = now or utcnow()
        if self.revoked_at is not None:
            return False
        if self.expires_at is not None and as_utc(self.expires_at) <= now:
            return False
        if self.max_uses is not None and self.uses >= self.max_uses:
            return False
        return True


class Exercise(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    # Other names people search for.
    aliases: Mapped[list[str] | None] = mapped_column(JSON)
    primary_muscles: Mapped[list[str]] = mapped_column(JSON, default=list)
    secondary_muscles: Mapped[list[str]] = mapped_column(JSON, default=list)
    equipment: Mapped[str] = mapped_column(String(30))
    category: Mapped[str] = mapped_column(String(20))
    metric: Mapped[str] = mapped_column(String(24))
    level: Mapped[str | None] = mapped_column(String(16))
    mechanic: Mapped[str | None] = mapped_column(String(16))
    instructions: Mapped[list[str]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    # The everyday short list, shown before the long tail in pickers.
    common: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa_false())
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Stretch(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    aliases: Mapped[list[str] | None] = mapped_column(JSON)
    # `area` is the main one; `areas` lists every area it reaches, when there are several.
    area: Mapped[str] = mapped_column(String(20))
    areas: Mapped[list[str] | None] = mapped_column(JSON)
    hold_sec: Mapped[int] = mapped_column(Integer, default=30)
    per_side: Mapped[bool] = mapped_column(Boolean, default=False)
    instructions: Mapped[list[str]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    common: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa_false())
    is_default: Mapped[bool] = mapped_column(Boolean, default=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))


class FoodItem(db.Model):
    """The shared quick-add food list (admin managed)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    calories: Mapped[int] = mapped_column(Integer)
    # Grams, when known.
    protein: Mapped[float | None] = mapped_column(Float)
    carbs: Mapped[float | None] = mapped_column(Float)
    fat: Mapped[float | None] = mapped_column(Float)
    amount: Mapped[str] = mapped_column(String(40), default="")
    category: Mapped[str] = mapped_column(String(20), default="", server_default="")
    archived: Mapped[bool] = mapped_column(Boolean, default=False)


class SavedMeal(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    shared: Mapped[bool] = mapped_column(Boolean, default=True)
    use_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Routine(db.Model):
    """A saved workout template: ordered exercises with planned sets."""

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    notes: Mapped[str] = mapped_column(String(500), default="")
    # [{"exerciseKey": str, "sets": int, "reps": int|None, "weight": float|None}]
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    shared: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Post(db.Model):
    __table_args__ = (Index("ix_post_occurred", "occurred_at", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)
    title: Mapped[str] = mapped_column(String(120))
    caption: Mapped[str] = mapped_column(Text, default="")
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    photo_key: Mapped[str | None] = mapped_column(String(80))
    routine_id: Mapped[int | None] = mapped_column(ForeignKey("routine.id", ondelete="SET NULL"))
    # When it happened (retroactive logging moves this back); the feed sorts on it.
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Lower-cased exercise/food/stretch names + title, for search.
    search_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    author: Mapped[User] = relationship(lazy="raise_on_sql")
    reactions: Mapped[list[Reaction]] = relationship(
        back_populates="post", cascade="all, delete-orphan", lazy="raise_on_sql"
    )
    comments: Mapped[list[Comment]] = relationship(
        back_populates="post", cascade="all, delete-orphan", lazy="raise_on_sql", order_by="Comment.id"
    )


class Reaction(db.Model):
    """One emoji from one person. The same person can leave several different ones on a post."""

    __table_args__ = (UniqueConstraint("post_id", "user_id", "emoji"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("post.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    emoji: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    post: Mapped[Post] = relationship(back_populates="reactions", lazy="raise_on_sql")


class Comment(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("post.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    post: Mapped[Post] = relationship(back_populates="comments", lazy="raise_on_sql")


class Message(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text, default="")
    post_id: Mapped[int | None] = mapped_column(ForeignKey("post.id", ondelete="SET NULL"))
    routine_id: Mapped[int | None] = mapped_column(ForeignKey("routine.id", ondelete="SET NULL"))
    # The message this answers. Not a foreign key: a reply outlives the original and then says it was deleted.
    reply_to_id: Mapped[int | None] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class MessageReaction(db.Model):
    __table_args__ = (UniqueConstraint("message_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[int] = mapped_column(ForeignKey("message.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    emoji: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Wave(db.Model):
    """A hello to someone who hasn't logged in a few days. One per person and quiet spell."""

    __table_args__ = (UniqueConstraint("receiver_id", "sender_id", "since"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    receiver_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    since: Mapped[date] = mapped_column(Date)  # the receiver's last active day, which names the spell
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Notification(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    # mention | comment | reaction | wave | reminder | achievement | goal | plan | join
    kind: Mapped[str] = mapped_column(String(16))
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"))
    post_id: Mapped[int | None] = mapped_column(ForeignKey("post.id", ondelete="CASCADE"))
    message_id: Mapped[int | None] = mapped_column(ForeignKey("message.id", ondelete="CASCADE"))
    text: Mapped[str] = mapped_column(String(200), default="")
    # Reminders use a key like "reminder:2026-12-29" so each is created once.
    dedupe_key: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (UniqueConstraint("user_id", "dedupe_key", name="uq_notification_dedupe"),)


class Goal(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(100))
    # target: reach a value; recurring: N times per period; habit: check in N days per period
    kind: Mapped[str] = mapped_column(String(12))
    # weight | lift | workouts | stretches | meals | active_days | steps | sleep | custom | checkin
    metric: Mapped[str] = mapped_column(String(16))
    exercise_key: Mapped[str | None] = mapped_column(String(40))
    unit: Mapped[str] = mapped_column(String(20), default="")
    start_value: Mapped[float | None] = mapped_column(Float)
    target_value: Mapped[float] = mapped_column(Float)
    threshold: Mapped[float | None] = mapped_column(Float)  # e.g. 8000 steps for a "day" to count
    manual_value: Mapped[float | None] = mapped_column(Float)
    period: Mapped[str | None] = mapped_column(String(8))  # week | month
    due_date: Mapped[date | None] = mapped_column(Date)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GoalCheckin(db.Model):
    __table_args__ = (UniqueConstraint("goal_id", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goal.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)


class DailyMetric(db.Model):
    """Optional daily numbers: steps, sleep, rest day."""

    __table_args__ = (UniqueConstraint("user_id", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    steps: Mapped[int | None] = mapped_column(Integer)
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    # Retired: no longer asked for or sent. Old answers are kept.
    water_glasses: Mapped[int | None] = mapped_column(Integer)
    energy: Mapped[int | None] = mapped_column(Integer)
    rest_day: Mapped[bool] = mapped_column(Boolean, default=False)


class CalendarPlan(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(12))  # workout | stretch | cardio | rest | other
    start_day: Mapped[date] = mapped_column(Date)
    # none | weekly. Weekly repeats on `weekdays` (0 = Monday) until `until_day`.
    repeat: Mapped[str] = mapped_column(String(8), default="none")
    weekdays: Mapped[list[int]] = mapped_column(JSON, default=list)
    until_day: Mapped[date | None] = mapped_column(Date)
    routine_id: Mapped[int | None] = mapped_column(ForeignKey("routine.id", ondelete="SET NULL"))
    # "17:30" in the member's time zone, or None for any time that day.
    start_time: Mapped[str | None] = mapped_column(String(5))
    # Exercises of a workout scheduled from the logger, shaped like Routine.items.
    items: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    # Days ("2027-01-05") on which it was logged from the plan, or ticked off by hand.
    done_days: Mapped[list[str] | None] = mapped_column(JSON)
    # Days a weekly plan leaves out: skipped, or changed into a plan of their own.
    skip_days: Mapped[list[str] | None] = mapped_column(JSON)
    # Joined from someone else's plan, on `host_day` of theirs. See cavvie/planning.py.
    host_plan_id: Mapped[int | None] = mapped_column(ForeignKey("calendar_plan.id", ondelete="SET NULL", name="fk_calendar_plan_host"), index=True)
    host_day: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    owner: Mapped[User] = relationship()


class PushSubscription(db.Model):
    """One browser or installed app that asked for notifications (Web Push)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(600), unique=True)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EarnedAchievement(db.Model):
    __table_args__ = (UniqueConstraint("user_id", "key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Upload(db.Model):
    """An image that passed validation. Posts/avatars may only reference their owner's uploads."""

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(80), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"), index=True)
    content_type: Mapped[str] = mapped_column(String(32))
    size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
