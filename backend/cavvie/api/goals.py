"""Goals: targets, recurring counts and daily habits."""

from __future__ import annotations

from flask import abort
from sqlalchemy import select

from ..extensions import db
from ..models import Exercise, Goal, GoalCheckin, Post
from ..notify import push
from ..progress import evaluate, goal_progress, today_for
from ..schemas import CheckinIn, GoalIn, GoalPatchIn
from ..serializers import goal_json
from . import body, bp, me
from .posts import load_post, serialize


def _own_goal(goal_id: int) -> Goal:
    goal = db.session.get(Goal, goal_id)
    if goal is None or goal.user_id != me().id:
        abort(404, description="That goal doesn't exist anymore.")
    return goal


def _respond(goal: Goal, celebrations: list[Post], status: int = 200):
    user = me()
    payload = {"goal": goal_json(goal, goal_progress(goal, user)), "celebrations": serialize([load_post(c.id) for c in celebrations])}
    for item in payload["celebrations"]:
        push("post:new", item)
    return payload, status


@bp.get("/goals")
def my_goals():
    user = me()
    goals = db.session.scalars(select(Goal).where(Goal.user_id == user.id).order_by(Goal.archived, Goal.id)).all()
    return {"items": [goal_json(g, goal_progress(g, user)) for g in goals]}


@bp.post("/goals")
def create_goal():
    user = me()
    data = body(GoalIn)
    if data.exerciseId and db.session.scalar(select(Exercise.id).where(Exercise.key == data.exerciseId)) is None:
        abort(422, description="That lift isn't in the library.")
    if data.dueDate and data.dueDate < today_for(user):
        abort(422, description="Pick a due date in the future.")
    unit = data.unit or {"weight": "lb", "lift": "lb", "steps": "steps", "sleep": "hours", "workouts": "workouts", "stretches": "sessions", "meals": "meals", "active_days": "days", "distance": "miles", "checkin": "days"}.get(data.metric, "")
    goal = Goal(
        user_id=user.id,
        title=data.title,
        kind=data.kind,
        metric=data.metric,
        exercise_key=data.exerciseId if data.metric == "lift" else None,
        unit=unit,
        start_value=data.startValue,
        target_value=data.targetValue,
        threshold=data.threshold,
        period=data.period if data.kind != "target" else None,
        due_date=data.dueDate,
        is_public=data.isPublic,
    )
    db.session.add(goal)
    db.session.flush()
    celebrations = evaluate(user)
    db.session.commit()
    return _respond(goal, celebrations, 201)


@bp.patch("/goals/<int:goal_id>")
def update_goal(goal_id: int):
    user = me()
    goal = _own_goal(goal_id)
    patch = body(GoalPatchIn)
    if patch.title is not None:
        goal.title = patch.title
    if patch.targetValue is not None and patch.targetValue != goal.target_value:
        goal.target_value = patch.targetValue
        goal.completed_at = None  # a new target can be celebrated again
    if "dueDate" in patch.model_fields_set:
        goal.due_date = patch.dueDate
    if patch.isPublic is not None:
        goal.is_public = patch.isPublic
    if patch.manualValue is not None:
        goal.manual_value = patch.manualValue
    if patch.archived is not None:
        goal.archived = patch.archived
    db.session.flush()
    celebrations = evaluate(user)
    db.session.commit()
    return _respond(goal, celebrations)


@bp.delete("/goals/<int:goal_id>")
def delete_goal(goal_id: int):
    db.session.delete(_own_goal(goal_id))
    db.session.commit()
    return "", 204


@bp.post("/goals/<int:goal_id>/checkin")
def checkin(goal_id: int):
    user = me()
    goal = _own_goal(goal_id)
    if goal.kind != "habit":
        abort(422, description="Only habit goals take check-ins.")
    data = body(CheckinIn)
    day = data.day or today_for(user)
    if day > today_for(user):
        abort(422, description="You can't check in for a day that hasn't happened yet.")
    existing = db.session.scalar(select(GoalCheckin).where(GoalCheckin.goal_id == goal.id, GoalCheckin.day == day))
    if data.done and existing is None:
        db.session.add(GoalCheckin(goal_id=goal.id, day=day))
    elif not data.done and existing is not None:
        db.session.delete(existing)
    db.session.flush()
    celebrations = evaluate(user)
    db.session.commit()
    return _respond(goal, celebrations)
