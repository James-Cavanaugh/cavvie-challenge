import { beforeAll, describe, expect, it } from "vitest";
import library from "../../preview/data/library.json";
import { COMMON_FOODS, EXERCISES, setLibrary, STRETCHES, type LibraryPayload } from "../../data/library";
import { distance, findExercises, findFoods, findStretches, words } from "../search";

beforeAll(() => setLibrary(library as unknown as LibraryPayload));

const exercises = (q: string, n = 3) => findExercises(EXERCISES, q).items.slice(0, n).map((e) => e.id);
const stretches = (q: string, n = 3) => findStretches(STRETCHES, q).items.slice(0, n).map((s) => s.id);
const foods = (q: string, n = 3) => findFoods(COMMON_FOODS, q).items.slice(0, n).map((f) => f.name);

describe("words", () => {
  it("spells everything one way", () => {
    expect(words("Pull-Ups")).toEqual(["pull", "up"]);
    expect(words("pullup")).toEqual(["pull", "up"]);
    expect(words("press ups")).toEqual(["push", "up"]);
    expect(words("DB Flyes")).toEqual(["dumbbell", "fly"]);
    expect(words("Farmer’s crunches")).toEqual(["farmer", "crunch"]);
  });
  it("counts edits, a swap as one", () => {
    expect(distance("sqaut", "squat", 2)).toBe(1);
    expect(distance("bench", "bench", 1)).toBe(0);
    expect(distance("row", "deadlift", 2)).toBe(3);
  });
});

describe("the real library", () => {
  // What people type, and what they mean.
  it.each([
    ["bench", "bench"],
    ["bench press", "bench"],
    ["flat bench", "bench"],
    ["military press", "ohp"],
    ["ohp", "ohp"],
    ["pull up", "pullup"],
    ["pullups", "pullup"],
    ["press up", "pushup"],
    ["pushup", "pushup"],
    ["chinup", "chin-up"],
    ["skullcrusher", "skull"],
    ["rdl", "rdl"],
    ["db row", "db-row"],
    ["side raise", "lat-raise"],
    ["ab wheel", "ab-roller"],
    ["pec deck", "pec-deck"],
    ["stairmaster", "stairs"],
    ["zumba", "dance-fitness"],
    ["skipping", "jump-rope"],
    ["romanian deadlift", "rdl"],
    ["air squat", "bodyweight-squat"],
    ["t bar row", "t-bar-row-with-handle"],
    ["farmers carry", "farmers-walk"],
    ["hip thrusts", "hip-thrust"],
  ])("finds %s", (query, id) => expect(exercises(query)).toContain(id));

  it.each([
    ["sqaut", "squat"],
    ["benchpress", "bench"],
    ["dedlift", "deadlift"],
    ["bicep crul", "curl"],
    ["lat puldown", "lat-pull"],
    ["bulgarain split squat", "bulgarian-split-squat"],
    ["shoulder pres", "ohp"],
  ])("forgives the typo in %s", (query, id) => expect(exercises(query, 4)).toContain(id));

  it("finds by muscle and equipment too", () => {
    const found = findExercises(EXERCISES, "dumbbell chest").items;
    expect(found.length).toBeGreaterThan(5);
    expect(found.slice(0, 5).every((e) => e.equipment === "dumbbell")).toBe(true);
    expect(findExercises(EXERCISES, "lats").items.length).toBeGreaterThan(10);
  });

  it.each([
    ["figure 4", "glute-figure4"],
    ["downward facing dog", "down-dog"],
    ["toe touch", "hamstring-fold"],
    ["pidgeon", "pigeon"],
    ["piriformis", "glute-figure4"],
    ["childs pose", "child-pose"],
  ])("finds the stretch %s", (query, id) => expect(stretches(query)).toContain(id));

  it("finds foods, plurals and typos included", () => {
    expect(foods("bananas")[0]).toBe("Banana");
    expect(foods("brocoli")[0]).toBe("Broccoli");
    expect(foods("yoghurt").join()).toMatch(/yogurt/i);
    expect(foods("eggs").join()).toMatch(/egg/i);
  });

  it("offers the closest names when nothing matches", () => {
    const { items, closest } = findExercises(EXERCISES, "benchinator");
    expect(closest).toBe(true);
    expect(items.length).toBeGreaterThan(0);
    expect(findExercises(EXERCISES, "zzqx").items).toEqual([]);
  });

  it("keeps the order of an empty query and is quick enough to run on every key", () => {
    expect(findExercises(EXERCISES, "  ").items).toBe(EXERCISES);
    findExercises(EXERCISES, "warm");
    const start = performance.now();
    findExercises(EXERCISES, "alternating dumbell shuolder pres");
    expect(performance.now() - start).toBeLessThan(120);
  });
});
