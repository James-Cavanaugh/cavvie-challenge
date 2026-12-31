import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import type { Socket } from "socket.io-client";
import type {
  Achievement,
  Category,
  ChatMessage,
  EarnedAchievement,
  Exercise,
  Goal,
  GroupProgress,
  Me,
  Muscle,
  Notification,
  Post,
  PostData,
  Reaction,
  Routine,
  RoutineItem,
  SavedMeal,
  Stretch,
  User,
  UserId,
} from "../data/types";
import { setLibrary, type LibraryPayload } from "../data/library";
import { api, qs } from "../lib/api";
import { PREVIEW, photoKeyFromUrl, previewEvents, revivePhotos, storageKey } from "../preview/mode";
import { celebratePosts } from "../motion/Celebration";
import { pulseAmbient } from "../ambient/engine";
import { IN_LAB } from "../theme/lab";
import { adoptAccount, getAppearance, subscribeAppearance } from "../theme/appearance";
import { useAuth } from "./auth";

type Drafts = Partial<Record<Category, { savedAt: number; value: unknown }>>;
/** `away`: nothing logged for three days or more, rest days aside. `waves`: who said hello since. */
export type Member = { streak: number; checkedIn: boolean; away: boolean; waves: UserId[] };

export interface AppState {
  ready: boolean;
  users: User[];
  posts: Post[];
  messages: ChatMessage[];
  messagesCursor: string | null;
  goals: Goal[];
  earned: EarnedAchievement[];
  achievements: Achievement[];
  /** The whole exercise library (defaults and custom). Kept for helpers that take a list. */
  customExercises: Exercise[];
  libraryVersion: number;
  routines: Routine[];
  savedMeals: SavedMeal[];
  members: Record<UserId, Member>;
  /** What everyone has done together. */
  group: GroupProgress | null;
  unread: number;
  drafts: Drafts;
  calorieTarget: number;
}

interface Bootstrap {
  me: Me;
  users: User[];
  goals: Goal[];
  earned: EarnedAchievement[];
  achievements: Achievement[];
  routines: Routine[];
  savedMeals: SavedMeal[];
  library: LibraryPayload;
  unreadNotifications: number;
  members: Record<UserId, Member>;
  group: GroupProgress;
}

type Action =
  | { type: "bootstrap"; data: Bootstrap }
  | { type: "library"; library: LibraryPayload }
  | { type: "posts/upsert"; posts: Post[] }
  | { type: "post/remove"; id: string }
  | { type: "messages/set"; messages: ChatMessage[]; cursor: string | null; older?: boolean }
  | { type: "message/upsert"; message: ChatMessage }
  | { type: "message/update"; message: ChatMessage }
  | { type: "group"; group: GroupProgress }
  | { type: "message/remove"; id: string }
  | { type: "goal/upsert"; goal: Goal }
  | { type: "goal/remove"; id: string }
  | { type: "routine/upsert"; routine: Routine }
  | { type: "routine/remove"; id: string }
  | { type: "meal/upsert"; meal: SavedMeal }
  | { type: "meal/remove"; id: string }
  | { type: "users/upsert"; user: User }
  | { type: "unread"; count: number | ((n: number) => number) }
  | { type: "member"; id: UserId; patch: Partial<Member> }
  | { type: "draft/save"; kind: Category; value: unknown }
  | { type: "draft/clear"; kind: Category }
  | { type: "calorieTarget"; value: number };

function draftsKey(userId: string) {
  return storageKey(`drafts:${userId}`);
}

function loadDrafts(userId: string): Drafts {
  try {
    const saved = localStorage.getItem(draftsKey(userId)) ?? "{}";
    return JSON.parse(PREVIEW ? revivePhotos(saved) : saved) as Drafts;
  } catch {
    return {};
  }
}

function sortPosts(posts: Post[]) {
  return posts.sort((a, b) => b.createdAt - a.createdAt || Number(b.id) - Number(a.id));
}

