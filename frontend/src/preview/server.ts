/**
 * Answers the app's API calls in preview, from the in-browser tables. Same paths, same
 * shapes and the same privacy rules as backend/cavvie/api, seen by one viewer: Sam.
 * Nothing here can reach the network.
 */
import { PHONE_ERROR, cleanPhone } from "../lib/phone";
import type { CalendarWindow, ChatMessage, Exercise, FoodItem, Goal, Muscle, Post, PostData, Reaction, RoutineItem, Stretch } from "../data/types";
import type { LibraryPayload } from "../data/library";
import { ApiError } from "../lib/api";
import { DEFAULT_NUTRITION, DEFAULT_TRAINING } from "../lib/nutrition";
import { timeOfDay } from "../lib/util";
import { addDays, dayOf, PreviewDb, type GoalRow, type MessageRow, type NoteRow, type PlanRow, type PostRow, type PrivacyKey, type RoutineRow, type Seed, type UserRow } from "./db";
import { addPhotoUrl, photoUrl, previewEvents, previewSetupDue, setPreviewSetupDue } from "./mode";
import { bringGuests, calendarDays, copyOf, copyWeek, releaseGuests, skip, splitFrom, splitOff } from "./planning";
import { dashboard, evaluate, foodDays, fuel, goalKey, goalProgress, GOAL_PRIVACY, groupProgress, memberSummary, metBadges, planOccurs, restDays, upcoming, userPosts } from "./rules";
import type { SavedStore } from "./storage";

type Body = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Call {
  /** Path parameters, in order. */
  p: string[];
  q: URLSearchParams;
  body: Body;
}
type Handler = (call: Call) => unknown;

const ME = "1";
const MAX_BACKDATE_DAYS = 366;

const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const send = (event: string, detail: unknown) => previewEvents.dispatchEvent(new CustomEvent(event, { detail }));
const today = () => dayOf(Date.now());
const macrosOf = (i: { protein?: number | null; carbs?: number | null; fat?: number | null }) => ({ protein: i.protein ?? null, carbs: i.carbs ?? null, fat: i.fat ?? null });

const planJson = ({ hostPlanId, hostDay: _day, ...plan }: PlanRow) => {
  const { items, ...open } = plan;
  return { ...open, joined: hostPlanId !== null, ...(plan.userId === ME ? { items } : {}) };
};

/** A joined plan put on another day or time is no longer the one that was shared. */
const leaveHost = (next: PlanRow, was: PlanRow): PlanRow =>
  next.repeat === "weekly" || next.startDay !== was.startDay || next.startTime !== was.startTime ? { ...next, hostPlanId: null, hostDay: null } : next;

export class PreviewServer {
  private db: PreviewDb;
  private store: SavedStore;
  readonly howto: () => Promise<{ exercises: Record<string, string[]>; stretches: Record<string, string[]> }>;
  private routes: [string, RegExp, Handler][] = [];

  constructor(data: { seed: Seed; library: LibraryPayload; saved: Map<string, unknown>; store: SavedStore; howto: PreviewServer["howto"] }) {
    this.store = data.store;
    this.howto = data.howto;
    this.db = new PreviewDb(data.seed, data.library, data.store);
    // What Sam already earned before the visit isn't news.
    for (const key of metBadges(this.db, ME)) if (!this.db.get("earned", `${ME}:${key}`)) this.db.settle("earned", { id: `${ME}:${key}`, userId: ME, key, day: addDays(today(), -4) });
    for (const goal of this.db.all("goals")) {
      const progress = goalProgress(this.db, goal);
      if (goal.userId !== ME || !progress.done) continue;
      if (goal.kind === "target") this.db.settle("goals", { ...goal, completedAt: goal.completedAt ?? Date.now() });
      else this.celebrated.add(goalKey(goal, progress));
    }
    for (const [key, blob] of data.saved) if (key.startsWith("photo/")) addPhotoUrl(key.slice(6), new Blob([blob as ArrayBuffer], { type: "image/jpeg" }));
    this.db.restore(data.saved);
    this.addRoutes();
  }

  private celebrated = new Set<string>();

  async handle(method: string, url: string, body: unknown, form?: FormData): Promise<unknown> {
    const { pathname, searchParams } = new URL(url, "http://preview");
    for (const [m, pattern, handler] of this.routes) {
      const match = m === method ? pathname.match(pattern) : null;
      if (!match) continue;
      const result = await handler({ p: match.slice(1).map(decodeURIComponent), q: searchParams, body: form ? { file: form.get("file") } : ((body ?? {}) as Body) });
      // A copy, as if it had crossed the network: the app can't change the tables by accident.
      return result === undefined ? undefined : JSON.parse(JSON.stringify(result));
    }
    return fail(404, "That isn’t part of the preview.");
  }

  /* ---------- Reading ---------- */

  private get me(): UserRow {
    return this.db.get("users", ME)!;
  }

  private media(key: string | null) {
    return !key ? null : key.startsWith("art:") ? key : photoUrl(key);
  }

  private userJson(u: UserRow) {
    return {
      id: u.id, handle: u.handle, name: u.name, relation: u.relation, bio: u.bio, focus: u.focus, hue: u.hue, avatar: this.media(u.avatarKey), joined: u.joined,
      privacy: { calories: u.privacy.calories, height: u.privacy.height },
      isAdmin: u.isAdmin,
      active: u.active,
      ...(u.id === ME || u.privacy.height ? { heightIn: u.heightIn } : {}),
      ...(u.id === ME || u.active ? { phone: u.phone ?? null } : {}),
    };
  }

  private meJson() {
    const u = this.me;
    const { rest_days: restDaysShared, ...privacy } = u.privacy;
    const calories = fuel(this.db, u);
    return {
      ...this.userJson(u), privacy: { ...privacy, restDays: restDaysShared }, notify: u.notify, calorieTarget: calories.target, fuel: calories,
      nutrition: { ...DEFAULT_NUTRITION, ...u.nutrition }, training: { ...DEFAULT_TRAINING, ...u.training }, timezone: u.timezone, appearance: u.appearance, mustChangePassword: false, setupDone: !previewSetupDue(),
    };
  }

  /** Hidden numbers stay hidden here too: the preview shows what a member would really see. */
  private postData(post: PostRow): PostData {
    const author = this.db.get("users", post.userId)!;
    const d = post.data;
    if (author.id === ME) return d;
    if (d.type === "weight" && !d.shareNumber) return { ...d, value: null, change: null, shareNumber: false };
    if (d.type === "calories" && !(d.shareNumber && author.privacy.calories)) return { ...d, consumed: null, target: null, burned: null, shareNumber: false };
    if (d.type === "meal" && !author.privacy.calories) return { ...d, items: d.items.map((i) => ({ ...i, calories: null as unknown as number, protein: null, carbs: null, fat: null })), caloriesHidden: true };
    if (d.type === "milestone") {
      const key = GOAL_PRIVACY[d.metric ?? ""];
      if (key && !author.privacy[key]) return { ...d, detail: "Target reached" };
    }
    return d;
  }

