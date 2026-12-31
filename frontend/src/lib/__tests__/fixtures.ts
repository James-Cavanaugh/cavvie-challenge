import type { Exercise } from "../../data/types";

export function exercise(partial: Partial<Exercise> & Pick<Exercise, "id" | "name">): Exercise {
  return {
    primary: ["chest"],
    secondary: [],
    equipment: "barbell",
    category: "strength",
    metric: "weight-reps",
    level: "beginner",
    mechanic: "compound",
    common: false,
    ...partial,
  } as Exercise;
}
