/**
 * Streaks, goals, badges and dashboard numbers for the preview: the rules of
 * backend/cavvie/progress.py, over the in-browser tables. __tests__/preview.test.ts
 * compares both on the same data, so a rule changed there and not here fails.
 */
import type { Category, Dashboard, FoodDay, Fuel, GroupKind, GroupProgress, LiftPoint, MilestoneData, Report, SetEntry, UpcomingPlan } from "../data/types";
import { badgeSummary } from "../lib/badges";
import { DEFAULT_NUTRITION, fuelFor } from "../lib/nutrition";
import { isoDate } from "../lib/util";
import { addDays, dayOf, weekdayOf, type GoalRow, type PlanRow, type PostRow, type PreviewDb, type PrivacyKey, type UserRow } from "./db";

export const ACTIVITY: Category[] = ["workout", "stretch", "weight", "meal", "calories"];
export const GOAL_PRIVACY: Record<string, PrivacyKey | undefined> = { steps: "steps", sleep: "sleep" };

/** Halves go to the even neighbour, as Python's round() does. */
const round = (v: number, digits = 0) => {
  const f = 10 ** digits;
  const x = v * f;
  const down = Math.floor(x);
  return (x - down === 0.5 ? down + (down % 2) : Math.round(x)) / f;
};
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const today = () => isoDate(new Date());
const mondayOf = (day: string) => addDays(day, -weekdayOf(day));

export function periodBounds(period: string | null, day: string): [string, string] {
  if (period === "month") {
    const start = `${day.slice(0, 7)}-01`;
    return [start, addDays(`${addDays(start, 32).slice(0, 7)}-01`, -1)];
  }
  const start = mondayOf(day);
  return [start, addDays(start, 6)];
}

export function userPosts(db: PreviewDb, userId: string): PostRow[] {
  return db
    .all("posts")
    .filter((p) => p.userId === userId && p.kind !== "milestone")
    .sort((a, b) => a.at - b.at || Number(a.id) - Number(b.id));
}

/** With `skips` off, days taken out of a weekly plan count too. */
export function planOccurs(plan: PlanRow, day: string, skips = true): boolean {
  if (day < plan.startDay || (plan.untilDay && day > plan.untilDay)) return false;
  if (skips && plan.skipDays.includes(day)) return false;
  if (plan.repeat === "weekly") return (plan.weekdays.length ? plan.weekdays : [weekdayOf(plan.startDay)]).includes(weekdayOf(day));
  return day === plan.startDay;
}

/** Days that keep a streak alive without activity: marked rest days, and rest planned on the calendar. */
export function restDays(db: PreviewDb, userId: string, upto = addDays(today(), 1)): Set<string> {
  const days = new Set(db.all("metrics").filter((m) => m.userId === userId && m.restDay).map((m) => m.day));
  for (const plan of db.all("plans")) {
    if (plan.userId !== userId || plan.kind !== "rest") continue;
    const from = addDays(upto, -400);
    for (let day = plan.startDay > from ? plan.startDay : from; day <= upto; day = addDays(day, 1)) if (planOccurs(plan, day)) days.add(day);
  }
  return days;
}

