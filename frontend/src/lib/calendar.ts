import type { CalendarDay, DayPlan } from "../data/types";
import { isoDate, weekdayIndex } from "./util";

/* Days are "YYYY-MM-DD" in the viewer's own time zone. Weeks start on Monday, like the server's. */

export const parseDay = (day: string) => new Date(`${day}T12:00:00`);

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export const mondayOf = (day: string) => addDays(day, -weekdayIndex(day));

/** Every day from the first to the last. */
export function range(first: string, last: string): string[] {
  const out = [];
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}

export function monthOf(day: string): { first: string; last: string } {
  const d = parseDay(day);
  return { first: isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), last: isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

/** The same date in another month, or its last day when that month is shorter. */
export function addMonths(day: string, n: number): string {
  const d = parseDay(day);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return isoDate(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

type Days = Record<string, CalendarDay | undefined>;

const isActive = (cell?: CalendarDay) => Boolean(cell?.posts.length);
/** A day off that keeps a run going: marked, or planned. */
export const isRest = (cell?: CalendarDay) => Boolean(cell && (cell.rest || cell.plans.some((p) => p.kind === "rest")));

/** The longest run of active days. Rest days in between keep it going but don't add to it. */
export function bestRun(days: Days, list: string[], today: string): number {
  let best = 0;
  let run = 0;
  for (const day of list) {
    if (day > today) break;
    if (isActive(days[day])) best = Math.max(best, ++run);
    else if (!isRest(days[day])) run = 0;
  }
  return best;
}

/** How full a day was, 0 to 4, like the heatmap. */
export const level = (cell?: CalendarDay) => Math.min(4, cell?.posts.length ?? 0);

export interface Summary {
  /** Days up to today. */
  past: number;
  active: number;
  workouts: number;
  /** Plans up to today that asked for something. Today's count once they're done. */
  planned: number;
  done: number;
  best: number;
  /** Still to come. */
  ahead: number;
  /** For the group: who logged something, and days everyone did. */
  people: number;
  together: number;
}

export function summarize(days: Days, list: string[], today: string, members = 1): Summary {
  const out: Summary = { past: 0, active: 0, workouts: 0, planned: 0, done: 0, best: bestRun(days, list, today), ahead: 0, people: 0, together: 0 };
  const people = new Set<string>();
  for (const day of list) {
    const cell = days[day];
    const plans = (cell?.plans ?? []).filter((p) => p.kind !== "rest");
    const done = plans.filter((p) => p.done).length;
    out.done += done;
    out.planned += day < today ? plans.length : done;
    out.ahead += day < today ? 0 : plans.length - done;
    if (day > today) continue;
    out.past++;
    if (!isActive(cell)) continue;
    out.active++;
    out.workouts += cell!.posts.filter((p) => p.kind === "workout").length;
    const here = new Set(cell!.posts.map((p) => p.userId));
    here.forEach((id) => people.add(id));
    if (members > 1 && here.size >= members) out.together++;
  }
  out.people = people.size;
  return out;
}

/** With everyone on one calendar, a plan someone else didn't get to is nobody's business. */
export const worthShowing = (plan: DayPlan, day: string, me: string, today: string) => plan.userId === me || plan.done || day >= today;

/** Someone else's plan I could still join. */
export const canJoin = (plan: DayPlan, day: string, me: string, today: string) => plan.userId !== me && plan.kind !== "rest" && !plan.done && day >= today && !plan.going.includes(me);

/** Shows a move or a tick at once, before the server has answered. */
export function withPlan(days: Record<string, CalendarDay>, id: string, from: string, change: { to?: string; done?: boolean }): Record<string, CalendarDay> {
  const plan = days[from]?.plans.find((p) => p.id === id);
  if (!plan) return days;
  const next = { ...plan, ...(change.done === undefined ? {} : { done: change.done, ticked: change.done }) };
  const to = change.to ?? from;
  const out = { ...days, [from]: { ...days[from], plans: days[from].plans.filter((p) => p !== plan) } };
  const cell = out[to] ?? { posts: [], plans: [], rest: false };
  out[to] = { ...cell, plans: [...cell.plans, next].sort((a, b) => (a.startTime ?? "24").localeCompare(b.startTime ?? "24") || Number(a.id) - Number(b.id)) };
  return out;
}
