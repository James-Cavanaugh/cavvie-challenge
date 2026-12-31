"""Search across posts, people, exercises, routines and meals."""

from __future__ import annotations

from flask import request
from sqlalchemy import func, or_, select

from ..extensions import db
from ..models import Exercise, FoodItem, Post, Routine, SavedMeal, Stretch, User
from ..serializers import exercise_json, food_json, meal_json, routine_json, stretch_json, user_public
from . import bp, me
from .posts import _with_relations, serialize


def _like(term: str) -> str:
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@bp.get("/search")
def search():
    viewer = me()
    q = (request.args.get("q") or "").strip().lower()[:80]
    if len(q) < 2:
        return {"q": q, "posts": [], "people": [], "exercises": [], "stretches": [], "foods": [], "routines": [], "meals": []}
    pattern = _like(q)
    # The app works out which exercises and foods a nickname or a typo means, and asks for their posts too.
    wanted = [q, *[t.strip().lower()[:80] for t in request.args.getlist("also")[:3] if len(t.strip()) >= 3]]
    posts = list(
        db.session.scalars(
            _with_relations(
                select(Post)
                .where(or_(*[Post.search_text.like(_like(t), escape="\\") for t in wanted]))
                .order_by(Post.occurred_at.desc())
                .limit(30)
            )
        )
    )
    people = db.session.scalars(
        select(User).where(or_(func.lower(User.username).like(pattern, escape="\\"), func.lower(User.display_name).like(pattern, escape="\\")))
    ).all()
    exercises = db.session.scalars(
        select(Exercise)
        .where(func.lower(Exercise.name).like(pattern, escape="\\"), Exercise.archived.is_(False))
        .order_by(Exercise.common.desc(), func.lower(Exercise.name))
        .limit(12)
    ).all()
    stretches = db.session.scalars(
        select(Stretch)
        .where(func.lower(Stretch.name).like(pattern, escape="\\"), Stretch.archived.is_(False))
        .order_by(Stretch.common.desc(), func.lower(Stretch.name))
        .limit(8)
    ).all()
    foods = db.session.scalars(
        select(FoodItem).where(func.lower(FoodItem.name).like(pattern, escape="\\"), FoodItem.archived.is_(False)).order_by(func.lower(FoodItem.name)).limit(8)
    ).all()
    routines = db.session.scalars(
        select(Routine)
        .where(func.lower(Routine.name).like(pattern, escape="\\"), or_(Routine.shared.is_(True), Routine.user_id == viewer.id))
        .limit(12)
    ).all()
    meals = db.session.scalars(
        select(SavedMeal)
        .where(func.lower(SavedMeal.name).like(pattern, escape="\\"), or_(SavedMeal.shared.is_(True), SavedMeal.user_id == viewer.id))
        .limit(12)
    ).all()
    return {
        "q": q,
        "posts": serialize(posts),
        "people": [user_public(u, viewer) for u in people],
        "exercises": [exercise_json(e) for e in exercises],
        "stretches": [stretch_json(s) for s in stretches],
        "foods": [food_json(f) for f in foods],
        "routines": [routine_json(r) for r in routines],
        "meals": [meal_json(m) for m in meals],
    }