  private postsJson(posts: PostRow[]): Post[] {
    const byPost = new Map(posts.map((p) => [p.id, { reactions: {} as Partial<Record<Reaction, string[]>>, comments: [] as Post["comments"] }]));
    for (const r of this.db.all("reactions")) {
      const reactions = byPost.get(r.postId)?.reactions;
      if (reactions) (reactions[r.emoji as Reaction] ??= []).push(r.userId);
    }
    for (const c of this.db.all("comments").sort((a, b) => Number(a.id) - Number(b.id))) byPost.get(c.postId)?.comments.push({ id: c.id, userId: c.userId, text: c.text, createdAt: c.at });
    return posts.map((p) => ({
      id: p.id, userId: p.userId, kind: p.kind, createdAt: p.at, postedAt: p.postedAt, editedAt: p.editedAt, title: p.title, caption: p.caption || null,
      photo: this.media(p.photoKey), photoKey: p.userId === ME ? p.photoKey : null, routineId: p.routineId, data: this.postData(p), ...byPost.get(p.id)!,
    }));
  }

  private postJson = (post: PostRow) => this.postsJson([post])[0];

  private goalJson(g: GoalRow, posts?: PostRow[]): Goal {
    const { unseen, ...progress } = goalProgress(this.db, g, posts);
    const owner = this.db.get("users", g.userId)!;
    const key = GOAL_PRIVACY[g.metric];
    return {
      id: g.id, userId: g.userId, title: g.title, kind: g.kind, metric: g.metric, exerciseId: g.exerciseId, unit: g.unit, startValue: g.startValue, target: g.target, threshold: g.threshold,
      period: g.period, due: g.due, isPublic: g.isPublic, completedAt: g.completedAt, archived: g.archived, ...progress,
      ...(owner.id !== ME && (unseen || (key && !owner.privacy[key])) ? { startValue: null, target: null, current: null, hidden: true } : {}),
    };
  }

  private goalsOf(userId: string) {
    const posts = userPosts(this.db, userId);
    return this.db.all("goals").filter((g) => g.userId === userId && !g.archived && (userId === ME || g.isPublic)).map((g) => this.goalJson(g, posts));
  }

  private earnedOf(userId: string) {
    return this.db.all("earned").filter((e) => e.userId === userId).sort((a, b) => a.day.localeCompare(b.day)).map((e) => ({ achievementId: e.key, userId, earnedAt: e.day }));
  }

  private routineJson = (r: RoutineRow) => ({ id: r.id, ownerId: r.userId, name: r.name, notes: r.notes, items: r.items, exerciseIds: r.items.map((i) => i.exerciseId), shared: r.shared, updatedAt: r.updatedAt });
  private messageJson = (m: MessageRow): ChatMessage => {
    const original = m.replyTo ? this.db.get("messages", m.replyTo) : undefined;
    const reactions: ChatMessage["reactions"] = {};
    for (const r of this.db.all("messageReactions")) if (r.messageId === m.id) (reactions[r.emoji as Reaction] ??= []).push(r.userId);
    return {
      id: m.id, userId: m.userId, text: m.text, createdAt: m.at, postRef: m.postId && this.db.get("posts", m.postId) ? m.postId : null, routineRef: m.routineId,
      replyTo: m.replyTo ? { id: m.replyTo, userId: original?.userId ?? null, text: original?.text.slice(0, 160) ?? "" } : null, reactions,
    };
  };
  private noteJson = (n: NoteRow) => ({ id: n.id, kind: n.kind, actorId: n.actorId, postId: n.postId, messageId: n.messageId, text: n.text, createdAt: n.at, read: n.read });

  private libraryJson(): LibraryPayload {
    const byName = (a: { name: string }, b: { name: string }) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    return {
      exercises: this.db.all("exercises").sort((a, b) => Number(b.common) - Number(a.common) || Number(a.custom) - Number(b.custom) || byName(a, b)),
      stretches: this.db.all("stretches").sort((a, b) => Number(b.common) - Number(a.common) || byName(a, b)),
      foods: this.db.all("foods").filter((f) => !f.archived).sort(byName),
      ...this.db.library,
    };
  }

  private person(handle: string): UserRow {
    return this.db.all("users").find((u) => u.handle === handle.toLowerCase()) ?? fail(404, "No one here goes by that name.");
  }

  /* ---------- Writing ---------- */

  /** A notification for Sam. False when there was already one for the same thing. */
  private tell = (n: { kind: string; text: string; postId?: string; dedupe?: string }): boolean => {
    if (n.dedupe && (this.celebrated.has(n.dedupe) || this.db.all("notes").some((x) => x.dedupe === n.dedupe))) return false;
    const row: NoteRow = { id: this.db.newId(), kind: n.kind, actorId: null, postId: n.postId ?? null, messageId: null, text: n.text.slice(0, 200), at: Date.now(), read: false, dedupe: n.dedupe ?? null };
    this.db.put("notes", row);
    send("notification", this.noteJson(row));
    return true;
  };

  private evaluate = (post?: PostRow) => this.postsJson(evaluate(this.db, this.me, this.tell, post));

  private reminders() {
    const { reminders, reminderHour } = this.me.notify;
    if (!reminders) return;
    const day = today();
    const now = new Date();
    for (const plan of this.db.all("plans")) {
      if (plan.userId !== ME || plan.kind === "rest" || !planOccurs(plan, day) || plan.doneDays.includes(day)) continue;
      if (!plan.startTime) this.tell({ kind: "plan", text: `Planned today: ${plan.title}`, dedupe: `plan:${plan.id}:${day}` });
      else {
        const [h, m] = plan.startTime.split(":").map(Number);
        const late = now.getHours() * 60 + now.getMinutes() - (h * 60 + m);
        // Announced when it starts; three hours later it's too late to be useful.
        if (late >= 0 && late < 180) this.tell({ kind: "plan", text: `Time for ${plan.title} (${timeOfDay(plan.startTime)})`, dedupe: `plan:${plan.id}:${day}:${plan.startTime}` });
      }
    }
    if (new Date().getHours() < reminderHour || restDays(this.db, ME).has(day) || userPosts(this.db, ME).some((p) => dayOf(p.at) === day)) return;
    this.tell({ kind: "reminder", text: "You haven't logged anything today. A short walk or stretch counts.", dedupe: `reminder:${day}` });
  }

