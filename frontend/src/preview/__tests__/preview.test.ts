import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CalendarDay, CalendarPlan, CalendarWindow, ChatMessage, Dashboard, FoodDay, Fuel, Goal, GroupProgress, Me, Post, SavedMeal, UpcomingPlan, User } from "../../data/types";
import type { LibraryPayload } from "../../data/library";
import { addDays, dayOf, PreviewDb, rebase, weekdayOf, type Seed } from "../db";
import { fuel } from "../rules";
import { PreviewServer } from "../server";
import type { SavedStore } from "../storage";
import group from "../data/group.json";
import library from "../data/library.json";
import expectedJson from "./expected.json";

const seed = group as Seed;
const expected = expectedJson as { now: number; members: Record<string, unknown>; goals: Goal[]; group: GroupProgress; fuel: Record<string, Fuel>; food: FoodDay[]; upcoming: UpcomingPlan[]; calendar: Record<string, CalendarDay>; groupCalendar: Record<string, CalendarDay>; dashboards: Record<string, Dashboard> };
const HOUR = 3600_000;

class Memory implements SavedStore {
  saved = new Map<string, unknown>();
  async load() {
    return new Map(this.saved);
  }
  save(key: string, value: unknown) {
    if (value === undefined) this.saved.delete(key);
    else this.saved.set(key, structuredClone(value));
  }
}

function boot(store = new Memory()) {
  const server = new PreviewServer({ seed, library: library as unknown as LibraryPayload, saved: new Map(store.saved), store, howto: async () => ({ exercises: {}, stretches: {} }) });
  return { store, call: <T = any>(method: string, path: string, body?: unknown) => server.handle(method, path, body) as Promise<T> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Equal, allowing the last rounded digit to differ between Python and JavaScript. */
function same(actual: unknown, wanted: unknown, path = "") {
  if (typeof wanted === "number") return expect(Math.abs((actual as number) - wanted), `${path}: ${actual} vs ${wanted}`).toBeLessThanOrEqual(0.11);
  if (wanted === null || typeof wanted !== "object") return expect(actual ?? null, path).toBe(wanted);
  expect(Object.keys(actual as object).length, `${path} size`).toBeGreaterThanOrEqual(Object.keys(wanted).length);
  for (const [k, v] of Object.entries(wanted)) if (k !== "t") same((actual as Record<string, unknown>)[k], v, `${path}.${k}`);
}

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const zone = env.TZ;
beforeAll(() => {
  env.TZ = "America/Chicago"; // the demo group's time zone, so days match the server's
  vi.useFakeTimers({ now: expected.now, toFake: ["Date"] });
});
afterAll(() => {
  vi.useRealTimers();
  if (zone === undefined) delete env.TZ;
  else env.TZ = zone;
});

describe("preview matches the Flask app", () => {
  it("streaks and check-ins", async () => {
    const { members } = await boot().call("GET", "/bootstrap");
    same(members, expected.members);
  });
  it("goals, with private numbers hidden", async () => {
    const { goals } = await boot().call<{ goals: Goal[] }>("GET", "/bootstrap");
    // completedAt can differ: Sam's finished goals are settled as old news.
    same(goals.map((g) => ({ ...g, completedAt: null })), expected.goals.map((g) => ({ ...g, completedAt: null })));
  });
  it("group totals and milestones", async () => {
    same(await boot().call("GET", "/group"), expected.group);
  });
  it("calorie targets, food totals and what's planned", async () => {
    const db = new PreviewDb(seed, library as unknown as LibraryPayload, new Memory());
    for (const user of db.all("users")) same(fuel(db, user), { ...expected.fuel[user.id], weighedAt: fuel(db, user).weighedAt }, user.handle);
    const { call } = boot();
    expect((await call<Me>("GET", "/me")).calorieTarget).toBe(expected.fuel["1"].target);
    same((await call("GET", "/me/food")).days, expected.food);
    same((await call("GET", "/plans/upcoming")).items, expected.upcoming);
  });
  it.each([["mine", "/users/sam/calendar", "calendar"], ["the group's", "/calendar", "groupCalendar"]] as const)("the calendar: %s", async (_, path, key) => {
    const today = dayOf(expected.now);
    const { days } = await boot().call<CalendarWindow>("GET", `${path}?from=${addDays(today, -3)}&to=${addDays(today, 30)}`);
    expect(Object.keys(days).sort()).toEqual(Object.keys(expected[key]).sort());
    // Times of posts are settled relative to now, so only their order counts here.
    const bare = (d: CalendarDay) => ({ rest: d.rest, plans: d.plans, posts: d.posts.map((p) => [p.id, p.userId, p.kind, p.title]) });
    for (const [day, want] of Object.entries(expected[key])) expect(bare(days[day]), day).toEqual(bare(want));
  });
  it.each(Object.keys(expected.dashboards))("dashboard of %s", async (handle) => {
    same(await boot().call("GET", `/users/${handle}/dashboard`), expected.dashboards[handle], handle);
  });
});

describe("sample data moves to today", () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 40])("%i days after the export", (days) => {
    const now = expected.now + days * 24 * HOUR;
    const tables = rebase(seed, now);
    const today = dayOf(now);
    expect(Math.max(...tables.posts!.map((p) => p.at))).toBeLessThanOrEqual(now);
    // Weekly weigh-ins of generated history stay on Sundays, and there's no hole before the recent posts.
    const sam = tables.posts!.filter((p) => p.userId === "1");
    const weighIns = sam.filter((p) => p.title === "Weigh-in" && p.data.type === "weight" && new Date(p.at).getHours() === 7);
    expect(weighIns.length).toBeGreaterThan(10);
    for (const p of weighIns) expect(weekdayOf(dayOf(p.at))).toBe(6);
    const history = tables.posts!.filter((p) => dayOf(p.at) <= addDays(today, -4)).map((p) => dayOf(p.at));
    expect(history.sort().pop()).toBe(addDays(today, -4));
  });
});

