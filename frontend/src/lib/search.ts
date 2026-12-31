import { EQUIPMENT, FOOD_CATEGORIES, MUSCLES } from "../data/library";
import type { Exercise, FoodItem, Muscle, Stretch } from "../data/types";

/*
 * One search for every list in the app. It forgives plurals, hyphens, word order, gym shorthand
 * ("db row", "OHP") and typos, and knows other names for the same thing. When nothing matches it
 * offers the closest names instead of an empty list.
 */

/** Written together or apart, these are one thing: "pullup", "pull-up", "pull up". */
const SPLIT: Record<string, string> = {
  pullup: "pull up", pushup: "push up", chinup: "chin up", situp: "sit up", stepup: "step up", pressup: "push up", muscleup: "muscle up", getup: "get up", pulldown: "pull down", pushdown: "push down",
  pressdown: "press down", kickback: "kick back", deadlift: "dead lift", deadhang: "dead hang", crossover: "cross over", pullover: "pull over", legpress: "leg press", facepull: "face pull", stepmill: "step mill",
  bodyweight: "body weight", pullapart: "pull apart", warmup: "warm up",
};
/** Shorthand people type. */
const SHORT: Record<string, string> = {
  db: "dumbbell", dbs: "dumbbell", bb: "barbell", kb: "kettlebell", kbs: "kettlebell", bw: "body weight", ohp: "overhead press", rdl: "romanian dead lift", rdls: "romanian dead lift", sldl: "stiff leg dead lift", dl: "dead lift",
  bss: "bulgarian split squat", cgbp: "close grip bench press", tri: "tricep", bi: "bicep", hammy: "hamstring", ham: "hamstring", mb: "medicine ball", sb: "stability ball", pb: "peanut butter", pbj: "peanut butter jelly", oj: "orange juice",
};
const IRREGULAR: Record<string, string> = { ups: "up", flyes: "fly", flies: "fly", flys: "fly", flye: "fly", calves: "calf", abs: "ab", lats: "lat", tris: "tricep", bis: "bicep", hams: "hamstring", pullups: "pull up", pushups: "push up", chinups: "chin up", situps: "sit up", pressups: "push up", leaves: "leaf", loaves: "loaf", abdominals: "ab", abdominal: "ab" };

/** Words for a muscle besides its label. */
const MUSCLE_WORDS: Partial<Record<Muscle, string>> = {
  chest: "pec pectoral upper body",
  back: "lat trap rhomboid upper body",
  shoulders: "delt deltoid upper body",
  biceps: "arm upper body",
  triceps: "arm upper body",
  forearms: "arm wrist grip",
  core: "ab stomach oblique belly",
  quads: "leg thigh lower body",
  hamstrings: "leg thigh lower body",
  glutes: "butt leg lower body",
  calves: "leg lower body",
  hips: "groin adductor abductor hip flexor lower body",
};

function singular(word: string): string {
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (word.length < 4 || !word.endsWith("s") || /(ss|us|is)$/.test(word)) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ss|sh|ch|x|to)es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}

/** The words of a text, spelled one way. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/press[\s-]ups?\b/g, "push up")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .flatMap((w) => {
      const s = SHORT[w] ?? singular(w);
      return (SHORT[s] ?? SPLIT[s] ?? s).split(" ");
    });
}

/** Edits between two words, a swap of neighbours counting as one. Stops caring above `limit`. */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      next.push(d);
      best = Math.min(best, d);
    }
    if (best > limit) return limit + 1;
    before = row;
    row = next;
  }
  return row[b.length];
}

const slack = (word: string) => (word.length < 4 ? 0 : word.length < 7 ? 1 : 2);

/** How well a typed word fits a word of the entry: 1 the same, less for a start or a typo, 0 not at all. */
function wordFit(typed: string, word: string, typos: boolean): number {
  if (typed === word) return 1;
  if (word.startsWith(typed)) return 0.8 + 0.15 * (typed.length / word.length);
  if (!typos) return 0;
  const limit = slack(typed);
  if (!limit) return 0;
  const d = distance(typed, word, limit);
  if (d <= limit) return 0.7 - 0.12 * d;
  // Still typing: compare with the start of the word.
  if (word.length > typed.length && distance(typed, word.slice(0, typed.length), 1) <= 1) return 0.5;
  return 0;
}

export interface Doc {
  /** The name, then any other names. */
  names: string[];
  /** Anything else it can be found by: muscles, equipment, a category. */
  extra?: string;
  /** Everyday entries come before the long tail. */
  common?: boolean;
}
interface Entry {
  names: { list: string[]; joined: string }[];
  extra: string[];
  common: boolean;
}

type Describe<T> = (row: T) => Doc;
const indexes = new WeakMap<Describe<never>, WeakMap<object, Entry>>();

function entryOf<T extends object>(row: T, describe: Describe<T>): Entry {
  const key = describe as Describe<never>;
  let index = indexes.get(key);
  if (!index) indexes.set(key, (index = new WeakMap()));
  let entry = index.get(row);
  if (!entry) {
    const doc = describe(row);
    entry = {
      names: doc.names.filter(Boolean).map((name) => {
        const list = words(name);
        return { list, joined: list.join("") };
      }),
      extra: words(doc.extra ?? ""),
      common: Boolean(doc.common),
    };
    index.set(row, entry);
  }
  return entry;
}

