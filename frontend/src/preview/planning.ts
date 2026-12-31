/** Calendar rules for the preview. Mirrors backend/cavvie/planning.py. */
import type { CalendarDay } from "../data/types";
import { addDays, dayOf, type PlanRow, type PreviewDb, type UserRow } from "./db";
import { planOccurs, userPosts } from "./rules";

const POST_FOR: Partial<Record<PlanRow["kind"], string>> = { workout: "workout", cardio: "workout", stretch: "stretch" };

const byNumber = (a: { id: string }, b: { id: string }) => Number(a.id) - Number(b.id);
const byTime = (a: { id: string; startTime: string | null }, b: { id: string; startTime: string | null }) => (a.startTime ?? "24").localeCompare(b.startTime ?? "24") || byNumber(a, b);

/** Everyone else in on a hosted plan that day: the host first, then whoever joined. */
function going(db: PreviewDb, plan: PlanRow, day: string): string[] {
  const root = plan.hostPlanId ?? plan.id;
  const on = plan.hostPlanId ? plan.hostDay : day;
  const guests = db.all("plans").filter((p) => p.hostPlanId === root && p.hostDay === on).sort(byNumber);
  const host = db.get("plans", root);
  return guests.length && host ? [host.userId, ...guests.map((g) => g.userId)].filter((id) => id !== plan.userId) : [];
}

export function calendarDays(db: PreviewDb, users: UserRow[], viewer: string, first: string, last: string, group = false): Record<string, CalendarDay> {
  const days: Record<string, CalendarDay> = {};
  const cell = (day: string) => (days[day] ??= { posts: [], plans: [], rest: false });
  const today = dayOf(Date.now());
  const logged = new Map<string, number>();
  const restShown = new Set(users.filter((u) => u.id === viewer || u.privacy.rest_days).map((u) => u.id));
  for (const u of users)
    for (const p of userPosts(db, u.id)) {
      const day = dayOf(p.at);
      if (day < first || day > last || p.kind === "milestone") continue;
      cell(day).posts.push({ id: p.id, userId: u.id, kind: p.kind, title: p.title, at: p.at });
      const key = `${day} ${u.id} ${p.kind}`;
      logged.set(key, (logged.get(key) ?? 0) + 1);
    }
  if (!group) for (const m of db.all("metrics")) if (restShown.has(m.userId) && m.restDay && m.day >= first && m.day <= last) cell(m.day).rest = true;

  const ids = new Set(users.map((u) => u.id));
  const plans = db.all("plans").filter((p) => ids.has(p.userId) && (p.kind !== "rest" || (!group && restShown.has(p.userId)))).sort(byTime);
  const shown = new Set(plans.map((p) => p.id));
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const here = plans.filter((p) => planOccurs(p, day));
    // A past plan counts as done when something of its kind was logged that day, one post per plan.
    const spare = (p: PlanRow, by: number) => {
      const key = `${day} ${p.userId} ${POST_FOR[p.kind]}`;
      const left = logged.get(key) ?? 0;
      logged.set(key, left + by);
      return left;
    };
    for (const p of here) if (p.doneDays.includes(day)) spare(p, -1);
    for (const p of here) {
      const ticked = p.doneDays.includes(day);
      const done = ticked || (day < today && spare(p, 0) > 0 && spare(p, -1) > 0);
      if (group && p.hostPlanId && shown.has(p.hostPlanId)) continue;
      cell(day).plans.push({
        id: p.id, userId: p.userId, title: p.title, kind: p.kind, routineId: p.routineId, startTime: p.startTime, notes: p.notes, weekly: p.repeat === "weekly",
        done, ticked, going: going(db, p, day),
      });
    }
  }
  for (const c of Object.values(days)) c.posts.sort((a, b) => a.at - b.at || byNumber(a, b));
  return days;
}