  private when(value: unknown): number {
    if (!value) return Date.now();
    const at = new Date(String(value)).getTime();
    if (!Number.isFinite(at)) fail(422, "That date doesn’t look right.");
    if (at > Date.now() + 5 * 60_000) fail(422, "That time is in the future.");
    if (dayOf(at) < addDays(today(), -MAX_BACKDATE_DAYS)) fail(422, "Posts can be backdated up to a year.");
    return at;
  }

  private cleanData(data: PostData, at: number, exceptId?: string): PostData {
    if (data.type === "weight") {
      if (!(data.value! >= 50 && data.value! <= 1000)) fail(422, "Enter a weight between 50 and 1,000 lb.");
      const before = userPosts(this.db, ME).filter((p) => p.data.type === "weight" && p.at < at && p.id !== exceptId).pop()?.data;
      const last = before?.type === "weight" && before.shareNumber ? before.value : null;
      return { ...data, shareNumber: true, change: last ? Math.round((data.value! - last) * 10) / 10 : null };
    }
    if (data.type === "workout") return { ...data, exercises: data.exercises.map((e, i) => ({ ...e, id: e.id || `e${i}`, sets: e.sets.map((st, j) => ({ ...st, id: st.id || `s${i}-${j}` })) })) };
    if (data.type === "meal") return { ...data, items: data.items.map((item, i) => ({ ...item, id: item.id || `i${i}` })) };
    return data;
  }

  private dropPhoto(key: string | null) {
    if (!key?.startsWith("pv-") || this.me.avatarKey === key || this.db.all("posts").some((p) => p.photoKey === key)) return;
    this.store.save(`photo/${key}`, undefined);
  }

  private mine<K extends "posts" | "goals" | "routines" | "meals" | "plans">(table: K, id: string, gone: string) {
    const row = this.db.get(table, id);
    return row && row.userId === ME ? row : fail(404, gone);
  }

  private removePost(id: string) {
    const post = this.db.get("posts", id) ?? fail(404, "That post doesn't exist anymore.");
    this.db.remove("posts", id);
    for (const table of ["reactions", "comments", "notes"] as const) for (const row of this.db.all(table)) if (row.postId === id) this.db.remove(table, row.id);
    this.dropPhoto(post.photoKey);
  }

  private slug(name: string, table: "exercises" | "stretches") {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "item";
    return this.db.get(table, base) ? `${base}-${this.db.newId().slice(-4)}` : base;
  }

  private addExercise(b: Body, asDefault: boolean) {
    const name = text(b.name, 80);
    const clash = asDefault ? undefined : this.db.all("exercises").find((e) => !e.archived && e.name.toLowerCase() === name.toLowerCase());
    if (clash) return { exercise: clash, existing: true };
    if (name.length < 2) fail(422, "Give it a name of at least 2 characters.");
    const primary = b.primary as Muscle[];
    const exercise: Exercise = {
      id: this.slug(name, "exercises"), name, aliases: b.aliases ?? [], primary, secondary: ((b.secondary ?? []) as Muscle[]).filter((x) => !primary.includes(x)), equipment: b.equipment, category: b.category ?? "strength",
      metric: b.metric ?? "weight-reps", level: null, mechanic: null, common: asDefault, custom: !asDefault, createdBy: ME, archived: false,
    };
    this.db.put("exercises", exercise);
    send("library:update", {});
    return { exercise, existing: false };
  }

  private addStretch(b: Body, asDefault: boolean) {
    const name = text(b.name, 80);
    const clash = asDefault ? undefined : this.db.all("stretches").find((x) => !x.archived && x.name.toLowerCase() === name.toLowerCase());
    if (clash) return { stretch: clash, existing: true };
    if (name.length < 2) fail(422, "Give it a name of at least 2 characters.");
    const stretch: Stretch = { id: this.slug(name, "stretches"), name, aliases: b.aliases ?? [], areas: b.areas, holdSec: b.holdSec ?? 30, perSide: Boolean(b.perSide), common: asDefault, custom: !asDefault, createdBy: ME, archived: false };
    this.db.put("stretches", stretch);
    send("library:update", {});
    return { stretch, existing: false };
  }

  private patchLibrary(table: "exercises" | "stretches", id: string, patch: Body) {
    const row = this.db.get(table, id) ?? fail(404, "That isn't in the library.");
    const changed = Object.fromEntries(Object.entries(patch).filter(([, v]) => v != null));
    const next = { ...row, ...changed, id: row.id };
    if (table === "exercises") this.db.put("exercises", next as Exercise);
    else this.db.put("stretches", next as Stretch);
    send("library:update", {});
    return next;
  }

  private planFields(b: Body): Pick<PlanRow, "title" | "kind" | "startDay" | "repeat" | "weekdays" | "untilDay" | "routineId" | "startTime" | "items" | "notes"> {
    if (b.untilDay && b.untilDay < b.startDay) fail(422, "The end date is before the start date.");
    const weekly = b.repeat === "weekly";
    const weekdays = [...new Set<number>(b.weekdays ?? [])].sort((x, y) => x - y);
    return {
      title: text(b.title, 80) || fail(422, "Give the plan a name."), kind: b.kind, startDay: b.startDay, repeat: weekly ? "weekly" : "none",
      weekdays: weekly ? weekdays : [], untilDay: weekly ? (b.untilDay ?? null) : null, routineId: b.routineId != null ? String(b.routineId) : null,
      startTime: b.startTime ?? null, items: b.kind === "workout" && b.items?.length ? this.planItems(b) : null, notes: text(b.notes, 300),
    };
  }

  private planItems = (b: Body) => (b.items as RoutineItem[]).map((i) => ({ exerciseId: i.exerciseId, sets: i.sets ?? 3, reps: i.reps ?? null, weight: i.weight ?? null }));

  /** What this plan was for was logged on `day`. */
  private markDone(plan: PlanRow, day: string) {
    if (!planOccurs(plan, day)) {
      if (plan.repeat === "weekly") return;
      day = plan.startDay;
    }
    this.db.put("plans", { ...plan, doneDays: [...new Set([...plan.doneDays, day])].sort() });
  }

  private accountJson = (u: UserRow) => ({
    id: u.id, handle: u.handle, name: u.name, isAdmin: u.isAdmin, active: u.active, mustChangePassword: u.mustChangePassword, joined: `${u.joined}T12:00:00Z`,
    lastLogin: u.id === ME ? new Date().toISOString() : null, posts: this.db.all("posts").filter((p) => p.userId === u.id).length,
  });

  /* ---------- Routes ---------- */