const bestFit = (typed: string, list: string[], typos: boolean) => list.reduce((best, w) => Math.max(best, wordFit(typed, w, typos)), 0);
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** 0 = no match; above 40 = every word was found as typed; below = found by allowing for typos. */
function score(query: string[], joined: string, entry: Entry, typos: boolean): number {
  let best = 0;
  entry.names.forEach((name, i) => {
    let s = 0;
    if (name.joined === joined) s = 100;
    else {
      const fits = query.map((q) => bestFit(q, name.list, false));
      const covered = query.length / Math.max(query.length, name.list.length);
      if (fits.every(Boolean)) s = 62 + 12 * covered + 10 * average(fits) + (name.joined.startsWith(joined) ? 8 : 0);
      // "bench" inside "backbench", "pullupbar": as typed, but across words.
      else if (joined.length > 3 && name.joined.includes(joined)) s = 58 + 8 * (joined.length / name.joined.length);
      else {
        const mixed = query.map((q, at) => fits[at] || bestFit(q, entry.extra, false) * 0.7);
        if (mixed.every(Boolean)) s = 42 + 12 * average(mixed) + (i === 0 ? 0 : 1);
        else if (typos) {
          const loose = query.map((q) => bestFit(q, name.list, true) || bestFit(q, entry.extra, true) * 0.6);
          if (loose.every(Boolean)) s = 12 + 20 * average(loose) + 6 * covered;
          const limit = Math.min(3, Math.floor(joined.length / 4));
          const d = limit ? distance(joined, name.joined, limit) : 1;
          if (d <= limit) s = Math.max(s, 38 - 4 * d);
        }
      }
    }
    if (s) best = Math.max(best, s - (i ? 1.5 : 0));
  });
  return best && best + (entry.common ? 5 : 0);
}

const pairs = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));

/** How alike two names look, 0 to 1. For the "closest names" fallback. */
function likeness(joined: string, entry: Entry): number {
  const a = pairs(joined);
  return Math.max(
    0,
    ...entry.names.map((name) => {
      const b = pairs(name.joined);
      let both = 0;
      for (const p of a) if (b.has(p)) both++;
      return (2 * both) / (a.size + b.size || 1);
    }),
  );
}

export interface Found<T> {
  items: T[];
  /** Nothing matched; these are the nearest names. */
  closest: boolean;
}

/** Everything in `rows` that fits the query, best first. An empty query keeps the rows as they are. */
export function find<T extends object>(rows: T[], query: string, describe: Describe<T>): Found<T> {
  const list = words(query);
  if (!list.length) return { items: rows, closest: false };
  const joined = list.join("");
  const rank = (typos: boolean) => {
    const hits: { row: T; s: number }[] = [];
    for (const row of rows) {
      const s = score(list, joined, entryOf(row, describe), typos);
      if (s) hits.push({ row, s });
    }
    return hits.sort((a, b) => b.s - a.s).map((h) => h.row);
  };
  const exact = rank(false);
  // A handful of sure matches may be all there is, or a typo that happens to match something else.
  if (exact.length >= 3 || joined.length < 4) return { items: exact, closest: false };
  const loose = rank(true);
  if (loose.length) return { items: loose, closest: false };
  const near = rows
    .map((row) => ({ row, s: likeness(joined, entryOf(row, describe)) }))
    .filter((h) => h.s >= 0.3)
    .sort((a, b) => b.s - a.s)
    .slice(0, 6);
  return { items: near.map((h) => h.row), closest: near.length > 0 };
}

/* ---------- What each kind of entry can be found by ---------- */

const muscles = (list: Muscle[]) => list.map((m) => `${MUSCLES[m]?.label ?? m} ${MUSCLE_WORDS[m] ?? ""}`).join(" ");

export const exerciseDoc = (e: Exercise): Doc => ({
  names: [e.name, ...(e.aliases ?? [])],
  extra: `${EQUIPMENT[e.equipment] ?? e.equipment} ${muscles([...e.primary, ...e.secondary])}`,
  common: e.common || e.custom,
});
export const stretchDoc = (s: Stretch): Doc => ({ names: [s.name, ...(s.aliases ?? [])], extra: `${muscles(s.areas)} stretch`, common: s.common || s.custom });
export const foodDoc = (f: FoodItem): Doc => ({ names: [f.name], extra: FOOD_CATEGORIES.find((c) => c.id === f.category)?.label });
export const namedDoc = (row: { name: string }): Doc => ({ names: [row.name] });
export const personDoc = (u: { name: string; handle: string; relation?: string }): Doc => ({ names: [u.name, u.handle], extra: u.relation });

export const findExercises = (rows: Exercise[], query: string) => find(rows, query, exerciseDoc);
export const findStretches = (rows: Stretch[], query: string) => find(rows, query, stretchDoc);
export const findFoods = <T extends FoodItem>(rows: T[], query: string) => find(rows, query, foodDoc as Describe<T>);

/** The other name that made an entry match, when its own name wouldn't have. */
export function matchedAlias(item: { name: string; aliases?: string[] }, query: string): string | null {
  const list = words(query);
  if (!list.length) return null;
  const joined = list.join("");
  const fits = (name: string) => {
    const w = words(name);
    return w.join("").includes(joined) || list.every((q) => bestFit(q, w, false));
  };
  return fits(item.name) ? null : ((item.aliases ?? []).find(fits) ?? null);
}
