import { useCallback, useEffect, useRef, useState } from "react";
import type { CalendarPlan, Dashboard, EarnedAchievement, FoodDay, Goal, Routine, SavedMeal, UpcomingPlan, User } from "../data/types";
import { api, errorMessage } from "../lib/api";
import { useStore } from "./store";

interface Query<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Answers kept in memory for this visit, so a page you return to is there at once and then refreshes. */
const kept = new Map<string, unknown>();

/**
 * GET a path and keep the result. `deps` beyond the path re-fetch (e.g. after a post).
 * With `viewer`, the last answer is remembered for that member only.
 */
export function useApi<T>(path: string | null, deps: unknown[] = [], viewer?: string): Query<T> {
  const key = viewer && path ? `${viewer} ${path}` : null;
  const [data, setData] = useState<T | undefined>(() => (key ? (kept.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [tick, setTick] = useState(0);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    if (last.current !== path) setData(key ? (kept.get(key) as T | undefined) : undefined); // a different resource: don't show the old one
    last.current = path;
    setLoading(true);
    api
      .get<T>(path, controller.signal)
      .then((d) => {
        if (key) kept.set(key, d);
        setData(d);
        setError(null);
      })
      .catch((err) => {
        if ((err as Error).name !== "AbortError") setError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}

/** Dashboard numbers for a member. Re-fetches whenever the store's goals or posts change. */
export function useDashboard(handle: string | undefined) {
  const { state, me } = useStore();
  const version = `${state.posts.length}:${state.goals.map((g) => g.current).join(",")}`;
  return useApi<Dashboard>(handle ? `/users/${handle}/dashboard` : null, [version], me.id);
}

export interface ProfileData {
  user: User;
  goals: Goal[];
  earned: EarnedAchievement[];
  routines: Routine[];
  savedMeals: SavedMeal[];
  metrics: { stepsAvg: number | null; sleepAvgHr: number | null; restDaysWk: number | null };
}

export function useProfile(handle: string | undefined) {
  const { state, me } = useStore();
  const version = `${state.goals.length}:${state.routines.length}:${state.earned.length}`;
  return useApi<ProfileData>(handle ? `/users/${handle}` : null, [version], me.id);
}

const PLANS_CHANGED = "cavvie:plans";

/** How much of a weekly plan a change is about: one day, or that day and every later one. */
export interface PlanScope {
  scope: "day" | "later";
  day: string;
}
const scoped = (part?: PlanScope | null) => (part ? `?scope=${part.scope}&day=${part.day}` : "");

async function changePlans<T>(call: Promise<T>): Promise<T> {
  const answer = await call;
  window.dispatchEvent(new Event(PLANS_CHANGED));
  return answer;
}

/** Adds a calendar plan, or changes the one with `id`. Ids go out as numbers, the way the API takes them. */
export function savePlan(plan: Partial<CalendarPlan> & Pick<CalendarPlan, "title" | "kind" | "startDay">, id?: string, part?: PlanScope | null): Promise<CalendarPlan> {
  const body = {
    title: plan.title, kind: plan.kind, startDay: plan.startDay, repeat: plan.repeat ?? "none", weekdays: plan.weekdays ?? [], untilDay: plan.untilDay ?? null,
    routineId: plan.routineId ? Number(plan.routineId) : null, startTime: plan.startTime ?? null, items: plan.items?.length ? plan.items : null, notes: plan.notes ?? "",
  };
  return changePlans(id ? api.put<CalendarPlan>(`/plans/${id}${scoped(part)}`, body) : api.post<CalendarPlan>("/plans", body));
}

export const deletePlan = (id: string, part?: PlanScope | null) => changePlans(api.delete(`/plans/${id}${scoped(part)}`));

/** Leaves one day out of a weekly plan, or puts it back. */
export const skipPlan = (id: string, day: string, skipped = true) => changePlans(api.post<CalendarPlan>(`/plans/${id}/skip`, { day, skipped }));

export const tickPlan = (id: string, day: string, done: boolean) => changePlans(api.post<CalendarPlan>(`/plans/${id}/done`, { day, done }));

/** Moves one day of a plan. Out of a weekly plan, that day becomes a plan of its own. */
export const movePlan = (id: string, day: string, to: string) => changePlans(api.post<CalendarPlan>(`/plans/${id}/move`, { day, to }));

export const joinPlan = (id: string, day: string) => changePlans(api.post<CalendarPlan>(`/plans/${id}/join`, { day }));

export const leavePlan = (id: string, day: string) => changePlans(api.delete(`/plans/${id}/join?day=${day}`));

/** Both weeks by their Monday. Answers with what was added. */
export const copyWeek = (week: string, to: string) => changePlans(api.post<{ items: CalendarPlan[] }>("/plans/copy-week", { week, to }));

/** Goes up whenever a plan of mine changes. */
export function usePlansVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const changed = () => setVersion((v) => v + 1);
    window.addEventListener(PLANS_CHANGED, changed);
    return () => window.removeEventListener(PLANS_CHANGED, changed);
  }, []);
  return version;
}

/** What I have planned for the next seven days. */
export function useUpcoming() {
  const { state, me } = useStore();
  const version = usePlansVersion();
  return useApi<{ items: UpcomingPlan[] }>("/plans/upcoming", [version, state.posts.length], me.id);
}

/** My calories and macros per day for the last week, today last. */
export function useFoodDays() {
  const { state, me } = useStore();
  const version = state.posts.filter((p) => p.userId === me.id && (p.kind === "meal" || p.kind === "calories")).map((p) => `${p.id}:${p.editedAt ?? ""}`).join();
  return useApi<{ days: FoodDay[] }>("/me/food", [version], me.id);
}