export function streak(days: Set<string>, now: string, rest: Set<string>): { current: number; longest: number } {
  const alive = new Set([...days, ...rest]);
  let current = 0;
  for (let day = alive.has(now) ? now : addDays(now, -1); alive.has(day); day = addDays(day, -1)) if (days.has(day)) current++;
  let longest = 0;
  let run = 0;
  let prev = "";
  for (const day of [...alive].sort()) {
    run = prev && addDays(prev, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = day;
  }
  return { current, longest: Math.max(longest, current) };
}

function* workoutSets(post: PostRow): Generator<[string, SetEntry]> {
  if (post.data.type !== "workout") return;
  for (const entry of post.data.exercises) for (const set of entry.sets) if ((set.done ?? true) && set.kind !== "warmup") yield [entry.exerciseId, set];
}

/** Every time a lift beat its previous best. The first time sets the bar; it isn't a record yet. */
function personalBests(posts: PostRow[]): { post: PostRow; key: string; weight: number }[] {
  const best = new Map<string, number>();
  const out: { post: PostRow; key: string; weight: number }[] = [];
  for (const post of posts) {
    const top = new Map<string, number>();
    for (const [key, set] of workoutSets(post)) if ((set.weight ?? 0) > (top.get(key) ?? 0)) top.set(key, set.weight!);
    for (const [key, weight] of top) {
      if (best.has(key) && weight > best.get(key)!) out.push({ post, key, weight });
      if (weight > (best.get(key) ?? 0)) best.set(key, weight);
    }
  }
  return out;
}

export interface GoalProgress {
  current: number;
  startValue?: number | null;
  pct: number;
  periodLabel: string;
  periodKey: string | null;
  done: boolean;
  checkedToday: boolean;
  /** Rests on a weigh-in that was logged as private. */
  unseen?: boolean;
}

export function goalProgress(db: PreviewDb, goal: GoalRow, posts = userPosts(db, goal.userId)): GoalProgress {
  const now = today();
  if (goal.kind !== "target") {
    const [from, to] = periodBounds(goal.period, now);
    const inside = (day: string) => day >= from && day <= to;
    const inPeriod = posts.filter((p) => inside(dayOf(p.at)));
    const kind = { workouts: "workout", stretches: "stretch", meals: "meal" }[goal.metric as string];
    let current = 0;
    if (kind) current = inPeriod.filter((p) => p.kind === kind).length;
    else if (goal.metric === "active_days") current = new Set(inPeriod.map((p) => dayOf(p.at))).size;
    else if (goal.metric === "distance") current = sum(inPeriod.flatMap((p) => [...workoutSets(p)].map(([, set]) => set.distance ?? 0)));
    else if (goal.metric === "steps" || goal.metric === "sleep") {
      const column = goal.metric === "steps" ? "steps" : "sleepHours";
      const values = db.all("metrics").flatMap((m) => (m.userId === goal.userId && inside(m.day) && m[column] != null ? [m[column]!] : []));
      current = goal.threshold ? values.filter((v) => v >= goal.threshold!).length : sum(values);
    } else if (goal.metric === "checkin") current = db.all("checkins").filter((c) => c.goalId === goal.id && inside(c.day)).length;
    else if (goal.metric === "custom") current = goal.manual ?? 0;
    return {
      current: round(current, 2),
      pct: round(goal.target ? Math.min(1, current / goal.target) : 0, 4),
      periodLabel: goal.period === "month" ? "this month" : "this week",
      periodKey: from,
      done: current >= goal.target,
      checkedToday: goal.metric === "checkin" && Boolean(db.get("checkins", `${goal.id}:${now}`)),
    };
  }

  let start = goal.startValue;
  let current: number;
  let pct: number;
  let done: boolean;
  let unseen = false;
  if (goal.metric === "weight") {
    const weights = posts.flatMap((p) => (p.data.type === "weight" && p.data.value ? [{ at: p.at, value: p.data.value, shared: p.data.shareNumber }] : []));
    if (weights.length) {
      const last = weights[weights.length - 1];
      current = last.value;
      unseen = !last.shared;
      if (start == null) {
        const first = weights.filter((w) => w.at <= goal.createdAt).pop() ?? weights[0];
        start = first.value;
        unseen ||= !first.shared;
      }
    } else current = start ?? 0;
    pct = start == null || start === goal.target ? (current && current === goal.target ? 1 : 0) : (start - current) / (start - goal.target);
    done = Boolean(current) && ((start || current) >= goal.target ? current <= goal.target : current >= goal.target);
  } else {
    const lifted = goal.metric === "lift";
    current = lifted ? Math.max(0, ...posts.flatMap((p) => [...workoutSets(p)].filter(([key]) => key === goal.exerciseId).map(([, set]) => set.weight ?? 0))) : (goal.manual ?? 0);
    const base = start ?? 0;
    pct = (lifted ? goal.target > base : goal.target !== base) ? (current - base) / (goal.target - base) : 0;
    done = current >= goal.target;
  }
  return { current: round(current, 2), startValue: start, pct: round(Math.max(0, Math.min(1, pct)), 4), periodLabel: "", periodKey: null, done, checkedToday: false, ...(unseen ? { unseen } : {}) };
}

export const goalKey = (goal: GoalRow, p: GoalProgress) => (goal.kind === "target" ? `goal:${goal.id}` : `goal:${goal.id}:${p.periodKey}`);

/** Every badge whose rule this member meets now, in display order of the server's rules. */
export function metBadges(db: PreviewDb, userId: string, posts = userPosts(db, userId)): string[] {
  const now = today();
  const count = (kind: Category) => posts.filter((p) => p.kind === kind).length;
  const days = new Set(posts.map((p) => dayOf(p.at)));
  const run = streak(days, now, restDays(db, userId)).longest;
  const under = posts.filter((p) => p.data.type === "calories" && p.data.consumed != null && p.data.consumed < (p.data.target ?? 0)).length;

  const weeks = new Map<string, PostRow[]>();
  for (const p of posts) {
    const wk = mondayOf(dayOf(p.at));
    weeks.set(wk, [...(weeks.get(wk) ?? []), p]);
  }
  const rest = restDays(db, userId, now);
  const perfect = [...weeks.keys()].some((wk) => {
    const week = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
    return week[6] <= now && week.every((d) => days.has(d) || rest.has(d)) && week.filter((d) => days.has(d)).length >= 5;
  });
  let weighRun = 0;
  let bestWeighRun = 0;
  let prev = "";
  for (const wk of [...new Set(posts.filter((p) => p.kind === "weight").map((p) => mondayOf(dayOf(p.at))))].sort()) {
    weighRun = prev && addDays(prev, 7) === wk ? weighRun + 1 : 1;
    bestWeighRun = Math.max(bestWeighRun, weighRun);
    prev = wk;
  }
  const records = personalBests(posts).length;
  const mine = (table: "comments" | "plans") => (db.all(table) as { userId: string }[]).filter((r) => r.userId === userId).length;

  const rules: [string, boolean][] = [
    ["first-step", posts.length > 0],
    ["first-workout", count("workout") >= 1],
    ["first-stretch", count("stretch") >= 1],
    ["first-meal", count("meal") >= 1],
    ["streak-3", run >= 3],
    ["week-strong", run >= 7],
    ["streak-14", run >= 14],
    ["month-strong", run >= 30],
    ["streak-100", run >= 100],
    ["active-50", days.size >= 50],
    ["active-100", days.size >= 100],
    ["iron-10", count("workout") >= 10],
    ["iron-25", count("workout") >= 25],
    ["iron-100", count("workout") >= 100],
    ["bendy", count("stretch") >= 10],
    ["bendy-50", count("stretch") >= 50],
    ["under-budget", under >= 1],
    ["deficit-7", under >= 7],
    ["early-bird", posts.filter((p) => new Date(p.at).getHours() < 7).length >= 5],
    ["perfect-week", perfect],
    ["busy-week", [...weeks.values()].some((ps) => ps.length >= 10)],
    ["all-rounder", [...weeks.values()].some((ps) => (["workout", "stretch", "weight", "meal"] as const).every((k) => ps.some((p) => p.kind === k)))],
    ["check-in", bestWeighRun >= 4],
    ["check-in-12", bestWeighRun >= 12],
    ["new-pr", records >= 1],
    ["pr-10", records >= 10],
    ["cheerleader", new Set(db.all("reactions").filter((r) => r.userId === userId).map((r) => r.postId)).size >= 50],
    ["good-company", mine("comments") >= 25],
    ["planner", mine("plans") >= 5],
  ];
  return rules.filter(([, met]) => met).map(([key]) => key);
}

const amount = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 1, maximumFractionDigits: Number.isInteger(v) ? 0 : 1 });

