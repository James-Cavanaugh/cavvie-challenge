import type { Achievement, Exercise, FoodItem, GoalMetric, Muscle, Nutrition, PostData, PostKind, RoutineItem, Stretch, Training } from "../data/types";
import type { LibraryPayload } from "../data/library";
import { isoDate } from "../lib/util";
import type { SavedStore } from "./storage";

/** Tables, as the Flask app keeps them. Ids are strings here because that is what the app sends and expects. */
export interface UserRow {
  id: string;
  handle: string;
  name: string;
  relation: string;
  bio: string;
  focus: string;
  hue: number;
  avatarKey: string | null;
  joined: string;
  isAdmin: boolean;
  active: boolean;
  mustChangePassword: boolean;
  heightIn: number | null;
  phone: string | null;
  calorieTarget: number;
  nutrition: Partial<Nutrition> | null;
  training: Partial<Training> | null;
  timezone: string;
  privacy: Record<PrivacyKey, boolean>;
  notify: { mentions: boolean; comments: boolean; reactions: boolean; reminders: boolean; reminderHour: number };
  appearance: unknown;
}
export type PrivacyKey = "calories" | "height" | "steps" | "sleep" | "rest_days" | "water" | "energy";
export interface PostRow {
  id: string;
  userId: string;
  kind: PostKind;
  title: string;
  caption: string;
  data: PostData;
  photoKey: string | null;
  routineId: string | null;
  at: number;
  postedAt: number;
  editedAt: number | null;
}
export interface ReactionRow { id: string; postId: string; userId: string; emoji: string }
export interface WaveRow { id: string; receiverId: string; senderId: string; at: number }
export interface CommentRow { id: string; postId: string; userId: string; text: string; at: number }
export interface MessageRow { id: string; userId: string; text: string; postId: string | null; routineId: string | null; replyTo: string | null; at: number }
export interface MessageReactionRow { id: string; messageId: string; userId: string; emoji: string }
export interface NoteRow { id: string; kind: string; actorId: string | null; postId: string | null; messageId: string | null; text: string; at: number; read: boolean; dedupe: string | null }
export interface RoutineRow { id: string; userId: string; name: string; notes: string; items: RoutineItem[]; shared: boolean; updatedAt: number }
export interface MealRow { id: string; userId: string; name: string; items: FoodItem[]; shared: boolean; uses: number }
export interface GoalRow {
  id: string;
  userId: string;
  title: string;
  kind: "target" | "recurring" | "habit";
  metric: GoalMetric;
  exerciseId: string | null;
  unit: string;
  startValue: number | null;
  target: number;
  threshold: number | null;
  manual: number | null;
  period: "week" | "month" | null;
  due: string | null;
  isPublic: boolean;
  completedAt: number | null;
  archived: boolean;
  createdAt: number;
}
export interface CheckinRow { id: string; goalId: string; day: string }
export interface MetricRow { id: string; userId: string; day: string; steps: number | null; sleepHours: number | null; waterGlasses: number | null; energy: number | null; restDay: boolean }
export interface PlanRow { id: string; userId: string; title: string; kind: "workout" | "stretch" | "cardio" | "rest" | "other"; startDay: string; repeat: "none" | "weekly"; weekdays: number[]; untilDay: string | null; routineId: string | null; startTime: string | null; items: RoutineItem[] | null; doneDays: string[]; skipDays: string[]; hostPlanId: string | null; hostDay: string | null; notes: string }
export interface EarnedRow { id: string; userId: string; key: string; day: string }
export interface InviteRow { id: string; hint: string; label: string; maxUses: number | null; expiresAt: number | null; revoked: boolean; at: number }

export interface Tables {
  users: UserRow;
  posts: PostRow;
  reactions: ReactionRow;
  waves: WaveRow;
  comments: CommentRow;
  messages: MessageRow;
  messageReactions: MessageReactionRow;
  notes: NoteRow;
  routines: RoutineRow;
  meals: MealRow;
  goals: GoalRow;
  checkins: CheckinRow;
  metrics: MetricRow;
  plans: PlanRow;
  earned: EarnedRow;
  invites: InviteRow;
  exercises: Exercise;
  stretches: Stretch;
  foods: FoodItem & { archived?: boolean };
}
export type TableName = keyof Tables;
type AnyRow = { id: string };

const NAMES: TableName[] = ["users", "posts", "reactions", "waves", "comments", "messages", "messageReactions", "notes", "routines", "meals", "goals", "checkins", "metrics", "plans", "earned", "invites", "exercises", "stretches", "foods"];