function upsertBy<T extends { id: string }>(list: T[], item: T, prepend = false): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return prepend ? [item, ...list] : [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "bootstrap": {
      const d = action.data;
      setLibrary(d.library);
      return {
        ...state,
        ready: true,
        users: d.users,
        goals: d.goals,
        earned: d.earned,
        achievements: d.achievements,
        routines: d.routines,
        savedMeals: d.savedMeals,
        customExercises: d.library.exercises,
        libraryVersion: state.libraryVersion + 1,
        unread: d.unreadNotifications,
        members: d.members,
        group: d.group,
        calorieTarget: d.me.calorieTarget,
      };
    }
    case "library":
      setLibrary(action.library);
      return { ...state, customExercises: action.library.exercises, libraryVersion: state.libraryVersion + 1 };
    case "posts/upsert": {
      if (action.posts.length === 0) return state;
      const byId = new Map(state.posts.map((p) => [p.id, p]));
      for (const p of action.posts) byId.set(p.id, p);
      return { ...state, posts: sortPosts([...byId.values()]) };
    }
    case "post/remove":
      return { ...state, posts: state.posts.filter((p) => p.id !== action.id) };
    case "messages/set": {
      if (!action.older) return { ...state, messages: action.messages, messagesCursor: action.cursor };
      const known = new Set(state.messages.map((m) => m.id));
      return { ...state, messages: [...action.messages.filter((m) => !known.has(m.id)), ...state.messages], messagesCursor: action.cursor };
    }
    case "message/upsert":
      return { ...state, messages: upsertBy(state.messages, action.message) };
    case "message/update": // only if it's on screen: an older one isn't loaded yet and would land in the wrong place
      return { ...state, messages: state.messages.map((m) => (m.id === action.message.id ? action.message : m)) };
    case "message/remove":
      return {
        ...state,
        messages: state.messages.filter((m) => m.id !== action.id).map((m) => (m.replyTo?.id === action.id ? { ...m, replyTo: { id: action.id, userId: null, text: "" } } : m)),
      };
    case "group":
      return { ...state, group: action.group };
    case "goal/upsert":
      return { ...state, goals: upsertBy(state.goals, action.goal) };
    case "goal/remove":
      return { ...state, goals: state.goals.filter((g) => g.id !== action.id) };
    case "routine/upsert":
      return { ...state, routines: upsertBy(state.routines, action.routine, true) };
    case "routine/remove":
      return { ...state, routines: state.routines.filter((r) => r.id !== action.id) };
    case "meal/upsert":
      return { ...state, savedMeals: upsertBy(state.savedMeals, action.meal, true) };
    case "meal/remove":
      return { ...state, savedMeals: state.savedMeals.filter((m) => m.id !== action.id) };
    case "users/upsert":
      return { ...state, users: upsertBy(state.users, action.user) };
    case "unread":
      return { ...state, unread: Math.max(0, typeof action.count === "function" ? action.count(state.unread) : action.count) };
    case "member":
      return { ...state, members: { ...state.members, [action.id]: { ...(state.members[action.id] ?? { streak: 0, checkedIn: false, away: false, waves: [] }), ...action.patch } } };
    case "draft/save":
      return { ...state, drafts: { ...state.drafts, [action.kind]: { savedAt: Date.now(), value: action.value } } };
    case "draft/clear": {
      const drafts = { ...state.drafts };
      delete drafts[action.kind];
      return { ...state, drafts };
    }
    case "calorieTarget":
      return { ...state, calorieTarget: action.value };
  }
}

export interface NewPost {
  kind: Post["kind"];
  title: string;
  caption?: string;
  photo?: string | null;
  createdAt?: number;
  routineId?: string | null;
  /** The calendar plan this was started from. */
  planId?: string | null;
  data: PostData;
}

export interface FeedFilter {
  type: string;
  who: string | null;
}

