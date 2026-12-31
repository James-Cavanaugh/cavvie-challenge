"""Exercise and stretch library, food list, saved meals and workout routines."""

from __future__ import annotations

import re
import secrets

from flask import abort
from sqlalchemy import func, select

from ..extensions import db
from ..library_seed import FOOD_CATEGORIES, STRETCH_ROUTINES
from ..models import Exercise, FoodItem, Post, Routine, SavedMeal, Stretch
from ..notify import push
from ..schemas import ExerciseIn, RoutineIn, SavedMealIn, StretchIn
from ..serializers import exercise_json, food_json, meal_json, routine_json, stretch_json
from . import body, bp, me, parse_id


def library_payload() -> dict:
    """The whole library for pickers. Instructions stay out (they'd triple the size);
    the detail endpoints below serve them one item at a time."""
    exercises = db.session.scalars(select(Exercise).order_by(Exercise.common.desc(), Exercise.is_default.desc(), func.lower(Exercise.name))).all()
    stretches = db.session.scalars(select(Stretch).order_by(Stretch.common.desc(), func.lower(Stretch.name))).all()
    foods = db.session.scalars(select(FoodItem).where(FoodItem.archived.is_(False)).order_by(func.lower(FoodItem.name))).all()
    return {
        "exercises": [exercise_json(e) for e in exercises],
        "stretches": [stretch_json(s) for s in stretches],
        "stretchRoutines": STRETCH_ROUTINES,
        "foods": [food_json(f) for f in foods],
        "foodCategories": [{"id": k, "label": v} for k, v in FOOD_CATEGORIES.items()],
    }


def slug_key(name: str, model) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:30] or "item"
    key = base
    while db.session.scalar(select(model.id).where(model.key == key)) is not None:
        key = f"{base}-{secrets.token_hex(2)}"
    return key


@bp.get("/library")
def get_library():
    return library_payload()


@bp.get("/exercises/<key>")
def exercise_detail(key: str):
    ex = db.session.scalar(select(Exercise).where(Exercise.key == key))
    if ex is None:
        abort(404, description="That exercise isn't in the library.")
    return {**exercise_json(ex), "instructions": list(ex.instructions or [])}


@bp.get("/stretches/<key>")
def stretch_detail(key: str):
    st = db.session.scalar(select(Stretch).where(Stretch.key == key))
    if st is None:
        abort(404, description="That stretch isn't in the library.")
    return {**stretch_json(st), "instructions": list(st.instructions or [])}


@bp.get("/exercises/recent")
def recent_exercises():
    """The signed-in member's most-used exercises lately, most used first."""
    user = me()
    posts = db.session.scalars(
        select(Post).where(Post.user_id == user.id, Post.kind == "workout").order_by(Post.occurred_at.desc()).limit(40)
    ).all()
    counts: dict[str, int] = {}
    for post in posts:
        for entry in (post.data or {}).get("exercises", []):
            key = entry.get("exerciseId")
            if key:
                counts[key] = counts.get(key, 0) + 1
    return {"items": sorted(counts, key=lambda k: -counts[k])[:24]}


@bp.post("/stretches")
def add_stretch():
    """Members can add their own stretches, like custom exercises."""
    user = me()
    data = body(StretchIn)
    clash = db.session.scalar(select(Stretch).where(func.lower(Stretch.name) == data.name.lower(), Stretch.archived.is_(False)))
    if clash is not None:
        return {"stretch": stretch_json(clash), "existing": True}
    st = Stretch(
        key=slug_key(data.name, Stretch),
        name=data.name,
        aliases=data.aliases,
        area=data.areas[0],
        areas=data.areas,
        hold_sec=data.holdSec,
        per_side=data.perSide,
        is_default=False,
        created_by_id=user.id,
    )
    db.session.add(st)
    db.session.commit()
    push("library:update", {})
    return {"stretch": stretch_json(st), "existing": False}, 201


@bp.post("/exercises")
def add_exercise():
    user = me()
    data = body(ExerciseIn)
    clash = db.session.scalar(select(Exercise).where(func.lower(Exercise.name) == data.name.lower(), Exercise.archived.is_(False)))
    if clash is not None:
        return {"exercise": exercise_json(clash), "existing": True}
    ex = Exercise(
        key=slug_key(data.name, Exercise),
        name=data.name,
        aliases=data.aliases,
        primary_muscles=list(data.primary),
        secondary_muscles=[m for m in data.secondary if m not in data.primary],
        equipment=data.equipment,
        category=data.category,
        metric=data.metric,
        is_default=False,
        created_by_id=user.id,
    )
    db.session.add(ex)
    db.session.commit()
    push("library:update", {})
    return {"exercise": exercise_json(ex), "existing": False}, 201


