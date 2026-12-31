"""Daily calories from height and weight, and optional macro targets.

Nothing here is stored: the numbers follow the latest weigh-in each time they are read. They are
sent only to their owner. frontend/src/lib/nutrition.ts has the same rules for the live preview in
the settings form; the preview parity test compares the two.
"""

from __future__ import annotations

import math
from datetime import date
from typing import Any

from sqlalchemy import select

from .extensions import db
from .models import Post, User, as_utc

# Multipliers over resting energy. They include a person's usual training.
ACTIVITY = {"sitting": 1.2, "light": 1.375, "active": 1.55, "very": 1.725}
# Share of calories from protein, carbs and fat.
SPLITS = {"balanced": (25, 45, 30), "protein": (35, 35, 30), "lowcarb": (30, 20, 50)}
MACROS = ("protein", "carbs", "fat")

DEFAULT_NUTRITION: dict[str, Any] = {
    "sex": None,
    "birthYear": None,
    "activity": "light",
    "adjust": None,  # calories above or below maintenance; None = no plan chosen yet
    "macros": False,
    "split": "balanced",  # or "custom", which uses `grams`
    "grams": None,
}
DEFAULT_TRAINING: dict[str, Any] = {"restTimer": False, "restSec": 90}

ASSUMED_AGE = 35
ADULT = 18
UNDERWEIGHT_BMI = 18.5
# A planned deficit never goes below these.
FLOOR = {"female": 1200, "male": 1500, None: 1350}


def _round(value: float, step: int = 1) -> int:
    return math.floor(value / step + 0.5) * step


def nutrition_of(user: User) -> dict[str, Any]:
    return {**DEFAULT_NUTRITION, **(user.nutrition or {})}


def training_of(user: User) -> dict[str, Any]:
    return {**DEFAULT_TRAINING, **(user.training or {})}


def latest_weigh_in(user_id: int) -> tuple[float, int] | None:
    """(pounds, when in ms) of the newest weigh-in."""
    post = db.session.scalar(select(Post).where(Post.user_id == user_id, Post.kind == "weight").order_by(Post.occurred_at.desc(), Post.id.desc()).limit(1))
    value = (post.data or {}).get("value") if post else None
    return (float(value), int(as_utc(post.occurred_at).timestamp() * 1000)) if value else None


def maintenance(height_in: float, weight_lb: float, sex: str | None, age: int | None, activity: str) -> int:
    """Mifflin-St Jeor resting energy times activity. Without a sex, the middle of the two formulas."""
    base = 10 * weight_lb * 0.45359237 + 6.25 * height_in * 2.54 - 5 * (age if age is not None else ASSUMED_AGE)
    base += {"male": 5, "female": -161}.get(sex or "", -78)
    return _round(max(800, base * ACTIVITY[activity]), 10)


def fuel(user: User, today: date) -> dict[str, Any]:
    """The daily target and how it came about."""
    plan = nutrition_of(user)
    weighed = latest_weigh_in(user.id)
    age = today.year - plan["birthYear"] if plan["birthYear"] else None
    upkeep = None
    can_cut = age is None or age >= ADULT
    if user.height_in and weighed:
        upkeep = maintenance(user.height_in, weighed[0], plan["sex"], age, plan["activity"])
        can_cut = can_cut and weighed[0] * 703 / user.height_in**2 >= UNDERWEIGHT_BMI
    target, floored = user.calorie_target, False
    if upkeep is not None and plan["adjust"] is not None:
        adjust = plan["adjust"] if can_cut else max(0, plan["adjust"])
        target = upkeep + adjust
        lowest = min(FLOOR[plan["sex"]], upkeep)
        if target < lowest:
            target, floored = lowest, True
    return {
        "maintenance": upkeep,
        "target": target,
        "weight": weighed[0] if weighed else None,
        "weighedAt": weighed[1] if weighed else None,
        "floored": floored,
        "canCut": can_cut,
        "macros": macro_targets(target, plan) if plan["macros"] else None,
    }


def macro_targets(target: int, plan: dict[str, Any]) -> dict[str, int]:
    if plan["split"] == "custom" and plan["grams"]:
        return {k: int(plan["grams"][k]) for k in MACROS}
    shares = SPLITS.get(plan["split"], SPLITS["balanced"])
    return {k: _round(target * share / 100 / per_gram) for k, share, per_gram in zip(MACROS, shares, (4, 4, 9), strict=True)}