/* ---------- Calendar days, as "YYYY-MM-DD" ---------- */

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 = Monday, like Python. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export const dayOf = (ts: number) => isoDate(new Date(ts));

/* ---------- Sample data ---------- */

/** data/group.json, written by backend/tools/export_preview.py. */
export interface Seed {
  /** Weekday of the export, 0 = Monday. */
  weekday: number;
  [table: string]: unknown;
}

/** Generated history stops this many days ago; hand-written posts cover the rest. */
const CURATED_DAYS = 4;

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Moves the exported group to today. Hand-written recent posts keep their distance from now
 * ("2 hours ago"). Generated history slides by up to six days so weekdays still line up
 * (a Sunday long run stays on a Sunday) and meets the recent posts without a gap.
 */
export function rebase(seed: Seed, now: number): { [K in TableName]?: Tables[K][] } {
  const today = dayOf(now);
  const slide = (((seed.weekday - weekdayOf(today)) % 7) + 7) % 7;
  const list = (name: string) => seed[name] as Raw[];
  const id = (v: number | null | undefined) => (v == null ? null : String(v));
  const day = (ago: number) => addDays(today, slide - ago);

  const at = (v: number): number => {
    if (v < 0) return now + v;
    const ago = Math.floor(v / 1440) - slide;
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ago);
    d.setMinutes(v % 1440);
    return d.getTime();
  };
  const keeps = (v: number) => v < 0 || Math.floor(v / 1440) - slide >= CURATED_DAYS;

  const month = new Date(now).toLocaleDateString("en-US", { month: "long" });
  const dated = <T,>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("{month}", month)) as T;
  const posts = list("posts").filter((p) => keeps(p.at)).map((p) => (p.kind === "milestone" ? dated(p) : p));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  return {
    users: list("users").map((u) => ({
      ...u,
      id: String(u.id),
      avatarKey: null,
      active: true,
      mustChangePassword: false,
      timezone: zone,
      notify: { mentions: true, comments: true, reactions: true, reminders: true, reminderHour: 19 },
      appearance: null,
    })) as UserRow[],
    posts: posts.map(({ reactions: _r, photo, at: when, ...p }) => ({ ...p, id: String(p.id), userId: String(p.userId), photoKey: photo, routineId: null, at: at(when), postedAt: at(when), editedAt: null })) as PostRow[],
    reactions: posts.flatMap((p) => (p.reactions as [number, string][]).map(([who, emoji]) => ({ id: `${p.id}:${who}`, postId: String(p.id), userId: String(who), emoji }))),
    comments: list("comments").map((c) => ({ ...c, id: String(c.id), postId: String(c.postId), userId: String(c.userId), at: at(c.at) })) as CommentRow[],
    messages: list("messages").map(({ reactions: _r, ...m }) => ({ ...m, id: String(m.id), userId: String(m.userId), postId: id(m.postId), routineId: null, replyTo: id(m.replyTo), at: at(m.at) })) as MessageRow[],
    messageReactions: list("messages").flatMap((m) => (m.reactions as [number, string][]).map(([who, emoji]) => ({ id: `${m.id}:${who}`, messageId: String(m.id), userId: String(who), emoji }))),
    notes: list("notifications").map((n) => ({ ...n, id: String(n.id), actorId: id(n.actorId), postId: id(n.postId), messageId: id(n.messageId), at: at(n.at), dedupe: null })) as unknown as NoteRow[],
    routines: list("routines").map((r) => ({ ...r, id: String(r.id), userId: String(r.userId), updatedAt: now })) as RoutineRow[],
    meals: list("meals").map((m) => ({ ...m, id: String(m.id), userId: String(m.userId) })) as MealRow[],
    goals: list("goals").map(({ dueAgo, completedAt, ...g }) => ({
      ...g,
      id: String(g.id),
      userId: String(g.userId),
      title: dated(g.title),
      due: dueAgo == null ? null : day(dueAgo),
      completedAt: completedAt == null ? null : at(completedAt),
      archived: false,
      createdAt: now,
    })) as GoalRow[],
    checkins: (seed.checkins as [number, number][]).filter(([, ago]) => ago >= slide).map(([goal, ago]) => ({ id: `${goal}:${day(ago)}`, goalId: String(goal), day: day(ago) })),
    metrics: list("metrics")
      .filter((m) => m.ago >= slide)
      .map(({ ago, ...m }) => ({ ...m, id: `${m.userId}:${day(ago)}`, userId: String(m.userId), day: day(ago) })) as MetricRow[],
    plans: list("plans").map(({ startAgo, hostAgo, ...p }) => ({ ...p, id: String(p.id), userId: String(p.userId), startDay: day(startAgo), untilDay: null, routineId: null, items: null, doneDays: [], skipDays: [], hostPlanId: id(p.hostPlanId), hostDay: hostAgo == null ? null : day(hostAgo) })) as unknown as PlanRow[],
    earned: list("earned").map((e) => ({ id: `${e.userId}:${e.key}`, userId: String(e.userId), key: e.key, day: addDays(today, -e.ago) })),
  };
}