const BADGE_STACK_MS = 5 * 60_000;

/** Awards badges and celebrates goals after something changed. Returns the milestone posts it made or added to. */
export function evaluate(db: PreviewDb, user: UserRow, tell: (note: { kind: string; text: string; postId?: string; dedupe?: string }) => boolean, newPost?: PostRow): PostRow[] {
  const made: PostRow[] = [];
  const milestone = (variant: "achievement" | "pr" | "goal", headline: string, detail: string, extra: Partial<MilestoneData> = {}) => {
    const at = Date.now();
    const post: PostRow = {
      id: db.newId(), userId: user.id, kind: "milestone", title: headline, caption: "", photoKey: null, routineId: null, at, postedAt: at, editedAt: null,
      data: { type: "milestone", variant, headline, detail, ...extra },
    };
    made.push(db.put("posts", post));
    return post;
  };
  const has = (key: string) => Boolean(db.get("earned", `${user.id}:${key}`));
  const award = (key: string) => db.put("earned", { id: `${user.id}:${key}`, userId: user.id, key, day: today() });
  // Badges earned minutes apart share one post, like on the server.
  const badge = (...keys: string[]) => {
    const news = keys.filter((key) => !has(key));
    if (!news.length) return;
    news.forEach(award);
    const added = news.map((key) => {
      const { name, description } = db.achievements.find((a) => a.id === key)!;
      return { name, description };
    });
    const open = db.all("posts")
      .filter((p) => p.userId === user.id && p.at >= Date.now() - BADGE_STACK_MS && p.data.type === "milestone" && p.data.variant === "achievement" && p.data.badges)
      .sort((x, y) => y.at - x.at)[0];
    let postId: string;
    if (open?.data.type === "milestone") {
      const badges = [...open.data.badges!, ...added];
      const i = made.findIndex((p) => p.id === open.id);
      const { headline, detail } = badgeSummary(badges);
      const data = { ...open.data, headline, detail, badges, added: added.length + (i >= 0 ? open.data.added ?? 0 : 0) };
      const post = db.put("posts", { ...open, title: headline, at: Date.now(), data });
      if (i >= 0) made[i] = post;
      else made.push(post);
      postId = post.id;
    } else {
      const { headline, detail } = badgeSummary(added);
      postId = milestone("achievement", headline, detail, { badges: added, added: added.length }).id;
    }
    tell({ kind: "achievement", text: added.length === 1 ? `You earned “${added[0].name}”` : `You earned ${added.length} badges: ${badgeSummary(added).detail}`, postId });
  };

  const posts = userPosts(db, user.id);
  badge(...metBadges(db, user.id, posts));

  if (newPost?.kind === "workout") {
    const records = personalBests(posts).filter((r) => r.post.id === newPost.id);
    if (records.length) {
      const lines = records.slice(0, 3).map((r) => `${db.get("exercises", r.key)?.name ?? r.key} ${db.get("exercises", r.key)?.metric === "reps" ? "+" : ""}${amount(r.weight)} lb`);
      milestone("pr", records.length === 1 ? "New personal best" : `${records.length} new personal bests`, lines.join(" · "));
    }
  }

  for (const goal of db.all("goals")) {
    if (goal.userId !== user.id || goal.archived) continue;
    const progress = goalProgress(db, goal, posts);
    if (!progress.done || (goal.kind === "target" && goal.completedAt != null)) continue;
    if (goal.kind === "target") db.put("goals", { ...goal, completedAt: Date.now() });
    // A repeating goal is celebrated once per period; a target again after its number changes.
    if (!tell({ kind: "goal", text: `You reached “${goal.title}”`, dedupe: goalKey(goal, progress) }) && goal.kind !== "target") continue;
    if (goal.isPublic) {
      const detail = goal.kind === "target" ? `Target: ${amount(goal.target)} ${goal.unit}` : `${amount(progress.current)} ${goal.unit} ${progress.periodLabel}`;
      milestone("goal", goal.title, detail.trim(), { metric: goal.metric });
    }
    badge("goal-getter");
  }
  if (db.all("notes").filter((n) => n.kind === "goal").length >= 5) badge("goal-5");
  return made;
}

