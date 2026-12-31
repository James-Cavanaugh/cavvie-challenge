"""Request schemas. Every JSON body goes through exactly one of these (extra="forbid").

Field names are camelCase to match the frontend's types.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from .library_seed import CATEGORIES, EQUIPMENT, FOOD_CATEGORIES, METRICS, MUSCLES, REACTIONS

USERNAME_RE = re.compile(r"^[a-z0-9_]{3,24}$")

Text = Annotated[str, Field(max_length=2000)]
ShortText = Annotated[str, Field(max_length=120)]
Key = Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[a-z0-9-]+$")]
Muscle = Literal[tuple(MUSCLES)]  # type: ignore[valid-type]
NonNeg = Annotated[float, Field(ge=0, le=100_000)]
Grams = Annotated[float, Field(ge=0, le=1000)]
Alias = Annotated[str, Field(min_length=2, max_length=80)]
MANY = len(MUSCLES)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def clean_phone(raw: str) -> str:
    """The stored form of a phone number, "+15550100123". Without a "+", it's a US or Canadian one.
    frontend/src/lib/phone.ts has the same rules."""
    text = raw.strip()
    digits = re.sub(r"[^0-9]", "", text)
    if re.fullmatch(r"\+?[0-9\s().-]+", text):
        if not text.startswith("+"):
            digits = "1" + (digits[1:] if len(digits) == 11 and digits.startswith("1") else digits)
            if len(digits) != 11:
                digits = ""
        if re.fullmatch(r"1[2-9][0-9]{9}" if digits.startswith("1") else r"[2-9][0-9]{7,14}", digits):
            return f"+{digits}"
    raise ValueError("Enter a phone number with its area code.")


Phone = Annotated[str, Field(max_length=32), AfterValidator(clean_phone)]


# ---------- Auth ----------


class LoginIn(Strict):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    remember: bool = True


class SignupIn(Strict):
    username: str = Field(min_length=3, max_length=24)
    displayName: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=256)
    passwordConfirm: str = Field(min_length=1, max_length=256)
    inviteCode: str = Field(min_length=4, max_length=32)
    phone: Phone
    timezone: str = Field(default="UTC", max_length=64)

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        v = v.lower()
        if not USERNAME_RE.match(v):
            raise ValueError("Use 3–24 lowercase letters, numbers or underscores.")
        return v

    @model_validator(mode="after")
    def _match(self) -> SignupIn:
        if self.password != self.passwordConfirm:
            raise ValueError("The two passwords don't match.")
        return self


class PasswordChangeIn(Strict):
    currentPassword: str = Field(min_length=1, max_length=256)
    newPassword: str = Field(min_length=1, max_length=256)
    newPasswordConfirm: str = Field(min_length=1, max_length=256)

    @model_validator(mode="after")
    def _match(self) -> PasswordChangeIn:
        if self.newPassword != self.newPasswordConfirm:
            raise ValueError("The two passwords don't match.")
        return self


# ---------- Profile ----------


def without_retired(data: Any) -> Any:
    """Drops numbers the app stopped tracking, so a tab still open on an older version can save the rest."""
    return {k: v for k, v in data.items() if k not in ("water", "waterGlasses", "energy")} if isinstance(data, dict) else data


class PrivacyIn(Strict):
    _retired = model_validator(mode="before")(without_retired)

    calories: bool | None = None
    height: bool | None = None
    steps: bool | None = None
    sleep: bool | None = None
    rest_days: bool | None = Field(default=None, alias="restDays")

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class NotifyIn(Strict):
    mentions: bool | None = None
    comments: bool | None = None
    reactions: bool | None = None
    reminders: bool | None = None
    reminderHour: int | None = Field(default=None, ge=0, le=23)


class AppearanceIn(Strict):
    """The whole look, saved as one value. Mirrors frontend/src/theme/appearance.ts."""

    theme: Literal["summit", "flow", "signal", "constellation", "eclipse", "momentum", "focus"]
    mode: Literal["dark", "light"]
    palette: Literal["lime", "emerald", "ocean", "arctic", "sunset", "violet", "crimson", "mono", "custom"]
    custom: Annotated[str, Field(pattern=r"^#[0-9a-f]{6}$")]
    intensity: int = Field(ge=0, le=100)
    speed: int = Field(ge=0, le=200)
    motion: Literal["system", "reduced"]
    cursor: bool
    decor: bool
    updatedAt: int = Field(ge=0, le=9_007_199_254_740_991)


class GramsIn(Strict):
    protein: int = Field(ge=0, le=600)
    carbs: int = Field(ge=0, le=1200)
    fat: int = Field(ge=0, le=400)


class NutritionIn(Strict):
    """Only the fields that are sent change. A null clears that field."""

    sex: Literal["female", "male"] | None = None
    birthYear: int | None = Field(default=None, ge=1900, le=2100)
    activity: Literal["sitting", "light", "active", "very"] = "light"
    adjust: int | None = Field(default=None, ge=-1000, le=1000)
    macros: bool = False
    split: Literal["balanced", "protein", "lowcarb", "custom"] = "balanced"
    grams: GramsIn | None = None


class TrainingIn(Strict):
    restTimer: bool | None = None
    restSec: int | None = Field(default=None, ge=15, le=900)


class ProfileIn(Strict):
    displayName: str | None = Field(default=None, min_length=1, max_length=60)
    bio: str | None = Field(default=None, max_length=500)
    relation: str | None = Field(default=None, max_length=40)
    focus: str | None = Field(default=None, max_length=60)
    hue: int | None = Field(default=None, ge=0, le=359)
    heightIn: float | None = Field(default=None, ge=36, le=96)
    clearHeight: bool = False
    phone: Phone | None = None
    timezone: str | None = Field(default=None, max_length=64)
    calorieTarget: int | None = Field(default=None, ge=800, le=8000)
    avatarKey: str | None = Field(default=None, max_length=80)
    clearAvatar: bool = False
    privacy: PrivacyIn | None = None
    notify: NotifyIn | None = None
    appearance: AppearanceIn | None = None
    nutrition: NutritionIn | None = None
    training: TrainingIn | None = None
    setupDone: bool | None = None


# ---------- Posts ----------


class SetIn(Strict):
    id: str = Field(default="", max_length=40)
    kind: Literal["normal", "warmup"] = "normal"
    weight: NonNeg | None = None
    reps: Annotated[int, Field(ge=0, le=1000)] | None = None
    minutes: Annotated[float, Field(ge=0, le=1440)] | None = None
    distance: Annotated[float, Field(ge=0, le=500)] | None = None
    done: bool = True


class ExerciseEntryIn(Strict):
    id: str = Field(default="", max_length=40)
    exerciseId: Key
    note: str = Field(default="", max_length=300)
    sets: list[SetIn] = Field(min_length=1, max_length=50)


class WorkoutDataIn(Strict):
    type: Literal["workout"]
    name: str = Field(default="", max_length=80)
    durationMin: int = Field(default=0, ge=0, le=1440)
    exercises: list[ExerciseEntryIn] = Field(min_length=1, max_length=30)


class StretchEntryIn(Strict):
    stretchId: Key
    holdSec: int = Field(ge=5, le=600)
    rounds: int = Field(ge=1, le=20)


class StretchDataIn(Strict):
    type: Literal["stretch"]
    stretches: list[StretchEntryIn] = Field(min_length=1, max_length=40)
    feel: Literal["tight", "okay", "loose"] | None = None


class WeightDataIn(Strict):
    type: Literal["weight"]
    value: float = Field(ge=50, le=1000)
    # Weigh-ins are always shared. A page from before that rule may still send false: see api/posts.py.
    shareNumber: bool = True


class FoodIn(Strict):
    id: str = Field(default="", max_length=40)
    name: str = Field(min_length=1, max_length=80)
    calories: int = Field(ge=0, le=10_000)
    protein: Grams | None = None
    carbs: Grams | None = None
    fat: Grams | None = None
    amount: str = Field(default="", max_length=40)


class MealDataIn(Strict):
    type: Literal["meal"]
    mealType: Literal["breakfast", "lunch", "dinner", "snack"]
    items: list[FoodIn] = Field(min_length=1, max_length=40)


class CaloriesDataIn(Strict):
    type: Literal["calories"]
    consumed: int = Field(ge=0, le=20_000)
    target: int = Field(ge=800, le=8000)
    burned: int | None = Field(default=None, ge=0, le=10_000)
    shareNumber: bool = False


PostDataIn = Annotated[
    WorkoutDataIn | StretchDataIn | WeightDataIn | MealDataIn | CaloriesDataIn,
    Field(discriminator="type"),
]


class PostIn(Strict):
    title: str = Field(min_length=1, max_length=120)
    caption: str = Field(default="", max_length=2000)
    occurredAt: datetime | None = None  # retroactive logging
    photoKey: str | None = Field(default=None, max_length=80)
    routineId: int | None = None
    planId: int | None = None  # the calendar plan this came from
    data: PostDataIn


class PostPatchIn(Strict):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    caption: str | None = Field(default=None, max_length=2000)
    occurredAt: datetime | None = None
    photoKey: str | None = Field(default=None, max_length=80)
    clearPhoto: bool = False
    data: PostDataIn | None = None


class ReactionIn(Strict):
    emoji: Literal[tuple(REACTIONS)]  # type: ignore[valid-type]


class CommentIn(Strict):
    text: str = Field(min_length=1, max_length=1000)


class FeedQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: Literal["all", "workout", "stretch", "weight", "meal", "calories", "milestone"] = "all"
    who: str | None = Field(default=None, max_length=24)
    before: str | None = Field(default=None, max_length=60)  # cursor "iso|id"
    limit: int = Field(default=20, ge=1, le=50)


# ---------- Chat ----------


class MessageIn(Strict):
    text: str = Field(default="", max_length=2000)
    postId: int | None = None
    routineId: int | None = None
    replyTo: int | None = None

    @model_validator(mode="after")
    def _non_empty(self) -> MessageIn:
        if not self.text and self.postId is None and self.routineId is None:
            raise ValueError("Write a message or attach something.")
        return self


# ---------- Library ----------


class ExerciseIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    aliases: list[Alias] = Field(default_factory=list, max_length=12)
    primary: list[Muscle] = Field(min_length=1, max_length=MANY)
    secondary: list[Muscle] = Field(default_factory=list, max_length=MANY)
    equipment: Literal[tuple(EQUIPMENT)]  # type: ignore[valid-type]
    category: Literal[tuple(CATEGORIES)] = "strength"  # type: ignore[valid-type]
    metric: Literal[tuple(METRICS)] = "weight-reps"  # type: ignore[valid-type]


class ExercisePatchIn(Strict):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    aliases: list[Alias] | None = Field(default=None, max_length=12)
    primary: list[Muscle] | None = Field(default=None, min_length=1, max_length=MANY)
    secondary: list[Muscle] | None = Field(default=None, max_length=MANY)
    equipment: Literal[tuple(EQUIPMENT)] | None = None  # type: ignore[valid-type]
    category: Literal[tuple(CATEGORIES)] | None = None  # type: ignore[valid-type]
    metric: Literal[tuple(METRICS)] | None = None  # type: ignore[valid-type]
    archived: bool | None = None


class StretchIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    aliases: list[Alias] = Field(default_factory=list, max_length=12)
    areas: list[Muscle] = Field(min_length=1, max_length=MANY)  # the main one first
    holdSec: int = Field(default=30, ge=5, le=600)
    perSide: bool = False


class StretchPatchIn(Strict):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    aliases: list[Alias] | None = Field(default=None, max_length=12)
    areas: list[Muscle] | None = Field(default=None, min_length=1, max_length=MANY)
    holdSec: int | None = Field(default=None, ge=5, le=600)
    perSide: bool | None = None
    archived: bool | None = None


class FoodItemIn(Strict):
    name: str = Field(min_length=1, max_length=80)
    calories: int = Field(ge=0, le=10_000)
    protein: Grams | None = None
    carbs: Grams | None = None
    fat: Grams | None = None
    amount: str = Field(default="", max_length=40)
    category: Literal[("", *FOOD_CATEGORIES)] = ""  # type: ignore[valid-type]


class SavedMealIn(Strict):
    name: str = Field(min_length=1, max_length=80)
    items: list[FoodIn] = Field(min_length=1, max_length=40)
    shared: bool = True


class RoutineItemIn(Strict):
    exerciseId: Key
    sets: int = Field(default=3, ge=1, le=20)
    reps: int | None = Field(default=None, ge=0, le=1000)
    weight: NonNeg | None = None


class RoutineIn(Strict):
    name: str = Field(min_length=1, max_length=80)
    notes: str = Field(default="", max_length=500)
    items: list[RoutineItemIn] = Field(min_length=1, max_length=30)
    shared: bool = True


# ---------- Goals, metrics, calendar ----------

GoalMetric = Literal[
    "weight", "lift", "workouts", "stretches", "meals", "active_days", "distance", "steps", "sleep", "custom", "checkin"
]


class GoalIn(Strict):
    title: str = Field(min_length=1, max_length=100)
    kind: Literal["target", "recurring", "habit"]
    metric: GoalMetric
    exerciseId: Key | None = None
    unit: str = Field(default="", max_length=20)
    startValue: float | None = Field(default=None, ge=-100_000, le=100_000)
    targetValue: float = Field(gt=0, le=1_000_000)
    threshold: float | None = Field(default=None, ge=0, le=1_000_000)
    period: Literal["week", "month"] | None = None
    dueDate: date | None = None
    isPublic: bool = True

    @model_validator(mode="after")
    def _consistent(self) -> GoalIn:
        if self.kind in ("recurring", "habit") and self.period is None:
            self.period = "week"
        if self.kind == "habit":
            self.metric = "checkin"
        if self.metric == "lift" and not self.exerciseId:
            raise ValueError("Pick the lift this goal tracks.")
        if self.kind == "target" and self.metric in ("workouts", "stretches", "meals", "active_days", "checkin"):
            raise ValueError("Counting goals repeat each week or month: choose 'recurring'.")
        return self


class GoalPatchIn(Strict):
    title: str | None = Field(default=None, min_length=1, max_length=100)
    targetValue: float | None = Field(default=None, gt=0, le=1_000_000)
    dueDate: date | None = None
    isPublic: bool | None = None
    manualValue: float | None = Field(default=None, ge=-100_000, le=1_000_000)
    archived: bool | None = None


class CheckinIn(Strict):
    day: date | None = None
    done: bool = True


class MetricIn(Strict):
    _retired = model_validator(mode="before")(without_retired)

    day: date
    steps: int | None = Field(default=None, ge=0, le=200_000)
    sleepHours: float | None = Field(default=None, ge=0, le=24)
    restDay: bool | None = None


class PlanIn(Strict):
    title: str = Field(min_length=1, max_length=80)
    kind: Literal["workout", "stretch", "cardio", "rest", "other"]
    startDay: date
    repeat: Literal["none", "weekly"] = "none"
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(default_factory=list, max_length=7)
    untilDay: date | None = None
    routineId: int | None = None
    startTime: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    items: list[RoutineItemIn] | None = Field(default=None, min_length=1, max_length=30)
    notes: str = Field(default="", max_length=300)

    @model_validator(mode="after")
    def _weekly(self) -> PlanIn:
        if self.repeat == "weekly" and not self.weekdays:
            self.weekdays = [self.startDay.weekday()]
        if self.untilDay and self.untilDay < self.startDay:
            raise ValueError("The end date is before the start date.")
        self.weekdays = sorted(set(self.weekdays))
        return self


class PlanDayIn(Strict):
    day: date


class PlanDoneIn(PlanDayIn):
    done: bool = True


class PlanSkipIn(PlanDayIn):
    skipped: bool = True


class PlanMoveIn(PlanDayIn):
    to: date


class CopyWeekIn(Strict):
    week: date
    to: date

    @model_validator(mode="after")
    def _weeks(self) -> CopyWeekIn:
        if self.week.weekday() or self.to.weekday() or self.week == self.to:
            raise ValueError("Pick two different weeks, by their Mondays.")
        return self


class ReadIn(Strict):
    ids: list[int] | None = Field(default=None, max_length=200)  # None = mark everything read


# ---------- Admin ----------


class InviteIn(Strict):
    label: str = Field(default="", max_length=80)
    maxUses: int | None = Field(default=None, ge=1, le=1000)
    expiresInDays: int | None = Field(default=None, ge=1, le=365)


class AdminUserPatchIn(Strict):
    active: bool | None = None
    isAdmin: bool | None = None
    displayName: str | None = Field(default=None, min_length=1, max_length=60)
    signOutEverywhere: bool = False


# ---------- Web Push ----------


class PushKeysIn(Strict):
    p256dh: str = Field(min_length=20, max_length=200, pattern=r"^[A-Za-z0-9_\-=]+$")
    auth: str = Field(min_length=8, max_length=100, pattern=r"^[A-Za-z0-9_\-=]+$")


class PushSubscriptionIn(Strict):
    """What PushSubscription.toJSON() gives in the browser (expirationTime is ignored)."""

    endpoint: str = Field(min_length=12, max_length=600, pattern=r"^https://")
    keys: PushKeysIn
    expirationTime: int | None = None


class PushUnsubscribeIn(Strict):
    endpoint: str = Field(min_length=12, max_length=600)


class AnnouncementIn(Strict):
    headline: str = Field(min_length=3, max_length=100)
    detail: str = Field(default="", max_length=500)
    notify: bool = True