/* ---------- The database ---------- */

/** Ids below this came from the sample data; a visitor's own rows use timestamps. */
const SEED_IDS = 1_000_000;
const isSeedId = (id: string) => !/^\d+$/.test(id) || Number(id) < SEED_IDS;

export class PreviewDb {
  readonly achievements: Achievement[];
  readonly library: Pick<LibraryPayload, "stretchRoutines" | "foodCategories">;
  private tables = {} as { [K in TableName]: Map<string, Tables[K]> };
  private pristine = {} as { [K in TableName]: Map<string, Tables[K]> };
  private store: SavedStore;
  private lastId = SEED_IDS;

  constructor(seed: Seed, library: LibraryPayload, store: SavedStore, now = Date.now()) {
    this.store = store;
    this.achievements = seed.achievements as Achievement[];
    this.library = { stretchRoutines: library.stretchRoutines, foodCategories: library.foodCategories };
    const rows = { ...rebase(seed, now), exercises: library.exercises, stretches: library.stretches, foods: library.foods } as Record<TableName, AnyRow[] | undefined>;
    for (const name of NAMES) {
      const map = new Map((rows[name] ?? []).map((r) => [r.id, r]));
      (this.pristine as Record<TableName, unknown>)[name] = map;
      (this.tables as Record<TableName, unknown>)[name] = new Map(map);
    }
  }

  /** Puts a visitor's saved changes back on top of today's sample data. */
  restore(saved: Map<string, unknown>) {
    for (const [key, patch] of saved) {
      const [name, ...rest] = key.split("/");
      const id = rest.join("/");
      if (!NAMES.includes(name as TableName)) continue;
      const table = this.tables[name as TableName] as Map<string, AnyRow>;
      const base = table.get(id);
      if (patch === null) table.delete(id);
      else if (base) table.set(id, { ...base, ...(patch as AnyRow) });
      // A partial change to a sample row that has since slid out of the window has nothing to change.
      else if ((patch as AnyRow).id === id) table.set(id, patch as AnyRow);
    }
    // Saved by an older version of the preview.
    for (const s of this.all("stretches")) if (!s.areas) this.tables.stretches.set(s.id, { ...s, areas: [(s as unknown as { area: Muscle }).area] });
    for (const p of this.all("plans")) if (!p.doneDays) this.tables.plans.set(p.id, { ...p, startTime: null, items: null, doneDays: [] });
    for (const p of this.all("plans")) if (!p.skipDays) this.tables.plans.set(p.id, { ...p, skipDays: [], hostPlanId: null, hostDay: null });
    // Rows that hang off a removed post go with it.
    for (const name of ["reactions", "comments"] as const)
      for (const [id, row] of this.tables[name]) if (!this.tables.posts.has(row.postId)) this.tables[name].delete(id);
  }

  /** Marks something as part of the sample data, so it is never saved as the visitor's change. */
  settle<K extends TableName>(name: K, row: Tables[K]) {
    this.tables[name].set(row.id, row);
    this.pristine[name].set(row.id, row);
  }

  all<K extends TableName>(name: K): Tables[K][] {
    return [...this.tables[name].values()];
  }

  get<K extends TableName>(name: K, id: string | number | null | undefined): Tables[K] | undefined {
    return id == null ? undefined : this.tables[name].get(String(id));
  }

  put<K extends TableName>(name: K, row: Tables[K]): Tables[K] {
    this.tables[name].set(row.id, row);
    const base = this.pristine[name].get(row.id) as Raw | undefined;
    if (!base) {
      this.store.save(`${name}/${row.id}`, row);
      return row;
    }
    // Only what changed, so untouched fields (above all the dates) keep following the sample data.
    const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base[k])));
    this.store.save(`${name}/${row.id}`, Object.keys(patch).length ? patch : undefined);
    return row;
  }

  remove(name: TableName, id: string) {
    this.tables[name].delete(id);
    this.store.save(`${name}/${id}`, this.pristine[name].has(id) || isSeedId(id) ? null : undefined);
  }

  /** New ids sort after older ones and don't collide between two preview tabs. */
  newId(): string {
    this.lastId = Math.max(Date.now(), this.lastId + 1);
    return String(this.lastId);
  }
}