  private addRoutes() {
    const { db } = this;
    const on = (method: string, path: string, handler: Handler) => this.routes.push([method, new RegExp(`^${path.replace(/:\w+/g, "([^/]+)")}$`), handler]);
    const nothing = () => undefined;

    // Session
    on("GET", "/auth/session", () => ({ user: this.meJson(), csrfToken: "" }));
    on("POST", "/auth/password", () => fail(409, "The preview has no password to change."));

    // Members
    on("GET", "/bootstrap", () => {
      this.reminders();
      return {
        me: this.meJson(),
        users: db.all("users").map((u) => this.userJson(u)),
        goals: db.all("users").flatMap((u) => this.goalsOf(u.id)),
        earned: db.all("users").flatMap((u) => this.earnedOf(u.id)),
        achievements: db.achievements,
        routines: this.visible("routines").sort((a, b) => b.updatedAt - a.updatedAt).map(this.routineJson),
        savedMeals: this.visible("meals").sort((a, b) => b.uses - a.uses || Number(b.id) - Number(a.id)),
        library: this.libraryJson(),
        unreadNotifications: db.all("notes").filter((n) => !n.read).length,
        group: groupProgress(db),
        members: Object.fromEntries(db.all("users").map((u) => [u.id, memberSummary(db, u.id)])),
        today: today(),
      };
    });
    on("GET", "/me", () => this.meJson());
    on("PATCH", "/me", ({ body: b }) => {
      const u = { ...this.me };
      if (b.displayName != null) u.name = text(b.displayName, 60) || u.name;
      if (b.bio != null) u.bio = text(b.bio, 500);
      if (b.relation != null) u.relation = text(b.relation, 40);
      if (b.focus != null) u.focus = text(b.focus, 60);
      if (b.hue != null) u.hue = b.hue;
      if (b.phone != null) u.phone = cleanPhone(b.phone) ?? fail(422, PHONE_ERROR);
      if (b.calorieTarget != null) u.calorieTarget = b.calorieTarget;
      if (b.timezone != null) u.timezone = b.timezone;
      if (b.clearHeight) u.heightIn = null;
      else if (b.heightIn != null) u.heightIn = b.heightIn;
      const oldAvatar = u.avatarKey;
      if (b.clearAvatar) u.avatarKey = null;
      else if (b.avatarKey != null) u.avatarKey = b.avatarKey;
      if (b.privacy) {
        const { restDays: shareRest, ...rest } = b.privacy as Record<string, boolean>;
        u.privacy = { ...u.privacy, ...(rest as Record<PrivacyKey, boolean>), ...(shareRest != null ? { rest_days: shareRest } : {}) };
      }
      if (b.nutrition) u.nutrition = { ...u.nutrition, ...b.nutrition };
      if (b.training) u.training = { ...u.training, ...b.training };
      if (b.notify) u.notify = { ...u.notify, ...b.notify };
      if (b.appearance) u.appearance = b.appearance;
      if (b.setupDone != null) setPreviewSetupDue(!b.setupDone);
      db.put("users", u);
      if (oldAvatar !== u.avatarKey) this.dropPhoto(oldAvatar);
      return this.meJson();
    });
    on("GET", "/me/food", () => ({ days: foodDays(db, ME) }));
    on("GET", "/users/:handle", ({ p }) => {
      const u = this.person(p[0]);
      const self = u.id === ME;
      const recent = db.all("metrics").filter((m) => m.userId === u.id && m.day >= addDays(today(), -29));
      const avg = (values: (number | null)[]) => {
        const list = values.filter((v): v is number => v != null);
        return list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null;
      };
      return {
        user: this.userJson(u),
        goals: this.goalsOf(u.id),
        earned: this.earnedOf(u.id),
        routines: this.visible("routines").filter((r) => r.userId === u.id).map(this.routineJson),
        savedMeals: this.visible("meals").filter((m) => m.userId === u.id),
        metrics: {
          stepsAvg: self || u.privacy.steps ? avg(recent.map((m) => m.steps)) : null,
          sleepAvgHr: self || u.privacy.sleep ? avg(recent.map((m) => m.sleepHours)) : null,
          restDaysWk: (self || u.privacy.rest_days) && recent.length ? Math.round((recent.filter((m) => m.restDay).length / 30) * 70) / 10 : null,
        },
      };
    });
    on("GET", "/group", () => groupProgress(db));
    on("POST", "/users/:handle/wave", ({ p }) => {
      const user = this.person(p[0]);
      if (user.id === ME) fail(422, "You can wave at anyone else in the group.");
      const now = memberSummary(db, user.id);
      if (!now.away) fail(409, `${user.name.split(" ")[0]} is back already.`);
      if (!now.waves.includes(ME)) db.put("waves", { id: db.newId(), receiverId: user.id, senderId: ME, at: Date.now() });
      return memberSummary(db, user.id);
    });
    on("GET", "/users/:handle/dashboard", ({ p }) => dashboard(db, this.person(p[0]), this.me));
    on("GET", "/users/:handle/metrics", ({ p, q }) => {
      const u = this.person(p[0]);
      const from = q.get("from") || addDays(today(), -29);
      const to = q.get("to") || today();
      const items = db.all("metrics").filter((m) => m.userId === u.id && m.day >= from && m.day <= to).sort((a, b) => a.day.localeCompare(b.day));
      return { items: items.map((m) => this.metricJson(m, u)) };
    });
    on("PUT", "/metrics", ({ body: b }) => {
      if (b.day > addDays(today(), 1)) fail(422, "That day hasn't happened yet.");
      const id = `${ME}:${b.day}`;
      const row = { ...(db.get("metrics", id) ?? { id, userId: ME, day: b.day as string, steps: null, sleepHours: null, waterGlasses: null, restDay: false }) };
      for (const key of ["steps", "sleepHours", "waterGlasses"] as const) if (key in b) row[key] = b[key];
      if (b.restDay != null) row.restDay = b.restDay;
      db.put("metrics", row);
      for (const post of this.evaluate()) send("post:new", post);
      return this.metricJson(row, this.me);
    });

    // Notifications
    on("GET", "/notifications", () => {
      this.reminders();
      const items = db.all("notes").sort((a, b) => b.at - a.at || Number(b.id) - Number(a.id)).slice(0, 80);
      return { items: items.map(this.noteJson), unread: items.filter((n) => !n.read).length };
    });
    on("POST", "/notifications/read", ({ body: b }) => {
      const ids = b.ids ? new Set((b.ids as unknown[]).map(String)) : null;
      for (const n of db.all("notes")) if (!n.read && (!ids || ids.has(n.id))) db.put("notes", { ...n, read: true });
    });
    on("GET", "/push", () => ({ enabled: false, publicKey: null, devices: 0 }));
    on("DELETE", "/push/subscriptions", nothing);

    // Posts
    on("GET", "/posts", ({ q }) => {
      const type = q.get("type") ?? "all";
      const who = q.get("who");
      const limit = Number(q.get("limit")) || 20;
      const [at, id] = (q.get("before") ?? "").split("|").map(Number);
      const author = who && who !== "me" ? db.all("users").find((u) => u.handle === who.toLowerCase())?.id : ME;
      const list = db
        .all("posts")
        .filter((p) => (type === "all" || p.kind === type) && (!who || p.userId === author) && (!at || p.at < at || (p.at === at && Number(p.id) < id)))
        .sort((a, b) => b.at - a.at || Number(b.id) - Number(a.id));
      const page = list.slice(0, limit);
      const last = page[page.length - 1];
      return { items: this.postsJson(page), nextCursor: list.length > limit ? `${last.at}|${last.id}` : null };
    });
    on("GET", "/posts/:id", ({ p }) => this.postJson(db.get("posts", p[0]) ?? fail(404, "That post doesn't exist anymore.")));
    on("POST", "/posts", ({ body: b }) => {
      const at = this.when(b.occurredAt);
      const data = this.cleanData(b.data as PostData, at);
      const routine = db.get("routines", b.routineId);
      if (routine && data.type === "workout") data.routineName = routine.name;
      const post: PostRow = {
        id: db.newId(), userId: ME, kind: data.type, title: text(b.title, 120) || fail(422, "Give the post a title."), caption: text(b.caption, 2000), data,
        photoKey: b.photoKey ?? null, routineId: routine?.id ?? null, at, postedAt: Date.now(), editedAt: null,
      };
      db.put("posts", post);
      const plan = db.get("plans", b.planId);
      if (plan?.userId === ME) this.markDone(plan, dayOf(at));
      const celebrations = this.evaluate(post);
      return { post: this.postJson(post), celebrations };
    });
    on("PATCH", "/posts/:id", ({ p, body: b }) => {
      const post = this.mine("posts", p[0], "That post doesn't exist anymore.");
      if (post.kind === "milestone") fail(422, "Celebration posts can't be edited.");
      const at = b.occurredAt ? this.when(b.occurredAt) : post.at;
      const data = this.cleanData((b.data as PostData) ?? post.data, at, post.id);
      if (data.type === "workout" && post.data.type === "workout" && post.data.routineName) data.routineName = post.data.routineName;
      const next: PostRow = {
        ...post, at, data, title: b.title != null ? text(b.title, 120) || post.title : post.title, caption: b.caption != null ? text(b.caption, 2000) : post.caption,
        photoKey: b.clearPhoto ? null : (b.photoKey ?? post.photoKey), editedAt: Date.now(),
      };
      db.put("posts", next);
      if (post.photoKey !== next.photoKey) this.dropPhoto(post.photoKey);
      for (const made of this.evaluate()) send("post:new", made);
      return { post: this.postJson(next) };
    });
    on("DELETE", "/posts/:id", ({ p }) => this.removePost(p[0]));
    on("PUT", "/posts/:id/reaction", ({ p, body: b }) => {
      const post = db.get("posts", p[0]) ?? fail(404, "That post doesn't exist anymore.");
      const before = db.all("reactions").find((r) => r.postId === post.id && r.userId === ME && r.emoji === b.emoji);
      if (before) db.remove("reactions", before.id);
      else db.put("reactions", { id: `${post.id}:${ME}:${b.emoji}`, postId: post.id, userId: ME, emoji: b.emoji });
      if (!before) for (const made of this.evaluate()) send("post:new", made);
      return this.postJson(post);
    });
    on("POST", "/posts/:id/comments", ({ p, body: b }) => {
      const post = db.get("posts", p[0]) ?? fail(404, "That post doesn't exist anymore.");
      const comment = db.put("comments", { id: db.newId(), postId: post.id, userId: ME, text: text(b.text, 1000) || fail(422, "Write something first."), at: Date.now() });
      return { comment: { id: comment.id, userId: ME, text: comment.text, createdAt: comment.at }, post: this.postJson(post) };
    });
    on("DELETE", "/comments/:id", ({ p }) => db.remove("comments", p[0]));
    on("POST", "/uploads", async ({ body: b }) => {
      if (!(b.file instanceof Blob)) fail(400, "Choose a photo to upload.");
      const key = `pv-${crypto.randomUUID()}`;
      this.store.save(`photo/${key}`, await b.file.arrayBuffer()); // bytes: Safari can lose stored blobs
      return { key, url: addPhotoUrl(key, b.file) };
    });

    // Goals
    const goalAnswer = (id: string) => {
      const celebrations = this.evaluate();
      return { goal: this.goalJson(db.get("goals", id)!), celebrations };
    };
    on("GET", "/goals", () => ({ items: db.all("goals").filter((g) => g.userId === ME).map((g) => this.goalJson(g)) }));
    on("POST", "/goals", ({ body: b }) => {
      if (b.dueDate && b.dueDate < today()) fail(422, "Pick a due date in the future.");
      if (!(b.targetValue > 0)) fail(422, "Set a target above zero.");
      const metric = b.kind === "habit" ? "checkin" : b.metric;
      const units: Record<string, string> = { weight: "lb", lift: "lb", steps: "steps", sleep: "hours", workouts: "workouts", stretches: "sessions", meals: "meals", active_days: "days", distance: "miles", checkin: "days" };
      const goal = db.put("goals", {
        id: db.newId(), userId: ME, title: text(b.title, 100) || fail(422, "Name the goal."), kind: b.kind, metric, exerciseId: metric === "lift" ? b.exerciseId : null, unit: b.unit || units[metric] || "",
        startValue: b.startValue ?? null, target: b.targetValue, threshold: b.threshold ?? null, manual: null, period: b.kind === "target" ? null : (b.period ?? "week"), due: b.dueDate ?? null,
        isPublic: b.isPublic ?? true, completedAt: null, archived: false, createdAt: Date.now(),
      });
      return goalAnswer(goal.id);
    });
    on("PATCH", "/goals/:id", ({ p, body: b }) => {
      const goal = { ...this.mine("goals", p[0], "That goal doesn't exist anymore.") };
      if (b.title != null) goal.title = text(b.title, 100) || goal.title;
      if (b.targetValue != null && b.targetValue !== goal.target) Object.assign(goal, { target: b.targetValue, completedAt: null });
      if ("dueDate" in b) goal.due = b.dueDate;
      if (b.isPublic != null) goal.isPublic = b.isPublic;
      if (b.manualValue != null) goal.manual = b.manualValue;
      if (b.archived != null) goal.archived = b.archived;
      db.put("goals", goal);
      return goalAnswer(goal.id);
    });
    on("DELETE", "/goals/:id", ({ p }) => {
      this.mine("goals", p[0], "That goal doesn't exist anymore.");
      for (const c of db.all("checkins")) if (c.goalId === p[0]) db.remove("checkins", c.id);
      db.remove("goals", p[0]);
    });
    on("POST", "/goals/:id/checkin", ({ p, body: b }) => {
      const goal = this.mine("goals", p[0], "That goal doesn't exist anymore.");
      const day = b.day ?? today();
      if (day > today()) fail(422, "You can't check in for a day that hasn't happened yet.");
      const id = `${goal.id}:${day}`;
      if (b.done ?? true) db.put("checkins", { id, goalId: goal.id, day });
      else if (db.get("checkins", id)) db.remove("checkins", id);
      return goalAnswer(goal.id);
    });

    // Calendar
    const own = (id: string) => this.mine("plans", id, "That plan doesn't exist anymore.");
    const on_ = (plan: PlanRow, day: string) => (planOccurs(plan, day) ? day : fail(422, "That plan isn’t on this day anymore."));
    /** ?scope=day|later&day=: how much of a weekly plan a change is about. Without it, all of it. */
    const scoped = (plan: PlanRow, q: URLSearchParams) => {
      const scope = q.get("scope") ?? "all";
      return scope === "all" || plan.repeat !== "weekly" ? { scope: "all", day: "" } : { scope, day: scope === "day" ? on_(plan, q.get("day") ?? "") : (q.get("day") ?? "") };
    };
    on("GET", "/users/:handle/calendar", ({ p, q }) => {
      const user = this.person(p[0]);
      const plans = db.all("plans").filter((x) => x.userId === user.id && (user.id === ME || x.kind !== "rest" || user.privacy.rest_days));
      return { ...this.calendar([user], q), plans: plans.map(planJson) };
    });
    on("GET", "/calendar", ({ q }) => this.calendar(db.all("users").filter((u) => u.active), q, true));
    on("GET", "/plans/upcoming", () => ({ items: upcoming(db, ME) }));
    on("POST", "/plans/copy-week", ({ body: b }) => ({ items: copyWeek(db, ME, b.week, b.to).map(planJson) }));
    on("GET", "/plans/:id", ({ p }) => planJson(own(p[0])));
    on("POST", "/plans", ({ body: b }) => planJson(db.put("plans", { id: db.newId(), userId: ME, doneDays: [], skipDays: [], hostPlanId: null, hostDay: null, ...this.planFields(b) })));
    on("PUT", "/plans/:id", ({ p, q, body: b }) => {
      let plan = own(p[0]);
      const { scope, day } = scoped(plan, q);
      let fields = this.planFields(b);
      if (scope === "day") {
        plan = splitOff(db, plan, day);
        fields = { ...fields, repeat: "none", weekdays: [], untilDay: null };
      } else if (scope === "later") {
        plan = splitFrom(db, plan, day);
        if (fields.startDay < day) fields.startDay = day;
      }
      const single = plan.repeat !== "weekly" && fields.repeat !== "weekly";
      const next = { ...plan, ...fields };
      if (single && plan.doneDays.includes(plan.startDay)) next.doneDays = [next.startDay];
      const saved = db.put("plans", leaveHost(next, plan));
      bringGuests(db, saved, single ? saved.startDay : null);
      return planJson(saved);
    });
    on("DELETE", "/plans/:id", ({ p, q }) => {
      let plan = own(p[0]);
      const { scope, day } = scoped(plan, q);
      if (scope === "day") {
        skip(db, plan, day);
        releaseGuests(db, plan.id, day);
        return;
      }
      if (scope === "later") plan = splitFrom(db, plan, day);
      releaseGuests(db, plan.id);
      db.remove("plans", plan.id);
    });
    on("POST", "/plans/:id/skip", ({ p, body: b }) => {
      const plan = own(p[0]);
      if (plan.repeat !== "weekly") fail(422, "Only a weekly plan can skip a day.");
      if (b.skipped ?? true) releaseGuests(db, plan.id, on_(plan, b.day));
      return planJson(skip(db, plan, b.day, b.skipped ?? true));
    });
    on("POST", "/plans/:id/done", ({ p, body: b }) => {
      const plan = own(p[0]);
      on_(plan, b.day);
      const done = b.done ?? true;
      if (done && b.day > today()) fail(422, "That day hasn’t happened yet.");
      const rest = plan.doneDays.filter((d) => d !== b.day);
      return planJson(db.put("plans", { ...plan, doneDays: done ? [...rest, b.day].sort() : rest }));
    });
    on("POST", "/plans/:id/move", ({ p, body: b }) => {
      let plan = own(p[0]);
      on_(plan, b.day);
      if (plan.doneDays.includes(b.day)) fail(422, "That one is done already.");
      if (b.to === b.day) return planJson(plan);
      if (plan.repeat === "weekly") plan = splitOff(db, plan, b.day);
      const moved = db.put("plans", leaveHost({ ...plan, startDay: b.to }, plan));
      bringGuests(db, moved, b.to);
      return planJson(moved);
    });
    /** The plan people join, and the day of it. Opened from someone who joined, that is the host's. */
    const hosted = (id: string, day: string): [PlanRow | undefined, string] => {
      const plan = db.get("plans", id);
      return plan?.hostPlanId ? [db.get("plans", plan.hostPlanId), plan.hostDay!] : [plan, day];
    };
    const joined = (host: string, day: string) => db.all("plans").find((x) => x.userId === ME && x.hostPlanId === host && x.hostDay === day);
    on("DELETE", "/plans/:id/join", ({ p, q }) => {
      const [plan, day] = hosted(p[0], q.get("day") ?? "");
      const mine = plan && joined(plan.id, day);
      if (!mine) return fail(404, "You haven’t joined that one.");
      db.remove("plans", mine.id);
    });
    on("POST", "/plans/:id/join", ({ p, body: b }) => {
      const [plan, day] = hosted(p[0], b.day);
      if (!plan || plan.kind === "rest") return fail(404, "That plan doesn't exist anymore.");
      if (plan.userId === ME) fail(422, "That’s your own plan.");
      on_(plan, day);
      if (day < today() || plan.doneDays.includes(day)) fail(422, "That one has already happened.");
      return planJson(
        joined(plan.id, day) ?? db.put("plans", { ...copyOf(db, plan, ME, day), hostPlanId: plan.id, hostDay: day, items: plan.items?.map((i) => ({ ...i, weight: null })) ?? null }),
      );
    });
    // Other calendars can't reach a browser, so the preview has no address to give out.
    on("GET", "/me/calendar-link", () => ({ url: null }));

    // Chat
    on("GET", "/messages", ({ q }) => {
      const [at, id] = (q.get("before") ?? "").split("|").map(Number);
      const list = db.all("messages").filter((m) => !at || m.at < at || (m.at === at && Number(m.id) < id)).sort((a, b) => a.at - b.at || Number(a.id) - Number(b.id));
      const page = list.slice(-60);
      return { items: page.map(this.messageJson), nextCursor: list.length > 60 ? `${page[0].at}|${page[0].id}` : null };
    });
    on("POST", "/messages", ({ body: b }) => {
      const body = text(b.text, 2000);
      if (!body && b.postId == null && b.routineId == null) fail(422, "Write a message or attach something.");
      if (b.replyTo != null && !db.get("messages", b.replyTo)) fail(422, "The message you're replying to was deleted.");
      return this.messageJson(db.put("messages", { id: db.newId(), userId: ME, text: body, postId: b.postId != null ? String(b.postId) : null, routineId: b.routineId != null ? String(b.routineId) : null, replyTo: b.replyTo != null ? String(b.replyTo) : null, at: Date.now() }));
    });
    on("PUT", "/messages/:id/reaction", ({ p, body: b }) => {
      const message = db.get("messages", p[0]) ?? fail(404, "That message doesn't exist anymore.");
      const id = `${message.id}:${ME}`;
      if (db.get("messageReactions", id)?.emoji === b.emoji) db.remove("messageReactions", id);
      else db.put("messageReactions", { id, messageId: message.id, userId: ME, emoji: b.emoji });
      return this.messageJson(message);
    });
    on("DELETE", "/messages/:id", ({ p }) => {
      db.remove("messages", p[0]);
      for (const r of db.all("messageReactions")) if (r.messageId === p[0]) db.remove("messageReactions", r.id);
    });

    on("POST", "/typing", nothing);

    // Library, routines, meals
    on("GET", "/library", () => this.libraryJson());
    on("GET", "/exercises/recent", () => ({ items: this.mostUsed("workout", 40, 24, (d) => (d.type === "workout" ? d.exercises.map((e) => [e.exerciseId, e.exerciseId]) : [])) }));
    on("GET", "/foods/recent", () => ({
      items: this.mostUsed("meal", 60, 20, (d) => (d.type === "meal" ? d.items.map((i) => [i.name.trim().toLowerCase(), { name: i.name, calories: i.calories, ...macrosOf(i), amount: i.amount ?? "" }]) : [])).map((f, i) => ({ id: `r-${i}`, ...f })),
    }));
    on("GET", "/exercises/:key", async ({ p }) => ({ ...(db.get("exercises", p[0]) ?? fail(404, "That exercise isn't in the library.")), instructions: (await this.howto()).exercises[p[0]] ?? [] }));
    on("GET", "/stretches/:key", async ({ p }) => ({ ...(db.get("stretches", p[0]) ?? fail(404, "That stretch isn't in the library.")), instructions: (await this.howto()).stretches[p[0]] ?? [] }));
    on("POST", "/exercises", ({ body: b }) => this.addExercise(b, false));
    on("POST", "/stretches", ({ body: b }) => this.addStretch(b, false));

    const routineFields = (b: Body) => ({ name: text(b.name, 80) || fail(422, "Name the routine."), notes: text(b.notes, 500), items: this.planItems(b), shared: b.shared ?? true, updatedAt: Date.now() });
    const shared = (id: string) => this.visible("routines").find((r) => r.id === id) ?? fail(404, "That routine doesn't exist anymore.");
    on("GET", "/routines/:id", ({ p }) => this.routineJson(shared(p[0])));
    on("POST", "/routines", ({ body: b }) => this.routineJson(db.put("routines", { id: db.newId(), userId: ME, ...routineFields(b) })));
    on("PUT", "/routines/:id", ({ p, body: b }) => this.routineJson(db.put("routines", { ...this.mine("routines", p[0], "That routine doesn't exist anymore."), ...routineFields(b) })));
    on("DELETE", "/routines/:id", ({ p }) => {
      this.mine("routines", p[0], "That routine doesn't exist anymore.");
      db.remove("routines", p[0]);
    });
    on("POST", "/routines/:id/copy", ({ p }) => this.routineJson(db.put("routines", { ...shared(p[0]), id: db.newId(), userId: ME, shared: false, updatedAt: Date.now() })));

    const mealFields = (b: Body) => ({ name: text(b.name, 80) || fail(422, "Name the meal."), items: (b.items as FoodItem[]).map((i) => ({ id: "", name: i.name, calories: i.calories, ...macrosOf(i), amount: i.amount ?? "" })), shared: b.shared ?? true });
    on("POST", "/meals", ({ body: b }) => db.put("meals", { id: db.newId(), userId: ME, uses: 0, ...mealFields(b) }));
    on("PUT", "/meals/:id", ({ p, body: b }) => db.put("meals", { ...this.mine("meals", p[0], "That meal isn't saved anymore."), ...mealFields(b) }));
    on("POST", "/meals/:id/used", ({ p }) => {
      const meal = db.get("meals", p[0]);
      if (meal) db.put("meals", { ...meal, uses: meal.uses + 1 });
    });
    on("DELETE", "/meals/:id", ({ p }) => {
      this.mine("meals", p[0], "That meal isn't saved anymore.");
      db.remove("meals", p[0]);
    });

    on("GET", "/search", ({ q }) => this.search((q.get("q") ?? "").trim().toLowerCase().slice(0, 80), q.getAll("also").slice(0, 3).map((t) => t.trim().toLowerCase()).filter((t) => t.length > 2)));
    this.addAdminRoutes(on);
  }

