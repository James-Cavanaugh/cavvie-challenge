import { Dumbbell, FlameKindling, PersonArmsSpread, Scale, Trophy, Utensils, type LucideIcon } from "lucide-react";
import type { Category, Group, PostKind } from "../data/types";

export interface CategoryMeta {
  kind: PostKind;
  label: string;
  plural: string;
  group: Group | null;
  icon: LucideIcon;
  color: string;
  soft: string;
  blurb: string;
}

export const CATEGORY: Record<PostKind, CategoryMeta> = {
  workout: {
    kind: "workout",
    label: "Workout",
    plural: "Workouts",
    group: "fitness",
    icon: Dumbbell,
    color: "var(--cat-workout)",
    soft: "var(--cat-workout-soft)",
    blurb: "Exercises, sets, and reps. Cardio too.",
  },
  stretch: {
    kind: "stretch",
    label: "Stretch",
    plural: "Stretches",
    group: "fitness",
    icon: PersonArmsSpread,
    color: "var(--cat-stretch)",
    soft: "var(--cat-stretch-soft)",
    blurb: "Pick stretches and how long you held them.",
  },
  weight: {
    kind: "weight",
    label: "Weight",
    plural: "Weigh-ins",
    group: "fitness",
    icon: Scale,
    color: "var(--cat-weight)",
    soft: "var(--cat-weight-soft)",
    blurb: "Log a weigh-in. Your daily calories follow it.",
  },
  meal: {
    kind: "meal",
    label: "Meal",
    plural: "Meals",
    group: "food",
    icon: Utensils,
    color: "var(--cat-meal)",
    soft: "var(--cat-meal-soft)",
    blurb: "Snap a photo and list what you ate.",
  },
  calories: {
    kind: "calories",
    label: "Daily calories",
    plural: "Calories",
    group: "food",
    icon: FlameKindling,
    color: "var(--cat-calories)",
    soft: "var(--cat-calories-soft)",
    blurb: "Your total for the day against your target.",
  },
  milestone: {
    kind: "milestone",
    label: "Milestone",
    plural: "Milestones",
    group: null,
    icon: Trophy,
    color: "var(--cat-milestone)",
    soft: "var(--cat-milestone-soft)",
    blurb: "Goals reached, streaks, and achievements.",
  },
};

export const LOG_CATEGORIES: Category[] = ["workout", "stretch", "weight", "meal", "calories"];