describe("a visitor's changes", () => {
  const weight = (value: number, shareNumber = true) => ({ title: "Weigh-in", data: { type: "weight", value, shareNumber } });

  it("chat replies and reactions, with quotes that outlive the original", async () => {
    const { store, call } = boot();
    const { items } = await call<{ items: ChatMessage[] }>("GET", "/messages");
    const first = items[0];
    const reply = await call<ChatMessage>("POST", "/messages", { text: "Same", replyTo: Number(first.id) });
    expect(reply.replyTo).toEqual({ id: first.id, userId: first.userId, text: first.text });
    expect((await call<ChatMessage>("PUT", `/messages/${first.id}/reaction`, { emoji: "🔥" })).reactions["🔥"]).toContain("1");
    await call("DELETE", `/messages/${items[1].id}`);
    const later = await boot(store).call<{ items: ChatMessage[] }>("GET", "/messages");
    expect(later.items[0].reactions["🔥"]).toContain("1");
    expect(later.items.at(-1)?.replyTo?.id).toBe(first.id);
    expect((await call<ChatMessage>("PUT", `/messages/${first.id}/reaction`, { emoji: "🔥" })).reactions["🔥"] ?? []).not.toContain("1");
    await call("DELETE", `/messages/${first.id}`);
    expect((await call<{ items: ChatMessage[] }>("GET", "/messages")).items.at(-1)?.replyTo).toEqual({ id: first.id, userId: null, text: "" });
  });
  it("several reactions on one post, each taken back on its own", async () => {
    const { store, call } = boot();
    const { items } = await call<{ items: Post[] }>("GET", "/posts?limit=20");
    const url = `/posts/${items.find((p) => p.userId !== "1" && !Object.values(p.reactions).some((l) => l?.includes("1")))!.id}`;
    await call("PUT", `${url}/reaction`, { emoji: "🎉" });
    await call("PUT", `${url}/reaction`, { emoji: "🔥" });
    const mine = (p: Post) => Object.entries(p.reactions).filter(([, l]) => l?.includes("1")).map(([e]) => e).sort();
    expect(mine(await boot(store).call<Post>("GET", url))).toEqual(["🎉", "🔥"].sort());
    expect(mine(await call<Post>("PUT", `${url}/reaction`, { emoji: "🎉" }))).toEqual(["🔥"]);
  });
  it("waves reach only people who have been quiet, and are kept", async () => {
    const { store, call } = boot();
    type Members = { members: Record<string, { away: boolean; waves: string[]; checkedIn: boolean }>; users: { id: string; handle: string }[] };
    const { members, users } = await call<Members>("GET", "/bootstrap");
    const handle = (id: string) => users.find((u) => u.id === id)!.handle;
    const away = users.find((u) => members[u.id].away)!;
    const here = users.find((u) => members[u.id].checkedIn && u.id !== "1")!;
    await call("POST", `/users/${handle(away.id)}/wave`, {});
    await call("POST", `/users/${handle(away.id)}/wave`, {});
    expect((await boot(store).call<Members>("GET", "/bootstrap")).members[away.id].waves).toEqual(["1"]);
    await expect(call("POST", `/users/${handle(here.id)}/wave`, {})).rejects.toMatchObject({ status: 409 });
  });
  it("survive a reload, a week later too, and leave the sample data alone", async () => {
    const { store, call } = boot();
    const { post } = await call<{ post: Post }>("POST", "/posts", weight(210));
    const feed = await call<{ items: Post[] }>("GET", "/posts?limit=20");
    const other = feed.items.find((p) => p.userId !== "1" && !p.reactions["🎉"]?.includes("1"))!;
    await call("PUT", `/posts/${other.id}/reaction`, { emoji: "🎉" });
    await call("POST", `/posts/${other.id}/comments`, { text: "Nice one" });
    const mine = feed.items.find((p) => p.userId === "1" && p.kind !== "milestone" && p.id !== post.id)!;
    await call("PATCH", `/posts/${mine.id}`, { title: "Renamed" });
    await call("PATCH", "/me", { displayName: "Sammy", privacy: { restDays: false } });

    vi.setSystemTime(expected.now + 7 * 24 * HOUR);
    try {
      const later = boot(store);
      expect((await later.call<Post>("GET", `/posts/${post.id}`)).createdAt).toBe(post.createdAt);
      const cheered = await later.call<Post>("GET", `/posts/${other.id}`);
      expect(cheered.reactions["🎉"]).toContain("1");
      expect(cheered.comments.at(-1)?.text).toBe("Nice one");
      const renamed = await later.call<Post>("GET", `/posts/${mine.id}`);
      expect(renamed.title).toBe("Renamed");
      expect(renamed.createdAt).toBe(mine.createdAt + 7 * 24 * HOUR); // still "a day ago"
      const me = await later.call<Me>("GET", "/me");
      expect(me.name).toBe("Sammy");
      expect(me.privacy.restDays).toBe(false);
      expect(me.privacy.steps).toBe((await boot().call<Me>("GET", "/me")).privacy.steps);
    } finally {
      vi.setSystemTime(expected.now);
    }
    // A different visitor sees none of it.
    await expect(boot().call("GET", `/posts/${post.id}`)).rejects.toMatchObject({ status: 404 });
  });

  it("deletes stay deleted", async () => {
    const { store, call } = boot();
    const { items } = await call<{ items: Post[] }>("GET", "/posts?who=me");
    await call("DELETE", `/posts/${items[0].id}`);
    await expect(boot(store).call("GET", `/posts/${items[0].id}`)).rejects.toMatchObject({ status: 404 });
  });

  it("count toward goals and badges like the real thing", async () => {
    const { call } = boot();
    const { goal } = await call<{ goal: Goal }>("POST", "/goals", { title: "One weigh-in", kind: "target", metric: "weight", targetValue: 205, startValue: 212, isPublic: true });
    expect(goal.done).toBe(false);
    const { celebrations } = await call<{ celebrations: Post[] }>("POST", "/posts", weight(204));
    expect(celebrations.map((p) => p.title)).toContain("One weigh-in");
    // Celebrated once.
    const again = await call<{ celebrations: Post[] }>("POST", "/posts", weight(203.5));
    expect(again.celebrations.map((p) => p.title)).not.toContain("One weigh-in");
  });

  it("nothing old is celebrated on a first small change", async () => {
    const { call } = boot();
    const { celebrations } = await call<{ celebrations: Post[] }>("PATCH", "/goals/2", { title: "Train 4× a week" });
    expect(celebrations).toEqual([]);
  });

  it("keeps other members' private numbers out of every answer", async () => {
    const { call } = boot();
    const { users } = await call<{ users: User[] }>("GET", "/bootstrap");
    const hidden = users.filter((u) => u.id !== "1" && !u.privacy.calories);
    expect(hidden.length).toBeGreaterThan(0);
    let seen = 0;
    for (const u of hidden) {
      const meals = (await call<{ items: Post[] }>("GET", `/posts?who=${u.handle}&type=meal&limit=50`)).items;
      for (const p of meals) if (p.data.type === "meal") for (const i of p.data.items) expect([i.calories, i.protein, i.fat, ++seen > 0]).toEqual([null, null, null, true]);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("plans show on the calendar", async () => {
    const { call } = boot();
    const day = addDays(dayOf(expected.now), 1);
    const plan = await call("POST", "/plans", { title: "Swim", kind: "cardio", startDay: day, repeat: "none" });
    const cal = await call<CalendarWindow>("GET", `/users/sam/calendar?month=${day.slice(0, 7)}`);
    expect(cal.days[day].plans.map((p) => p.id)).toContain(plan.id);
  });

  it("a scheduled workout keeps its exercises, is announced on time and ticked off", async () => {
    const { store, call } = boot();
    const today = dayOf(expected.now);
    const at = new Date(expected.now);
    const startTime = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
    const plan = await call<CalendarPlan>("POST", "/plans", { title: "Garage session", kind: "workout", startDay: today, repeat: "none", startTime, items: [{ exerciseId: "pullup", sets: 3, reps: 8 }] });
    expect(plan.items).toHaveLength(1);
    const notes = async () => (await call<{ items: { text: string }[] }>("GET", "/notifications")).items.filter((n) => n.text.includes("Garage session"));
    expect(await notes()).toHaveLength(1);
    expect(await notes()).toHaveLength(1);
    await call("POST", "/posts", { title: "Garage session", planId: Number(plan.id), data: { type: "workout", name: "Garage session", durationMin: 20, exercises: [{ id: "", exerciseId: "pullup", note: "", sets: [{ id: "", kind: "normal", weight: null, reps: 8, done: true }] }] } });
    const later = boot(store);
    expect((await later.call<CalendarPlan>("GET", `/plans/${plan.id}`)).doneDays).toEqual([today]);
    expect((await later.call<{ items: UpcomingPlan[] }>("GET", "/plans/upcoming")).items.map((p) => p.planId)).not.toContain(plan.id);
  });

  it("changes one day of a weekly plan, or every one from there", async () => {
    const { call } = boot();
    const today = dayOf(expected.now);
    const at = (n: number) => addDays(today, n);
    const fields = { title: "Swim", kind: "cardio", startDay: today, repeat: "weekly", weekdays: [weekdayOf(today)] };
    const plan = await call<CalendarPlan>("POST", "/plans", fields);
    const on = async () => {
      const { days } = await call<CalendarWindow>("GET", `/users/sam/calendar?from=${today}&to=${at(28)}`);
      return Object.fromEntries(Object.entries(days).flatMap(([d, c]) => c.plans.filter((p) => /Swim|Laps|Dive/.test(p.title)).map((p) => [d, p.title])));
    };
    await call("POST", `/plans/${plan.id}/done`, { day: today });
    await call("POST", `/plans/${plan.id}/move`, { day: at(7), to: at(8) });
    await call("PUT", `/plans/${plan.id}?scope=day&day=${at(14)}`, { ...fields, title: "Dive", startDay: at(14) });
    await call("PUT", `/plans/${plan.id}?scope=later&day=${at(21)}`, { ...fields, title: "Laps" });
    expect(await on()).toEqual({ [today]: "Swim", [at(8)]: "Swim", [at(14)]: "Dive", [at(21)]: "Laps", [at(28)]: "Laps" });
    await call("DELETE", `/plans/${plan.id}?scope=day&day=${today}`);
    expect(await on()).not.toHaveProperty(today);
    await call("POST", `/plans/${plan.id}/skip`, { day: today, skipped: false });
    expect((await call<CalendarPlan>("GET", `/plans/${plan.id}`)).doneDays).toEqual([today]);
  });

  it("joins a plan, and copies a week once", async () => {
    const { store, call } = boot();
    const today = dayOf(expected.now);
    const { days } = await call<CalendarWindow>("GET", `/calendar?from=${today}&to=${addDays(today, 30)}`);
    const [day, plan] = Object.entries(days).flatMap(([d, c]) => c.plans.map((p) => [d, p] as const)).find(([, p]) => p.title === "Track intervals")!;
    const mine = await call<CalendarPlan>("POST", `/plans/${plan.id}/join`, { day });
    expect(mine).toMatchObject({ joined: true, userId: "1", startDay: day });
    const later = boot(store);
    const seen = (await later.call<CalendarWindow>("GET", `/calendar?from=${day}&to=${day}`)).days[day].plans.filter((p) => p.title === "Track intervals");
    expect(seen).toHaveLength(1);
    expect(seen[0].going).toContain("1");
    const monday = addDays(day, -weekdayOf(day));
    const copied = await later.call<{ items: CalendarPlan[] }>("POST", "/plans/copy-week", { week: monday, to: addDays(monday, 7) });
    expect(copied.items.map((p) => p.title)).toContain("Track intervals");
    expect((await later.call<{ items: CalendarPlan[] }>("POST", "/plans/copy-week", { week: monday, to: addDays(monday, 7) })).items).toEqual([]);
  });

  it("the calorie target follows the plan, and saved meals keep their macros", async () => {
    const { call } = boot();
    const before = await call<Me>("GET", "/me");
    const after = await call<Me>("PATCH", "/me", { nutrition: { adjust: 200 } });
    expect(after.calorieTarget).toBe(before.fuel.maintenance! + 200);
    expect(after.nutrition.activity).toBe(before.nutrition.activity);
    const meal = await call<SavedMeal>("POST", "/meals", { name: "Eggs", items: [{ name: "Eggs", calories: 140, protein: 12 }], shared: false });
    expect(meal.items[0]).toMatchObject({ protein: 12, carbs: null });
  });

  it("refuses anything it doesn't know instead of asking the server", async () => {
    await expect(boot().call("GET", "/nope")).rejects.toMatchObject({ status: 404 });
  });
});
