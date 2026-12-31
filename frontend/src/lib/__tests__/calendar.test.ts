import { describe, expect, it } from "vitest";
import type { CalendarDay, DayPlan } from "../../data/types";
import { addDays, addMonths, bestRun, canJoin, mondayOf, monthOf, range, summarize, withPlan } from "../calendar";
import { pastDay } from "../util";

const plan = (p: Partial<DayPlan> = {}): DayPlan => ({ id: "1", userId: "1", title: "Legs", kind: "workout", routineId: null, startTime: null, notes: "", weekly: false, done: false, ticked: false, going: [], ...p });
const day = (posts: string[] = [], plans: DayPlan[] = [], rest = false): CalendarDay => ({ posts: posts.map((userId, i) => ({ id: String(i), userId, kind: "workout", title: "x", at: i })), plans, rest });

describe("days", () => {
  it("walks across months, years and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(range("2026-10-30", "2026-11-03")).toHaveLength(5);
    expect(range("2027-03-12", "2027-03-16")).toHaveLength(5);
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
    expect(monthOf("2028-02-10")).toEqual({ first: "2028-02-01", last: "2028-02-29" });
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
  });
  it("dates an entry in the past only", () => {
    const now = new Date(2027, 0, 5, 9).getTime();
    expect(new Date(pastDay("2027-01-04", now)!).getDate()).toBe(4);
    for (const bad of [null, "2027-01-05", "2027-01-06", "2025-01-01", "soon", "2027-99-01"]) expect(pastDay(bad, now)).toBeNull();
  });
});

it("finds the best run: rest days bridge it without adding to it, and nothing ahead of today counts", () => {
  const list = range("2027-01-01", "2027-01-08");
  const days = { "2027-01-01": day(["1"]), "2027-01-02": day([], [], true), "2027-01-03": day(["1"]), "2027-01-04": day([], [plan({ kind: "rest" })]), "2027-01-06": day(["1"]) };
  expect(bestRun(days, list, "2027-01-08")).toBe(2);
  expect(bestRun(days, list, "2027-01-01")).toBe(1);
  expect(bestRun({}, list, "2027-01-08")).toBe(0);
});

it("sums up a stretch of days", () => {
  const days = {
    "2027-01-01": day(["1", "2"], [plan({ done: true }), plan({ kind: "rest" })]),
    "2027-01-02": day(["1"], [plan()]),
    "2027-01-03": day([], [plan(), plan({ done: true })]),
    "2027-01-04": day([], [plan()]),
  };
  expect(summarize(days, range("2027-01-01", "2027-01-04"), "2027-01-03", 2)).toEqual({ past: 3, active: 2, workouts: 3, planned: 3, done: 2, best: 2, ahead: 2, people: 2, together: 1 });
});

it("knows what can be joined", () => {
  const theirs = plan({ userId: "2" });
  expect(canJoin(theirs, "2027-01-05", "1", "2027-01-05")).toBe(true);
  expect(canJoin(theirs, "2027-01-04", "1", "2027-01-05")).toBe(false);
  expect(canJoin({ ...theirs, going: ["1"] }, "2027-01-05", "1", "2027-01-05")).toBe(false);
  expect(canJoin(plan(), "2027-01-05", "1", "2027-01-05")).toBe(false);
});

it("shows a move and a tick before the answer, without touching what it was given", () => {
  const days = { a: day([], [plan()]) };
  const moved = withPlan(days, "1", "a", { to: "b" });
  expect([moved.a.plans.length, moved.b.plans.length, days.a.plans.length]).toEqual([0, 1, 1]);
  expect(withPlan(days, "1", "a", { done: true }).a.plans[0]).toMatchObject({ done: true, ticked: true });
  expect(withPlan(days, "9", "a", { to: "b" })).toBe(days);
});