interface Store {
  state: AppState;
  me: Me;
  userById: (id: UserId) => User;
  userByHandle: (handle: string) => User | undefined;
  /** Feed paging: fetches the next page for a filter and merges it into state.posts. */
  loadPosts: (filter: FeedFilter, more?: boolean) => Promise<{ hasMore: boolean }>;
  hasMorePosts: (filter: FeedFilter) => boolean;
  fetchPost: (id: string) => Promise<Post | null>;
  addPost: (post: NewPost) => Promise<Post>;
  updatePost: (id: string, patch: Partial<NewPost> & { clearPhoto?: boolean }) => Promise<Post>;
  deletePost: (id: string) => Promise<void>;
  react: (postId: string, emoji: Reaction) => Promise<void>;
  /** Say hello to someone who has been quiet for a few days. */
  wave: (user: User) => Promise<void>;
  comment: (postId: string, text: string) => Promise<void>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  loadMessages: (older?: boolean) => Promise<void>;
  sendMessage: (text: string, refs?: { post?: string; routine?: string; replyTo?: string }) => Promise<void>;
  reactMessage: (id: string, emoji: Reaction) => Promise<void>;
  deleteMessage: (id: string) => Promise<void>;
  saveDraft: (kind: Category, value: unknown) => void;
  clearDraft: (kind: Category) => void;
  addExercise: (exercise: Omit<Exercise, "id" | "custom" | "createdBy">) => Promise<Exercise>;
  addStretch: (stretch: { name: string; aliases: string[]; areas: Muscle[]; holdSec: number; perSide: boolean }) => Promise<Stretch>;
  /** Creates a saved meal, or updates it when `id` is given. */
  saveMeal: (meal: Omit<SavedMeal, "id"> & { id?: string }) => Promise<SavedMeal>;
  deleteMeal: (id: string) => Promise<void>;
  saveRoutine: (routine: { id?: string; name: string; notes?: string; items: RoutineItem[]; shared: boolean }) => Promise<Routine>;
  deleteRoutine: (id: string) => Promise<void>;
  copyRoutine: (id: string) => Promise<Routine>;
  addGoal: (goal: Record<string, unknown>) => Promise<Goal>;
  updateGoal: (id: string, patch: Record<string, unknown>) => Promise<Goal>;
  deleteGoal: (id: string) => Promise<void>;
  checkIn: (id: string, done: boolean) => Promise<Goal>;
  updateMe: (patch: Record<string, unknown>) => Promise<Me>;
  setUnread: (count: number | ((n: number) => number)) => void;
  refresh: () => Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

function photoKeyOf(photo?: string | null): string | null | undefined {
  if (photo === undefined) return undefined;
  if (!photo) return null;
  const m = photo.match(/^\/api\/media\/([^/?#]+)$/);
  return m ? m[1] : (photoKeyFromUrl(photo) ?? undefined);
}

/** The server computes some fields itself and rejects unknown ones. */
function wireData(data: PostData): Record<string, unknown> {
  if (data.type === "weight") return { type: "weight", value: data.value, shareNumber: data.shareNumber };
  if (data.type === "stretch") return { type: "stretch", stretches: data.stretches, ...(data.feel ? { feel: data.feel } : {}) };
  if (data.type === "meal")
    return { type: "meal", mealType: data.mealType, items: data.items.map((i) => ({ id: i.id, name: i.name, calories: i.calories, protein: i.protein ?? null, carbs: i.carbs ?? null, fat: i.fat ?? null, amount: i.amount ?? "" })) };
  return data as unknown as Record<string, unknown>;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const me = auth.user!;
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    ready: false,
    users: [],
    posts: [],
    messages: [],
    messagesCursor: null,
    goals: [],
    earned: [],
    achievements: [],
    customExercises: [],
    libraryVersion: 0,
    routines: [],
    savedMeals: [],
    members: {},
    group: null,
    unread: 0,
    drafts: loadDrafts(me.id),
    calorieTarget: me.calorieTarget,
  }));
  const cursors = useRef(new Map<string, string | null>());
  const groupTimer = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const refresh = useCallback(async () => {
    const data = await api.get<Bootstrap>("/bootstrap");
    dispatch({ type: "bootstrap", data });
    auth.setUser(data.me);
    // This device's look is already on screen; settle it with the account's saved one.
    const unsaved = adoptAccount(data.me.id, data.me.appearance);
    if (unsaved) api.patch<Me>("/me", { appearance: unsaved }).catch(() => undefined);
    // auth.setUser is stable (a state setter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  // Appearance applies at once on this device; the account copy follows after the dust settles.
  useEffect(() => {
    if (IN_LAB) return;
    let timer = 0;
    let seen = getAppearance().updatedAt;
    const save = () => {
      timer = 0;
      api.patch<Me>("/me", { appearance: getAppearance() }).catch(() => undefined);
    };
    const stop = subscribeAppearance(() => {
      const { updatedAt } = getAppearance();
      if (updatedAt === seen) return;
      seen = updatedAt;
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 900);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, []);

  // Drafts live in this browser.
  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(draftsKey(me.id), JSON.stringify(state.drafts));
      } catch {
        /* storage full: drafts keep working in memory */
      }
    };
    const t = window.setTimeout(save, 250);
    // Leaving within that quarter second must not bring back a draft that was just posted.
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pagehide", save);
    };
  }, [state.drafts, me.id]);