  private addAdminRoutes(on: (method: string, path: string, handler: Handler) => void) {
    const { db } = this;
    const inviteJson = (i: ReturnType<PreviewDb["all"]>[number] & Body) => ({
      id: i.id, hint: i.hint, label: i.label, maxUses: i.maxUses, uses: 0, expiresAt: i.expiresAt ? new Date(i.expiresAt).toISOString() : null, revoked: i.revoked,
      usable: !i.revoked && (!i.expiresAt || i.expiresAt > Date.now()), createdAt: new Date(i.at).toISOString(),
    });
    on("GET", "/admin/overview", () => ({
      accounts: db.all("users").map(this.accountJson),
      invites: db.all("invites").sort((a, b) => b.at - a.at).map(inviteJson),
      totals: { posts: db.all("posts").length, messages: db.all("messages").length },
      backups: [],
    }));
    on("POST", "/admin/invites", ({ body: b }) => {
      const invite = db.put("invites", { id: db.newId(), hint: "ONLY", label: text(b.label, 80), maxUses: b.maxUses ?? null, expiresAt: b.expiresInDays ? Date.now() + b.expiresInDays * 86_400_000 : null, revoked: false, at: Date.now() });
      return { code: "PREVIEW-ONLY", invite: inviteJson(invite) };
    });
    on("DELETE", "/admin/invites/:id", ({ p }) => inviteJson(db.put("invites", { ...(db.get("invites", p[0]) ?? fail(404, "That invite is gone.")), revoked: true })));
    on("PATCH", "/admin/users/:id", ({ p, body: b }) => {
      const u = { ...(db.get("users", p[0]) ?? fail(404, "That member isn't here.")) };
      if (u.id === ME && (b.isAdmin === false || b.active === false)) fail(422, "You can't remove your own admin access or turn off your own account.");
      if (b.active != null) u.active = b.active;
      if (b.isAdmin != null) u.isAdmin = b.isAdmin;
      if (b.displayName != null) u.name = text(b.displayName, 60) || u.name;
      return this.accountJson(db.put("users", u));
    });
    on("POST", "/admin/users/:id/reset-password", () => fail(409, "Accounts in the preview have no passwords."));
    on("POST", "/admin/backups", () => fail(409, "The preview lives in your browser, so there’s nothing to back up."));
    on("POST", "/admin/exercises", ({ body: b }) => (this.addExercise(b, true) as { exercise: Exercise }).exercise);
    on("PATCH", "/admin/exercises/:key", ({ p, body: b }) => this.patchLibrary("exercises", p[0], b));
    on("POST", "/admin/exercises/:key/promote", ({ p }) => this.patchLibrary("exercises", p[0], { custom: false, common: true }));
    on("POST", "/admin/stretches", ({ body: b }) => (this.addStretch(b, true) as { stretch: Stretch }).stretch);
    on("PATCH", "/admin/stretches/:key", ({ p, body: b }) => this.patchLibrary("stretches", p[0], b));
    const food = (b: Body) => ({ name: text(b.name, 80) || fail(422, "Name the food."), calories: b.calories, ...macrosOf(b), amount: text(b.amount, 40), category: b.category ?? "" });
    const saveFood = (row: FoodItem & { archived?: boolean }) => {
      db.put("foods", row);
      send("library:update", {});
      return row;
    };
    on("POST", "/admin/foods", ({ body: b }) => {
      const id = db.newId();
      return saveFood({ id: `f-${id}`, dbId: id, archived: false, ...food(b) });
    });
    const oldFood = (id: string) => db.get("foods", `f-${id}`) ?? fail(404, "That food is gone.");
    on("PUT", "/admin/foods/:id", ({ p, body: b }) => saveFood({ ...oldFood(p[0]), ...food(b) }));
    on("DELETE", "/admin/foods/:id", ({ p }) => void saveFood({ ...oldFood(p[0]), archived: true }));
    on("POST", "/admin/announcements", ({ body: b }) => {
      const at = Date.now();
      const headline = text(b.headline, 100);
      const post = this.postJson(db.put("posts", {
        id: db.newId(), userId: ME, kind: "milestone", title: headline, caption: "", photoKey: null, routineId: null, at, postedAt: at, editedAt: null,
        data: { type: "milestone", variant: "announcement", headline, detail: text(b.detail, 500) },
      }));
      send("post:new", post);
      return { post };
    });
  }