function report(posts: PostRow[], start: string, end: string, sharedOnly: boolean): Report {
  const window = posts.filter((p) => dayOf(p.at) >= start && dayOf(p.at) <= end);
  const count = (kind: Category) => window.filter((p) => p.kind === kind).length;
  const weights = window.flatMap((p) => (p.data.type === "weight" && p.data.value && (!sharedOnly || p.data.shareNumber) ? [p.data.value] : []));
  const calories = window.flatMap((p) => (p.data.type === "calories" && p.data.consumed != null && (!sharedOnly || p.data.shareNumber) ? [{ consumed: p.data.consumed, target: p.data.target ?? 0 }] : []));
  return {
    start,
    end,
    activeDays: new Set(window.map((p) => dayOf(p.at))).size,
    workouts: count("workout"),
    stretches: count("stretch"),
    weighIns: count("weight"),
    meals: count("meal"),
    workoutMinutes: sum(window.map((p) => (p.data.type === "workout" ? Math.trunc(p.data.durationMin || 0) : 0))),
    volume: round(sum(window.flatMap((p) => [...workoutSets(p)].map(([, set]) => (set.weight ?? 0) * (set.reps ?? 0))))),
    stretchMinutes: round(sum(window.flatMap((p) => (p.data.type === "stretch" ? p.data.stretches.map((e) => e.holdSec * e.rounds) : []))) / 60),
    weightChange: weights.length >= 2 ? round(weights[weights.length - 1] - weights[0], 1) : null,
    avgCalories: calories.length ? round(sum(calories.map((c) => c.consumed)) / calories.length) : null,
    daysUnderTarget: calories.filter((c) => c.consumed <= c.target).length,
  };
}

