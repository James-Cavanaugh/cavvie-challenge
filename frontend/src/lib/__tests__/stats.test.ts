import { beforeEach, describe, expect, it } from "vitest";
import { EXERCISES } from "../../data/library";
import type { MealData, WorkoutData } from "../../data/types";
import { bestSet, mealCalories, muscleWork, pace, setVolume, topSet, workoutTotals } from "../stats";
import { exercise } from "./fixtures";

const set = (weight: number | null, reps: number | null, extra: object = {}) => ({ id: Math.random().toString(36), kind: "normal" as const, weight, reps, done: true, ...extra });

beforeEach(() => {
  EXERCISES.splice(0, EXERCISES.length, exercise({ id: "bench", name: "Bench press" }), exercise({ id: "run", name: "Run", category: "cardio", metric: "distance-duration", equipment: "bodyweight", primary: ["cardio"] }));
});

describe("workout totals", () => {
  it("counts only finished working sets toward volume", () => {
    expect(setVolume(set(100, 10))).toBe(1000);
    expect(setVolume(set(100, 10, { kind: "warmup" }))).toBe(0);
    expect(setVolume(set(100, 10, { done: false }))).toBe(0);
  });

  it("adds up a lifting session", () => {
    const w: WorkoutData = { type: "workout", name: "Push", durationMin: 50, exercises: [{ id: "e1", exerciseId: "bench", note: "", sets: [set(135, 10), set(155, 8), set(185, 5, { done: false })] }] };
    const t = workoutTotals(w);
    expect(t.sets).toBe(2);
    expect(t.volume).toBe(135 * 10 + 155 * 8);
    expect(t.isCardio).toBe(false);
  });

  it("treats an all-cardio session as cardio", () => {
    const w: WorkoutData = { type: "workout", name: "Run", durationMin: 30, exercises: [{ id: "e1", exerciseId: "run", note: "", sets: [set(null, null, { distance: 3.1, minutes: 28 })] }] };
    const t = workoutTotals(w);
    expect(t.isCardio).toBe(true);
    expect(t.distance).toBeCloseTo(3.1);
    expect(pace(t.cardioMin, t.distance)).toMatch(/^9:0\d$/);
  });

  it("picks the heaviest working set, ties broken by reps", () => {
    const best = bestSet({ id: "e", exerciseId: "bench", note: "", sets: [set(200, 3), set(200, 5), set(225, 1, { kind: "warmup" })] });
    expect(best?.reps).toBe(5);
  });
});

describe("meals", () => {
  it("totals calories and tolerates hidden ones", () => {
    const meal: MealData = { type: "meal", mealType: "lunch", items: [{ id: "a", name: "Rice", calories: 200 }, { id: "b", name: "Chicken", calories: 300 }] };
    expect(mealCalories(meal)).toBe(500);
    const hidden = { ...meal, caloriesHidden: true, items: meal.items.map((i) => ({ ...i, calories: null as unknown as number })) };
    expect(mealCalories(hidden)).toBe(0);
  });
});

describe("what a post shows big", () => {
  const session = (sets: object[]): WorkoutData => ({ type: "workout", name: "Push", durationMin: 50, exercises: [{ id: "e1", exerciseId: "bench", note: "", sets: sets as WorkoutData["exercises"][0]["sets"] }] });

  it("remembers a session by its heaviest finished set", () => {
    expect(topSet(session([set(135, 10), set(225, 3), set(315, 1, { done: false }), set(275, 1, { kind: "warmup" })]))?.set.weight).toBe(225);
    expect(topSet(session([set(135, 10, { done: false })]))).toBeNull();
  });

  it("leads with the main lift, not the heaviest machine", () => {
    EXERCISES.push(exercise({ id: "press", name: "Leg press" }));
    const w = session([set(315, 5)]);
    w.exercises.push({ id: "e2", exerciseId: "press", note: "", sets: [set(410, 10)] });
    expect(topSet(w)?.set.weight).toBe(315);
  });

  it("lights the busiest muscle fully and leaves unfinished work dark", () => {
    const [bench] = EXERCISES;
    const work = muscleWork(session([set(135, 10)]));
    expect(work[bench.primary[0]]).toBe(1);
    bench.secondary.forEach((m) => expect(work[m]).toBeCloseTo(0.4));
    expect(muscleWork(session([set(135, 10, { done: false })]))).toEqual({});
  });
});