  // Live updates from the group.
  useEffect(() => {
    // Theme Lab shows many frames at once; a held poll in each would starve the browser's connections.
    if (IN_LAB) return;
    const events: Record<string, (payload: any) => void> = { // eslint-disable-line @typescript-eslint/no-explicit-any
      "post:new": (post: Post) => {
        dispatch({ type: "posts/upsert", posts: [post] });
        if (getAppearance().decor) pulseAmbient();
        window.dispatchEvent(new CustomEvent("cavvie:activity", { detail: post.userId }));
        if (post.kind === "milestone") return;
        dispatch({ type: "member", id: post.userId, patch: { checkedIn: true, away: false, waves: [] } });
        // Your own posts refresh everything anyway. For others' only the group's totals moved.
        if (post.userId === me.id) return;
        window.clearTimeout(groupTimer.current);
        groupTimer.current = window.setTimeout(() => api.get<GroupProgress>("/group").then((group) => dispatch({ type: "group", group })).catch(() => undefined), 1200);
      },
      "member:update": ({ id, member }: { id: UserId; member: Member }) => dispatch({ type: "member", id, patch: member }),
      "message:update": (message: ChatMessage) => dispatch({ type: "message/update", message }),
      "post:update": (post: Post) => dispatch({ type: "posts/upsert", posts: [post] }),
      "post:delete": ({ id }: { id: string }) => dispatch({ type: "post/remove", id }),
      "message:new": (message: ChatMessage) => dispatch({ type: "message/upsert", message }),
      typing: ({ userId }: { userId: string }) => window.dispatchEvent(new CustomEvent("cavvie:typing", { detail: userId })),
      "message:delete": ({ id }: { id: string }) => dispatch({ type: "message/remove", id }),
      notification: (n: Notification) => {
        dispatch({ type: "unread", count: (c) => c + 1 });
        window.dispatchEvent(new CustomEvent("cavvie:notification", { detail: n }));
      },
      "library:update": () => {
        api.get<LibraryPayload>("/library").then((library) => dispatch({ type: "library", library })).catch(() => undefined);
      },
    };
    // The preview has no server: its in-browser stand-in sends the same events.
    if (PREVIEW) {
      const relay = (e: Event) => events[e.type]((e as CustomEvent).detail);
      for (const name of Object.keys(events)) previewEvents.addEventListener(name, relay);
      return () => {
        for (const name of Object.keys(events)) previewEvents.removeEventListener(name, relay);
      };
    }
    let socket: Socket | null = null;
    let left = false;
    let connectedOnce = false;
    const connect = async () => {
      const { io } = await import("socket.io-client");
      if (left) return;
      // Starts on long-polling and upgrades to WebSocket when the server allows it.
      socket = io({ path: "/socket.io", withCredentials: true });
      socket.on("connect", () => {
        if (connectedOnce) {
          // Back after a drop: catch up on anything missed.
          refresh().catch(() => undefined);
          api.get<{ items: Post[] }>("/posts?limit=20").then((r) => dispatch({ type: "posts/upsert", posts: r.items })).catch(() => undefined);
          api.get<{ items: ChatMessage[]; nextCursor: string | null }>("/messages").then((r) => dispatch({ type: "messages/set", messages: r.items, cursor: r.nextCursor })).catch(() => undefined);
        }
        connectedOnce = true;
      });
      for (const [name, handler] of Object.entries(events)) socket.on(name, handler);
    };
    connect().catch(() => undefined); // the app works without live updates
    return () => {
      left = true;
      socket?.disconnect();
    };
  }, [refresh]);

  const userById = useCallback(
    (id: UserId) =>
      state.users.find((u) => u.id === id) ??
      ({ id, name: "Former member", handle: "", relation: "", bio: "", hue: 0, joined: "", privacy: { calories: false, height: false }, focus: "", isAdmin: false, active: false } as User),
    [state.users],
  );
  const userByHandle = useCallback((handle: string) => state.users.find((u) => u.handle.toLowerCase() === handle.toLowerCase()), [state.users]);