export function dashboard(db: PreviewDb, user: UserRow, viewer: UserRow): Dashboard {
  const self = user.id === viewer.id;
  const posts = userPosts(db, user.id);
  const now = today();
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(dayOf(p.at), (counts.get(dayOf(p.at)) ?? 0) + 1);
  const rest = restDays(db, user.id);

  const heatmap: Dashboard["heatmap"] = [];
  for (let day = addDays(mondayOf(now), -7 * 17); day <= now; day = addDays(day, 1)) heatmap.push({ date: day, count: counts.get(day) ?? 0, rest: rest.has(day) });

  const lifts = new Map<string, LiftPoint[]>();
  for (const p of posts) {
    const session = new Map<string, LiftPoint>();
    for (const [key, { weight, reps }] of workoutSets(p)) {
      if (!weight || !reps) continue;
      const point = session.get(key) ?? { date: dayOf(p.at), t: p.at, heaviest: 0, oneRm: 0, volume: 0 };
      point.heaviest = Math.max(point.heaviest, weight);
      point.oneRm = Math.max(point.oneRm, round(reps <= 1 ? weight : weight * (1 + Math.min(reps, 12) / 30), 1));
      point.volume += weight * reps;
      session.set(key, point);
    }
    for (const [key, point] of session) lifts.set(key, [...(lifts.get(key) ?? []), point]);
  }

  const [weekStart, weekEnd] = periodBounds("week", now);
  const [monthStart, monthEnd] = periodBounds("month", now);
  const lastMonthEnd = addDays(monthStart, -1);
  const reports: Dashboard["reports"] = {
    week: report(posts, weekStart, weekEnd, !self),
    lastWeek: report(posts, addDays(weekStart, -7), addDays(weekStart, -1), !self),
    month: report(posts, monthStart, monthEnd, !self),
    lastMonth: report(posts, `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd, !self),
  };
  const showCalories = self || user.privacy.calories;
  for (const r of Object.values(reports)) {
    if (!showCalories) r.avgCalories = r.daysUnderTarget = null;
  }

  return {
    userId: user.id,
    today: now,
    streak: streak(new Set(counts.keys()), now, rest),
    totals: Object.fromEntries(ACTIVITY.map((k) => [k, posts.filter((p) => p.kind === k).length])) as Dashboard["totals"],
    heatmap,
    weight: posts.flatMap((p) => (p.data.type === "weight" && p.data.value && (self || p.data.shareNumber) ? [{ date: dayOf(p.at), t: p.at, value: p.data.value }] : [])),
    lifts: [...lifts]
      .map(([exerciseId, points]) => ({ exerciseId, name: db.get("exercises", exerciseId)?.name ?? exerciseId, added: db.get("exercises", exerciseId)?.metric === "reps", points, sessions: points.length, best: Math.max(...points.map((pt) => pt.heaviest)) }))
      .sort((a, b) => b.sessions - a.sessions),
    calories: showCalories
      ? posts.flatMap((p) => (p.data.type === "calories" && p.data.consumed != null && (self || p.data.shareNumber) ? [{ date: dayOf(p.at), consumed: p.data.consumed, target: p.data.target, burned: p.data.burned }] : []))
      : [],
    reports,
    loggedToday: (counts.get(now) ?? 0) > 0,
  };
}

/* ---------- Food and plans, for their owner only ---------- */

export function fuel(db: PreviewDb, user: UserRow): Fuel {
  const last = userPosts(db, user.id).filter((p) => p.data.type === "weight").pop();
  const weight = last?.data.type === "weight" ? last.data.value : null;
  return fuelFor({ ...DEFAULT_NUTRITION, ...user.nutrition }, { heightIn: user.heightIn, weight, weighedAt: weight ? last!.at : null, fallback: user.calorieTarget });
}

export function foodDays(db: PreviewDb, userId: string, days = 7): FoodDay[] {
  const out = Array.from({ length: days }, (_, i): FoodDay => ({ day: addDays(today(), i - days + 1), meals: 0, logged: null, calories: 0, protein: 0, carbs: 0, fat: 0 }));
  for (const post of userPosts(db, userId)) {
    const row = out.find((d) => d.day === dayOf(post.at));
    if (!row) continue;
    if (post.data.type === "calories") row.logged = post.data.consumed;
    if (post.data.type !== "meal") continue;
    row.meals++;
    for (const item of post.data.items) for (const key of ["calories", "protein", "carbs", "fat"] as const) row[key] = round(row[key] + (item[key] ?? 0), 1);
  }
  return out;
}

export function upcoming(db: PreviewDb, userId: string, days = 7): UpcomingPlan[] {
  const out = db.all("plans").flatMap((plan): UpcomingPlan[] => {
    if (plan.userId !== userId || plan.kind === "rest") return [];
    const day = Array.from({ length: days }, (_, i) => addDays(today(), i)).find((d) => planOccurs(plan, d) && !plan.doneDays.includes(d));
    return day ? [{ planId: plan.id, title: plan.title, kind: plan.kind, day, startTime: plan.startTime, routineId: plan.routineId, exercises: plan.items?.length ?? 0 }] : [];
  });
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.startTime ?? "24").localeCompare(b.startTime ?? "24") || Number(a.planId) - Number(b.planId));
}

const AWAY_DAYS = 3;

/** The last active day of someone who has been quiet for three days or more, else null. Rest days don't count. */
export function awaySince(days: Set<string>, now: string, rest: Set<string>): string | null {
  const last = [...days].filter((d) => d <= now).sort().pop();
  if (!last) return null;
  let quiet = 0;
  for (let day = addDays(last, 1); day <= now; day = addDays(day, 1)) if (!rest.has(day)) quiet++;
  return quiet >= AWAY_DAYS ? last : null;
}

/** Streak, today's check-in, and whether they've been quiet for a while, for the top of the feed. */
export function memberSummary(db: PreviewDb, userId: string): { streak: number; checkedIn: boolean; away: boolean; waves: string[] } {
  const days = new Set(userPosts(db, userId).map((p) => dayOf(p.at)));
  const now = today();
  const rest = restDays(db, userId);
  const since = awaySince(days, now, rest);
  // The sample posts move along with today, so a wave is matched by its time, not by the exact day it answered.
  const waves = since ? db.all("waves").filter((w) => w.receiverId === userId && dayOf(w.at) >= since).map((w) => w.senderId) : [];
  return { streak: streak(days, now, rest).current, checkedIn: days.has(now), away: since !== null, waves: [...new Set(waves)] };
}

/* ---------- The whole group ---------- */

const GROUP_STEPS: Record<GroupKind, [first: number[], every: number]> = {
  activities: [[50, 100, 250, 500], 500],
  miles: [[50, 100, 250, 500], 500],
  weeks: [[1, 4, 8, 12, 26, 52], 26],
};

/** Every milestone reached at `upto`, plus the next one. */
function groupSteps(kind: GroupKind, upto: number): number[] {
  const steps = [...GROUP_STEPS[kind][0]];
  while (steps[steps.length - 1] <= upto) steps.push(steps[steps.length - 1] + GROUP_STEPS[kind][1]);
  return [...steps.filter((s) => s <= upto), steps.find((s) => s > upto)!];
}

/** What everyone has done together. Only totals of things every member can already see. */
export function groupProgress(db: PreviewDb): GroupProgress {
  const totals: Record<GroupKind, number> = { activities: 0, miles: 0, weeks: 0 };
  const reached: GroupProgress["reached"] = [];
  const add = (kind: GroupKind, amount: number, at: number) => {
    const before = totals[kind];
    totals[kind] += amount;
    for (const target of groupSteps(kind, totals[kind]).slice(0, -1)) if (target > before) reached.push({ id: `${kind}:${target}`, kind, target, at });
  };
  const weeks = new Map<string, Map<string, number>>();
  const posts = db.all("posts").filter((p) => p.kind !== "milestone").sort((a, b) => a.at - b.at || Number(a.id) - Number(b.id));
  for (const post of posts) {
    add("activities", 1, post.at);
    const miles = post.data.type === "workout" ? post.data.exercises.flatMap((e) => e.sets).reduce((n, set) => n + (set.done === false || set.kind === "warmup" ? 0 : (set.distance ?? 0)), 0) : 0;
    if (miles) add("miles", miles, post.at);
    const day = dayOf(post.at);
    const monday = addDays(day, -weekdayOf(day));
    const seen = weeks.get(monday) ?? new Map<string, number>();
    if (!seen.has(post.userId)) seen.set(post.userId, post.at);
    weeks.set(monday, seen);
  }
  for (const [monday, seen] of [...weeks].sort(([a], [b]) => a.localeCompare(b))) {
    const there = db.all("users").filter((u) => u.active && u.joined <= monday);
    if (there.length > 1 && there.every((u) => seen.has(u.id))) add("weeks", 1, Math.max(...there.map((u) => seen.get(u.id)!)));
  }
  return {
    totals: (Object.keys(totals) as GroupKind[]).map((kind) => ({ kind, value: round(totals[kind], 1), next: groupSteps(kind, totals[kind]).pop()! })),
    reached: reached.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)),
  };
}
