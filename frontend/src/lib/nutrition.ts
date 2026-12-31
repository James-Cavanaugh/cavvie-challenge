import type { Activity, Fuel, Macros, MacroSplit, Nutrition, Sex } from "../data/types";

/*
 * Daily calories from height and weight: the rules of backend/cavvie/nutrition.py. The server's
 * answer is the one that counts; this copy shows what a choice would do before it is saved, and
 * answers for the server in the preview. A test compares both on the sample group.
 */

export const ACTIVITY: Record<Activity, { label: string; hint: string; factor: number }> = {
  sitting: { label: "Mostly sitting", hint: "Desk job, little exercise", factor: 1.2 },
  light: { label: "Lightly active", hint: "Some walking, exercise 1 to 3 days a week", factor: 1.375 },
  active: { label: "Active", hint: "On your feet, or exercise 3 to 5 days a week", factor: 1.55 },
  very: { label: "Very active", hint: "Physical job, or hard training most days", factor: 1.725 },
};
export const SPLITS: Record<Exclude<MacroSplit, "custom">, { label: string; share: [protein: number, carbs: number, fat: number] }> = {
  balanced: { label: "Balanced", share: [25, 45, 30] },
  protein: { label: "High protein", share: [35, 35, 30] },
  lowcarb: { label: "Lower carb", share: [30, 20, 50] },
};
export const MACROS: { key: keyof Macros; label: string; perGram: number }[] = [
  { key: "protein", label: "Protein", perGram: 4 },
  { key: "carbs", label: "Carbs", perGram: 4 },
  { key: "fat", label: "Fat", perGram: 9 },
];

export const DEFAULT_NUTRITION: Nutrition = { sex: null, birthYear: null, activity: "light", adjust: null, macros: false, split: "balanced", grams: null };
export const DEFAULT_TRAINING = { restTimer: false, restSec: 90 };

const ASSUMED_AGE = 35;
const ADULT = 18;
const UNDERWEIGHT_BMI = 18.5;
const FLOOR = { female: 1200, male: 1500, unset: 1350 };
/** Calories in a pound of body weight, as the usual rule of thumb. */
export const PER_POUND = 3500;

const round = (value: number, step = 1) => Math.floor(value / step + 0.5) * step;

export function maintenance(heightIn: number, weightLb: number, sex: Sex | null, age: number | null, activity: Activity): number {
  const base = 10 * weightLb * 0.45359237 + 6.25 * heightIn * 2.54 - 5 * (age ?? ASSUMED_AGE) + (sex === "male" ? 5 : sex === "female" ? -161 : -78);
  return round(Math.max(800, base * ACTIVITY[activity].factor), 10);
}

export function fuelFor(plan: Nutrition, body: { heightIn: number | null; weight: number | null; weighedAt: number | null; fallback: number }, year = new Date().getFullYear()): Fuel {
  const age = plan.birthYear ? year - plan.birthYear : null;
  let canCut = age === null || age >= ADULT;
  let upkeep: number | null = null;
  if (body.heightIn && body.weight) {
    upkeep = maintenance(body.heightIn, body.weight, plan.sex, age, plan.activity);
    canCut &&= (body.weight * 703) / body.heightIn ** 2 >= UNDERWEIGHT_BMI;
  }
  let target = body.fallback;
  let floored = false;
  if (upkeep !== null && plan.adjust !== null) {
    target = upkeep + (canCut ? plan.adjust : Math.max(0, plan.adjust));
    const lowest = Math.min(FLOOR[plan.sex ?? "unset"], upkeep);
    if (target < lowest) {
      target = lowest;
      floored = true;
    }
  }
  return { maintenance: upkeep, target, weight: body.weight, weighedAt: body.weighedAt, floored, canCut, macros: plan.macros ? macroTargets(target, plan) : null };
}

export function macroTargets(target: number, plan: Pick<Nutrition, "split" | "grams">): Macros {
  if (plan.split === "custom" && plan.grams) return plan.grams;
  const { share } = SPLITS[plan.split === "custom" ? "balanced" : plan.split];
  const [protein, carbs, fat] = MACROS.map((m, i) => round((target * share[i]) / 100 / m.perGram));
  return { protein, carbs, fat };
}

/** Inches from what was typed as feet and inches. Null when it isn't a height. */
export function heightFrom(feet: string, inches: string): number | null {
  const ft = parseInt(feet, 10);
  const inch = parseInt(inches || "0", 10);
  return ft >= 3 && ft <= 8 && inch >= 0 && inch < 12 ? ft * 12 + inch : null;
}

/** A birth year someone in the group could have. */
export const plausibleBirthYear = (year: number, now = new Date().getFullYear()) => year >= now - 110 && year <= now - 5;

/** Calories in these grams, or null when none are filled in. */
export function caloriesFrom(m: { protein?: number | null; carbs?: number | null; fat?: number | null }): number | null {
  if (m.protein == null && m.carbs == null && m.fat == null) return null;
  return Math.round(4 * (m.protein ?? 0) + 4 * (m.carbs ?? 0) + 9 * (m.fat ?? 0));
}

/** "about 1 lb a week" for 500 calories a day. */
export function weeklyPounds(adjust: number): string {
  const lb = Math.round(((Math.abs(adjust) * 7) / PER_POUND) * 10) / 10;
  return `about ${lb} lb a week`;
}