  /* ---------- Longer answers ---------- */

  private visible<K extends "routines" | "meals">(table: K) {
    return this.db.all(table).filter((r) => r.userId === ME || r.shared);
  }

  private metricJson(m: { day: string; steps: number | null; sleepHours: number | null; waterGlasses: number | null; restDay: boolean }, owner: UserRow) {
    const show = <T,>(key: PrivacyKey, value: T) => (owner.id === ME || owner.privacy[key] ? value : null);
    return { day: m.day, steps: show("steps", m.steps), sleepHours: show("sleep", m.sleepHours), waterGlasses: show("water", m.waterGlasses), restDay: Boolean(show("rest_days", m.restDay)) };
  }

  private mostUsed<T>(kind: "workout" | "meal", posts: number, limit: number, pick: (d: PostData) => [string, T][]): T[] {
    const seen = new Map<string, { value: T; n: number }>();
    for (const post of userPosts(this.db, ME).filter((p) => p.kind === kind).reverse().slice(0, posts))
      for (const [key, value] of pick(post.data)) {
        const hit = seen.get(key);
        if (hit) hit.n++;
        else seen.set(key, { value, n: 1 });
      }
    return [...seen.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((x) => x.value);
  }

  /** `?from=&to=`, or one month. */
  private calendar(users: UserRow[], q: URLSearchParams, group = false): CalendarWindow {
    const month = q.get("month");
    const from = q.get("from") ?? `${month && /^\d{4}-\d{2}$/.test(month) ? month : today().slice(0, 7)}-01`;
    const to = q.get("to") ?? addDays(`${addDays(from, 32).slice(0, 7)}-01`, -1);
    if (!(from <= to && to < addDays(from, 62))) fail(400, "Ask for 1 to 62 days.");
    return { from, to, today: today(), days: calendarDays(this.db, users, ME, from, to, group) };
  }

  private search(q: string, also: string[] = []) {
    const { db } = this;
    if (q.length < 2) return { q, posts: [], people: [], exercises: [], stretches: [], foods: [], routines: [], meals: [] };
    const hit = (...parts: (string | undefined)[]) => parts.some((s) => s?.toLowerCase().includes(q));
    const names = (d: PostData) =>
      d.type === "workout" ? d.exercises.map((e) => db.get("exercises", e.exerciseId)?.name)
      : d.type === "stretch" ? d.stretches.map((x) => db.get("stretches", x.stretchId)?.name)
      : d.type === "meal" ? d.items.map((i) => i.name)
      : [];
    const library = this.libraryJson();
    return {
      q,
      posts: this.postsJson(db.all("posts").filter((p) => [q, ...also].some((t) => [p.title, p.caption, ...names(p.data)].some((s) => s?.toLowerCase().includes(t)))).sort((a, b) => b.at - a.at).slice(0, 30)),
      people: db.all("users").filter((u) => hit(u.handle, u.name)).map((u) => this.userJson(u)),
      exercises: library.exercises.filter((e) => !e.archived && hit(e.name)).slice(0, 12),
      stretches: library.stretches.filter((x) => !x.archived && hit(x.name)).slice(0, 8),
      foods: library.foods.filter((f) => hit(f.name)).slice(0, 8),
      routines: this.visible("routines").filter((r) => hit(r.name)).slice(0, 12).map(this.routineJson),
      meals: this.visible("meals").filter((m) => hit(m.name)).slice(0, 12),
    };
  }
}

/* ---------- Start-up ---------- */

let running: Promise<PreviewServer> | null = null;

async function start(): Promise<PreviewServer> {
  const [seed, library, { browserStore }] = await Promise.all([import("./data/group.json"), import("./data/library.json"), import("./storage")]);
  return new PreviewServer({
    seed: seed.default as unknown as Seed,
    library: library.default as unknown as LibraryPayload,
    saved: await browserStore.load(),
    store: browserStore,
    howto: () => import("./data/howto.json").then((m) => m.default as Awaited<ReturnType<PreviewServer["howto"]>>),
  });
}

export function handlePreview(method: string, path: string, body: unknown, form?: FormData): Promise<unknown> {
  running ??= start();
  return running.then((server) => server.handle(method, path, body, form));
}
