import type { Equipment, Exercise, ExerciseCategory, ExerciseLevel, FoodItem, Muscle, Stretch, TrackingMetric } from "./types";

export const MUSCLES: Record<Muscle, { label: string }> = {
  chest: { label: "Chest" },
  back: { label: "Back" },
  shoulders: { label: "Shoulders" },
  biceps: { label: "Biceps" },
  triceps: { label: "Triceps" },
  forearms: { label: "Forearms" },
  core: { label: "Core" },
  quads: { label: "Quads" },
  hamstrings: { label: "Hamstrings" },
  glutes: { label: "Glutes" },
  calves: { label: "Calves" },
  hips: { label: "Hips" },
  neck: { label: "Neck" },
  cardio: { label: "Cardio" },
  "full-body": { label: "Full body" },
};

export const EQUIPMENT: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbell",
  machine: "Machine",
  cable: "Cable",
  bodyweight: "Bodyweight",
  kettlebell: "Kettlebell",
  band: "Band",
  "ez-bar": "EZ bar",
  "medicine-ball": "Medicine ball",
  "stability-ball": "Stability ball",
  "foam-roller": "Foam roller",
  "cardio-machine": "Cardio machine",
  other: "Other",
  none: "None",
};

export const CATEGORIES: Record<ExerciseCategory, string> = {
  strength: "Strength",
  bodyweight: "Bodyweight",
  cardio: "Cardio & sports",
  mobility: "Mobility",
  plyometrics: "Plyometrics",
  olympic: "Olympic lifts",
};

export const LEVELS: Record<ExerciseLevel, string> = { beginner: "Beginner", intermediate: "Intermediate", expert: "Advanced" };

export const METRIC_LABELS: Record<TrackingMetric, string> = {
  "weight-reps": "Weight and reps",
  reps: "Reps",
  duration: "Time",
  "distance-duration": "Distance and time",
};

/*
 * The live library comes from the server (/api/bootstrap, /api/library) and is
 * kept in these arrays so pure helpers like exerciseById work anywhere. The
 * store refills them in place whenever the library changes.
 */
export const EXERCISES: Exercise[] = [];
export const STRETCHES: Stretch[] = [];
export const STRETCH_ROUTINES: { id: string; name: string; stretchIds: string[] }[] = [];
export const COMMON_FOODS: FoodItem[] = [];
export const FOOD_CATEGORIES: { id: string; label: string }[] = [];

export interface LibraryPayload {
  exercises: Exercise[];
  stretches: Stretch[];
  stretchRoutines: { id: string; name: string; stretchKeys: string[] }[];
  foods: FoodItem[];
  foodCategories?: { id: string; label: string }[];
}

export function setLibrary(lib: LibraryPayload) {
  EXERCISES.splice(0, EXERCISES.length, ...lib.exercises);
  STRETCHES.splice(0, STRETCHES.length, ...lib.stretches);
  STRETCH_ROUTINES.splice(0, STRETCH_ROUTINES.length, ...lib.stretchRoutines.map((r) => ({ id: r.id, name: r.name, stretchIds: r.stretchKeys })));
  COMMON_FOODS.splice(0, COMMON_FOODS.length, ...lib.foods);
  FOOD_CATEGORIES.splice(0, FOOD_CATEGORIES.length, ...(lib.foodCategories ?? []));
}

export function exerciseById(id: string, custom: Exercise[] = []): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id) ?? custom.find((e) => e.id === id);
}

export function stretchById(id: string): Stretch | undefined {
  return STRETCHES.find((s) => s.id === id);
}