  const store = useMemo<Store>(() => {
    const keyOf = (f: FeedFilter) => `${f.type}|${f.who ?? ""}`;
    const afterActivity = () => {
      // Goals, achievements and streaks moved: pull the fresh numbers.
      refresh().catch(() => undefined);
    };
    return {
      state,
      me,
      userById,
      userByHandle,
      loadPosts: async (filter, more = false) => {
        const key = keyOf(filter);
        const before = more ? cursors.current.get(key) : undefined;
        if (more && !before) return { hasMore: false };
        const res = await api.get<{ items: Post[]; nextCursor: string | null }>(
          `/posts${qs({ type: filter.type === "all" ? null : filter.type, who: filter.who, before, limit: 20 })}`,
        );
        cursors.current.set(key, res.nextCursor);
        dispatch({ type: "posts/upsert", posts: res.items });
        return { hasMore: Boolean(res.nextCursor) };
      },
      hasMorePosts: (filter) => {
        const c = cursors.current.get(keyOf(filter));
        return c === undefined || c !== null;
      },
      fetchPost: async (id) => {
        try {
          const post = await api.get<Post>(`/posts/${id}`);
          dispatch({ type: "posts/upsert", posts: [post] });
          return post;
        } catch {
          return null;
        }
      },
      addPost: async (input) => {
        const res = await api.post<{ post: Post; celebrations: Post[] }>("/posts", {
          title: input.title,
          caption: input.caption ?? "",
          occurredAt: input.createdAt ? new Date(input.createdAt).toISOString() : undefined,
          photoKey: photoKeyOf(input.photo) ?? undefined,
          routineId: input.routineId ?? undefined,
          planId: input.planId ?? undefined,
          data: wireData(input.data),
        });
        dispatch({ type: "posts/upsert", posts: [res.post, ...res.celebrations] });
        celebratePosts(res.celebrations);
        dispatch({ type: "member", id: me.id, patch: { checkedIn: true, away: false, waves: [] } });
        afterActivity();
        return res.post;
      },
      updatePost: async (id, patch) => {
        const key = photoKeyOf(patch.photo);
        const res = await api.patch<{ post: Post }>(`/posts/${id}`, {
          title: patch.title,
          caption: patch.caption,
          occurredAt: patch.createdAt ? new Date(patch.createdAt).toISOString() : undefined,
          ...(patch.clearPhoto || patch.photo === null ? { clearPhoto: true } : key ? { photoKey: key } : {}),
          ...(patch.data ? { data: wireData(patch.data) } : {}),
        });
        dispatch({ type: "posts/upsert", posts: [res.post] });
        afterActivity();
        return res.post;
      },
      deletePost: async (id) => {
        await api.delete(`/posts/${id}`);
        dispatch({ type: "post/remove", id });
        afterActivity();
      },
      react: async (id, emoji) => {
        const post = await api.put<Post>(`/posts/${id}/reaction`, { emoji });
        dispatch({ type: "posts/upsert", posts: [post] });
      },
      wave: async (user) => {
        try {
          dispatch({ type: "member", id: user.id, patch: await api.post<Member>(`/users/${user.handle}/wave`, {}) });
        } catch (err) {
          refresh().catch(() => undefined); // most likely they are back already
          throw err;
        }
      },
      comment: async (id, text) => {
        const res = await api.post<{ post: Post }>(`/posts/${id}/comments`, { text });
        dispatch({ type: "posts/upsert", posts: [res.post] });
      },
      deleteComment: async (postId, commentId) => {
        await api.delete(`/comments/${commentId}`);
        const post = stateRef.current.posts.find((p) => p.id === postId);
        if (post) dispatch({ type: "posts/upsert", posts: [{ ...post, comments: post.comments.filter((c) => c.id !== commentId) }] });
      },
      loadMessages: async (older = false) => {
        const cursor = stateRef.current.messagesCursor;
        if (older && !cursor) return;
        const res = await api.get<{ items: ChatMessage[]; nextCursor: string | null }>(`/messages${qs({ before: older ? cursor : null })}`);
        dispatch({ type: "messages/set", messages: res.items, cursor: res.nextCursor, older });
      },
      sendMessage: async (text, refs = {}) => {
        const message = await api.post<ChatMessage>("/messages", { text, postId: refs.post, routineId: refs.routine, replyTo: refs.replyTo });
        dispatch({ type: "message/upsert", message });
      },
      reactMessage: async (id, emoji) => {
        const message = await api.put<ChatMessage>(`/messages/${id}/reaction`, { emoji });
        dispatch({ type: "message/update", message });
      },
      deleteMessage: async (id) => {
        await api.delete(`/messages/${id}`);
        dispatch({ type: "message/remove", id });
      },
      saveDraft: (kind, value) => dispatch({ type: "draft/save", kind, value }),
      clearDraft: (kind) => dispatch({ type: "draft/clear", kind }),
      addExercise: async (input) => {
        const res = await api.post<{ exercise: Exercise }>("/exercises", input);
        const library = await api.get<LibraryPayload>("/library");
        dispatch({ type: "library", library });
        return res.exercise;
      },
      addStretch: async (input) => {
        const res = await api.post<{ stretch: Stretch }>("/stretches", input);
        const library = await api.get<LibraryPayload>("/library");
        dispatch({ type: "library", library });
        return res.stretch;
      },
      saveMeal: async (meal) => {
        const body = { name: meal.name, items: meal.items.map(({ name, calories, protein, carbs, fat, amount }) => ({ name, calories, protein: protein ?? null, carbs: carbs ?? null, fat: fat ?? null, amount: amount ?? "" })), shared: meal.shared ?? true };
        const saved = meal.id ? await api.put<SavedMeal>(`/meals/${meal.id}`, body) : await api.post<SavedMeal>("/meals", body);
        dispatch({ type: "meal/upsert", meal: saved });
        return saved;
      },
      deleteMeal: async (id) => {
        await api.delete(`/meals/${id}`);
        dispatch({ type: "meal/remove", id });
      },
      saveRoutine: async ({ id, ...body }) => {
        const routine = id ? await api.put<Routine>(`/routines/${id}`, body) : await api.post<Routine>("/routines", body);
        dispatch({ type: "routine/upsert", routine });
        return routine;
      },
      deleteRoutine: async (id) => {
        await api.delete(`/routines/${id}`);
        dispatch({ type: "routine/remove", id });
      },
      copyRoutine: async (id) => {
        const routine = await api.post<Routine>(`/routines/${id}/copy`);
        dispatch({ type: "routine/upsert", routine });
        return routine;
      },
      addGoal: async (goal) => {
        const res = await api.post<{ goal: Goal; celebrations: Post[] }>("/goals", goal);
        dispatch({ type: "goal/upsert", goal: res.goal });
        dispatch({ type: "posts/upsert", posts: res.celebrations });
        return res.goal;
      },
      updateGoal: async (id, patch) => {
        const res = await api.patch<{ goal: Goal; celebrations: Post[] }>(`/goals/${id}`, patch);
        if (res.goal.archived) dispatch({ type: "goal/remove", id });
        else dispatch({ type: "goal/upsert", goal: res.goal });
        dispatch({ type: "posts/upsert", posts: res.celebrations });
        celebratePosts(res.celebrations);
        return res.goal;
      },
      deleteGoal: async (id) => {
        await api.delete(`/goals/${id}`);
        dispatch({ type: "goal/remove", id });
      },
      checkIn: async (id, done) => {
        const res = await api.post<{ goal: Goal; celebrations: Post[] }>(`/goals/${id}/checkin`, { done });
        dispatch({ type: "goal/upsert", goal: res.goal });
        dispatch({ type: "posts/upsert", posts: res.celebrations });
        celebratePosts(res.celebrations);
        if (res.celebrations.length) afterActivity();
        return res.goal;
      },
      updateMe: async (patch) => {
        const updated = await api.patch<Me>("/me", patch);
        auth.setUser(updated);
        dispatch({ type: "calorieTarget", value: updated.calorieTarget });
        const { notify: _n, appearance: _a, calorieTarget: _c, timezone: _t, mustChangePassword: _m, setupDone: _s, fuel: _f, nutrition: _u, training: _r, privacy, ...pub } = updated;
        dispatch({ type: "users/upsert", user: { ...pub, privacy: { calories: privacy.calories, height: privacy.height } } });
        return updated;
      },
      setUnread: (count) => dispatch({ type: "unread", count }),
      refresh,
    };
  }, [state, me, userById, userByHandle, refresh, auth]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