/** A one-off on `day` with the same content. */
export function copyOf(db: PreviewDb, plan: PlanRow, userId: string, day: string): PlanRow {
  return { ...plan, id: db.newId(), userId, startDay: day, repeat: "none", weekdays: [], untilDay: null, doneDays: [], skipDays: [], hostPlanId: null, hostDay: null };
}

export function skip(db: PreviewDb, plan: PlanRow, day: string, skipped = true): PlanRow {
  const rest = plan.skipDays.filter((d) => d !== day);
  return db.put("plans", { ...plan, skipDays: skipped ? [...rest, day].sort() : rest });
}

const rehost = (db: PreviewDb, from: string, to: string, on: (day: string) => boolean) => {
  for (const g of db.all("plans")) if (g.hostPlanId === from && g.hostDay && on(g.hostDay)) db.put("plans", { ...g, hostPlanId: to });
};

/** Take one day out of a weekly plan, as a plan of its own. */
export function splitOff(db: PreviewDb, plan: PlanRow, day: string): PlanRow {
  const one = db.put("plans", { ...copyOf(db, plan, plan.userId, day), doneDays: plan.doneDays.filter((d) => d === day) });
  skip(db, { ...plan, doneDays: plan.doneDays.filter((d) => d !== day) }, day);
  rehost(db, plan.id, one.id, (d) => d === day);
  return one;
}

/** End a weekly plan the day before `day` and return the plan that goes on from there. */
export function splitFrom(db: PreviewDb, plan: PlanRow, day: string): PlanRow {
  let earlier = false;
  for (let d = plan.startDay; d < day && !earlier; d = addDays(d, 1)) earlier = planOccurs(plan, d);
  if (!earlier) return plan;
  const rest = db.put("plans", {
    ...plan, id: db.newId(), startDay: day, doneDays: plan.doneDays.filter((d) => d >= day), skipDays: plan.skipDays.filter((d) => d >= day),
  });
  db.put("plans", { ...plan, untilDay: addDays(day, -1), doneDays: plan.doneDays.filter((d) => d < day), skipDays: plan.skipDays.filter((d) => d < day) });
  rehost(db, plan.id, rest.id, (d) => d >= day);
  return rest;
}

/** After one of my plans changed, the people who joined come along, or keep a plan of their own. */
export function bringGuests(db: PreviewDb, plan: PlanRow, movedTo: string | null) {
  const today = dayOf(Date.now());
  for (const g of db.all("plans")) {
    if (g.hostPlanId !== plan.id || g.startDay < today || g.doneDays.length) continue;
    const day = movedTo ?? g.hostDay!;
    if (planOccurs(plan, day)) db.put("plans", { ...g, startDay: day, startTime: plan.startTime, hostDay: day });
    else db.put("plans", { ...g, hostPlanId: null, hostDay: null });
  }
}

/** They keep the plan, on their own. */
export function releaseGuests(db: PreviewDb, planId: string, day?: string) {
  for (const g of db.all("plans")) if (g.hostPlanId === planId && (!day || g.hostDay === day)) db.put("plans", { ...g, hostPlanId: null, hostDay: null });
}

/** Repeat a week's plans in another week, leaving out what is there already. */
export function copyWeek(db: PreviewDb, userId: string, week: string, to: string): PlanRow[] {
  const gap = Math.round((Date.parse(to) - Date.parse(week)) / 86_400_000);
  const plans = db.all("plans").filter((p) => p.userId === userId).sort(byNumber);
  const added: PlanRow[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(week, i);
    const target = addDays(day, gap);
    const there = plans.filter((p) => planOccurs(p, target));
    for (const p of plans) {
      if (!planOccurs(p, day) || planOccurs(p, target, false)) continue;
      if (there.some((x) => x.title === p.title && x.kind === p.kind && x.startTime === p.startTime)) continue;
      added.push(db.put("plans", copyOf(db, p, userId, target)));
    }
  }
  return added;
}
