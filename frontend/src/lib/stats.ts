import type { Muscle, Exercise, ExerciseEntry, MealData, Post, SetEntry, StretchData, WorkoutData } from "../data/types";
import { exerciseById } from "../data/library";

export function setVolume(set: SetEntry): number {
  if (!set.done || set.kind === "warmup") return 0;
  return (set.weight ?? 0) * (set.reps ?? 0);
}

export function workoutTotals(data: WorkoutData, custom: Exercise[] = []) {
  let volume = 0;
  let sets = 0;
  let distance = 0;
  let cardioMin = 0;
  for (const entry of data.exercises) {
    const ex = exerciseById(entry.exerciseId, custom);
    for (const set of entry.sets) {
      if (!set.done) continue;
      sets += 1;
      volume += setVolume(set);
      if (ex?.metric === "distance-duration" || ex?.metric === "duration") {
        distance += set.distance ?? 0;
        cardioMin += set.minutes ?? 0;
      }
    }
  }
  const isCardio = data.exercises.length > 0 && data.exercises.every((e) => {
    const ex = exerciseById(e.exerciseId, custom);
    return ex?.category === "cardio";
  });
  return { volume, sets, distance, cardioMin, isCardio };
}

/** Best working set: heaviest weight, ties broken by reps. */
export function bestSet(entry: ExerciseEntry): SetEntry | undefined {
  const done = entry.sets.filter((s) => s.done && s.kind !== "warmup");
  return done.reduce<SetEntry | undefined>((best, s) => {
    if (!best) return s;
    const w = s.weight ?? 0;
    const bw = best.weight ?? 0;
    if (w > bw || (w === bw && (s.reps ?? 0) > (best.reps ?? 0))) return s;
    return best;
  }, undefined);
}

export function describeSet(set: SetEntry, ex?: Exercise): string {
  if (!ex) return "";
  switch (ex.metric) {
    case "weight-reps":
      return set.weight ? `${set.weight} lb × ${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
    case "reps":
      return set.weight ? `+${set.weight} lb × ${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
    case "duration":
      return formatMinutes(set.minutes ?? 0);
    case "distance-duration":
      return `${set.distance ?? 0} mi · ${formatMinutes(set.minutes ?? 0)}`;
  }
}

function formatMinutes(min: number): string {
  if (min < 1) return `${Math.round(min * 60)}s`;
  return `${Math.round(min)} min`;
}

export function stretchTotalSec(data: StretchData, perSide: (id: string) => boolean): number {
  return data.stretches.reduce((sum, s) => sum + s.holdSec * s.rounds * (perSide(s.stretchId) ? 2 : 1), 0);
}

export function mealCalories(data: MealData): number {
  return data.items.reduce((sum, i) => sum + (i.calories || 0), 0);
}

export function pace(minutes: number, miles: number): string {
  if (!miles) return "–";
  const p = minutes / miles;
  const m = Math.floor(p);
  const s = Math.round((p - m) * 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function reactionCount(post: Post): number {
  return Object.values(post.reactions).reduce((n, list) => n + (list?.length ?? 0), 0);
}

/** Share of the work each muscle did, where the busiest is 1. */
export type MuscleWork = Partial<Record<Muscle, number>>;

/** Counts finished working sets per muscle. A muscle that only assists gets less than half a set. */
export function muscleWork(data: WorkoutData, custom: Exercise[] = []): MuscleWork {
  const sets = new Map<Muscle, number>();
  const add = (muscles: Muscle[], n: number) => muscles.forEach((m) => WHOLE[m]?.forEach((x) => sets.set(x, (sets.get(x) ?? 0) + n)) ?? sets.set(m, (sets.get(m) ?? 0) + n));
  for (const entry of data.exercises) {
    const ex = exerciseById(entry.exerciseId, custom);
    const done = entry.sets.filter((x) => x.done && x.kind !== "warmup").length;
    if (!ex || done === 0) continue;
    add(ex.primary, done);
    add(ex.secondary, done * 0.4);
  }
  const most = Math.max(...sets.values());
  return Object.fromEntries([...sets].map(([m, n]) => [m, n / most]));
}

/** Two "muscles" in the library stand for several. */
const WHOLE: Partial<Record<Muscle, Muscle[]>> = {
  cardio: ["quads", "hamstrings", "calves", "core"],
  "full-body": ["chest", "back", "shoulders", "biceps", "triceps", "core", "quads", "hamstrings", "glutes", "calves"],
};

/**
 * The lift a session is remembered by: the best set of the main lift, which people log first. Going by
 * weight alone would always pick the leg press. Without any weights, the set with the most reps.
 */
export function topSet(data: WorkoutData, custom: Exercise[] = []): { set: SetEntry; exercise: Exercise } | null {
  const best = data.exercises.flatMap((entry) => {
    const exercise = exerciseById(entry.exerciseId, custom);
    const set = bestSet(entry);
    return exercise && set?.reps ? [{ set, exercise }] : [];
  });
  return best.find((b) => b.set.weight) ?? best.sort((a, b) => (b.set.reps ?? 0) - (a.set.reps ?? 0))[0] ?? null;
}