@bp.get("/foods/recent")
def recent_foods():
    """The signed-in member's most-logged foods, for one-tap re-adding."""
    user = me()
    posts = db.session.scalars(
        select(Post).where(Post.user_id == user.id, Post.kind == "meal").order_by(Post.occurred_at.desc()).limit(60)
    ).all()
    seen: dict[str, dict] = {}
    counts: dict[str, int] = {}
    for post in posts:
        for item in (post.data or {}).get("items", []):
            name = item.get("name", "").strip()
            key = name.lower()
            if not key:
                continue
            counts[key] = counts.get(key, 0) + 1
            seen.setdefault(key, {"id": f"r-{len(seen)}", "name": name, "calories": item.get("calories", 0), "protein": item.get("protein"), "carbs": item.get("carbs"), "fat": item.get("fat"), "amount": item.get("amount", "")})
    ranked = sorted(seen.items(), key=lambda kv: -counts[kv[0]])
    return {"items": [v for _k, v in ranked[:20]]}


@bp.post("/meals")
def save_meal():
    user = me()
    data = body(SavedMealIn)
    meal = SavedMeal(user_id=user.id, name=data.name, items=[i.model_dump() for i in data.items], shared=data.shared)
    db.session.add(meal)
    db.session.commit()
    return meal_json(meal), 201


def _own_meal(meal_id: int) -> SavedMeal:
    meal = db.session.get(SavedMeal, meal_id)
    if meal is None or meal.user_id != me().id:
        abort(404, description="That meal isn't saved anymore.")
    return meal


@bp.put("/meals/<int:meal_id>")
def update_meal(meal_id: int):
    meal = _own_meal(meal_id)
    data = body(SavedMealIn)
    meal.name, meal.items, meal.shared = data.name, [i.model_dump() for i in data.items], data.shared
    db.session.commit()
    return meal_json(meal)


@bp.post("/meals/<int:meal_id>/used")
def meal_used(meal_id: int):
    meal = db.session.get(SavedMeal, meal_id)
    if meal is None or (meal.user_id != me().id and not meal.shared):
        abort(404)
    meal.use_count += 1
    db.session.commit()
    return "", 204


@bp.delete("/meals/<int:meal_id>")
def delete_meal(meal_id: int):
    db.session.delete(_own_meal(meal_id))
    db.session.commit()
    return "", 204


def check_exercises(items) -> None:
    keys = {i.exerciseId for i in items}
    found = set(db.session.scalars(select(Exercise.key).where(Exercise.key.in_(keys))))
    if keys - found:
        abort(422, description="One of those exercises isn't in the library anymore.")


@bp.post("/routines")
def create_routine():
    user = me()
    data = body(RoutineIn)
    check_exercises(data.items)
    routine = Routine(user_id=user.id, name=data.name, notes=data.notes, items=[i.model_dump() for i in data.items], shared=data.shared)
    db.session.add(routine)
    db.session.commit()
    return routine_json(routine), 201


def _own_routine(routine_id: int) -> Routine:
    routine = db.session.get(Routine, routine_id)
    if routine is None or routine.user_id != me().id:
        abort(404, description="That routine doesn't exist anymore.")
    return routine


@bp.get("/routines/<int:routine_id>")
def get_routine(routine_id: int):
    routine = db.session.get(Routine, routine_id)
    if routine is None or (routine.user_id != me().id and not routine.shared):
        abort(404, description="That routine doesn't exist anymore.")
    return routine_json(routine)


@bp.put("/routines/<int:routine_id>")
def update_routine(routine_id: int):
    routine = _own_routine(routine_id)
    data = body(RoutineIn)
    check_exercises(data.items)
    routine.name, routine.notes, routine.shared = data.name, data.notes, data.shared
    routine.items = [i.model_dump() for i in data.items]
    db.session.commit()
    return routine_json(routine)


@bp.delete("/routines/<int:routine_id>")
def delete_routine(routine_id: int):
    db.session.delete(_own_routine(routine_id))
    db.session.commit()
    return "", 204


@bp.post("/routines/<int:routine_id>/copy")
def copy_routine(routine_id: int):
    """Save a friend's shared routine as your own, to edit freely."""
    user = me()
    source = db.session.get(Routine, parse_id(routine_id))
    if source is None or (source.user_id != user.id and not source.shared):
        abort(404, description="That routine doesn't exist anymore.")
    copy = Routine(user_id=user.id, name=source.name, notes=source.notes, items=list(source.items), shared=False)
    db.session.add(copy)
    db.session.commit()
    return routine_json(copy), 201
