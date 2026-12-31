import { BedDouble, CalendarClock, Dumbbell, HeartPulse, PersonArmsSpread, type LucideIcon } from "lucide-react";
import type { CalendarPlan, DayPlan } from "../../data/types";

type Kind = CalendarPlan["kind"];

export const PLAN_KIND: Record<Kind, { label: string; icon: LucideIcon; color: string }> = {
  workout: { label: "Workout", icon: Dumbbell, color: "var(--cat-workout)" },
  cardio: { label: "Cardio", icon: HeartPulse, color: "var(--cat-workout)" },
  stretch: { label: "Stretching", icon: PersonArmsSpread, color: "var(--cat-stretch)" },
  rest: { label: "Rest day", icon: BedDouble, color: "var(--ink-secondary)" },
  other: { label: "Other", icon: CalendarClock, color: "var(--ink-secondary)" },
};

/** The kind of post that carries a plan out. */
export const POST_KIND: Partial<Record<Kind, "workout" | "stretch">> = { workout: "workout", cardio: "workout", stretch: "stretch" };

/** Where a plan is carried out, dated to its own day when that has passed. */
export function logHref(plan: DayPlan, day: string, today: string): string | null {
  const kind = POST_KIND[plan.kind];
  return kind ? `/log/${kind}?plan=${plan.id}${day < today ? `&day=${day}` : ""}` : null;
}
