import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Flame, Orbit, Plus, SearchX, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { PostKind, User } from "../data/types";
import { useStore } from "../state/store";
import { HeaderActions, TopBar, Logo } from "../components/AppShell";
import { Away } from "../components/Away";
import { PostCard } from "../components/PostCard";
import { PostSkeletons } from "../components/Skeleton";
import { EASE } from "../motion/tokens";
import { Ticker } from "../motion/Ticker";
import { Avatar, Button, Chip, ChipRow, EmptyState, ProgressBar } from "../components/ui";
import { CATEGORY } from "../lib/categories";
import { cx, dayLabel, fmt, startOfDay } from "../lib/util";
import s from "./Feed.module.css";

const FILTERS: (PostKind | "all")[] = ["all", "workout", "stretch", "weight", "meal", "calories", "milestone"];

/** How many cards reached down to just past the screen when the feed was last left. */
let reach = 6;

export default function Feed() {
  const location = useLocation();
  const navigate = useNavigate();
  const fresh = (location.state as { fresh?: string } | null)?.fresh;
  // The landing plays once: clear it after the animation so Back doesn't replay it.
  useEffect(() => {
    if (!fresh) return;
    const t = window.setTimeout(() => navigate(location.pathname + location.search, { replace: true, state: null }), 2000);
    return () => window.clearTimeout(t);
  }, [fresh, location.pathname, location.search, navigate]);
  const { state, me, userByHandle, loadPosts, hasMorePosts } = useStore();
  const [params, setParams] = useSearchParams();
  const type = (params.get("type") ?? "all") as PostKind | "all";
  const who = params.get("who");
  const person = who ? userByHandle(who) : undefined;
  const filter = useMemo(() => ({ type, who: person?.handle ?? null }), [type, person?.handle]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  // Coming back, the cards down to where you were appear at once and the rest follow without blocking.
  const all = useDeferredValue(true, false);
  useLayoutEffect(
    () => () => {
      // The cards are still in the document here: cleanup runs before they are removed.
      const cards = [...document.querySelectorAll("article[data-post]")];
      reach = Math.max(6, cards.filter((c) => c.getBoundingClientRect().top < window.innerHeight * 1.5).length);
    },
    [],
  );

  const fetchPage = (more: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    loadPosts(filter, more)
      .then(() => setFailed(false))
      .catch(() => setFailed(true))
      .finally(() => {
        busy.current = false;
        setLoading(false);
      });
  };

  // First page whenever the filter changes (cached posts show meanwhile).
  useEffect(() => {
    fetchPage(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  // Infinite scroll: load the next page as the end comes into view.
  const sentinel = useRef<HTMLDivElement>(null);
  const more = hasMorePosts(filter);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && fetchPage(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, more, state.posts.length, all]);

  const setFilter = (key: "type" | "who", value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "all") next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const posts = useMemo(
    () =>
      [...state.posts]
        .filter((p) => type === "all" || p.kind === type)
        .filter((p) => !person || p.userId === person.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.posts, type, person],
  );

  const groups = useMemo(() => {
    const out: { label: string; key: number; items: typeof posts }[] = [];
    for (const p of all ? posts : posts.slice(0, reach)) {
      const key = startOfDay(p.createdAt);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(p);
      else out.push({ key, label: dayLabel(p.createdAt), items: [p] });
    }
    return out;
  }, [posts, all]);

  const today = startOfDay(Date.now());
  const checkedIn = new Set([
    ...Object.entries(state.members).filter(([, m]) => m.checkedIn).map(([id]) => id),
    ...state.posts.filter((p) => p.createdAt >= today && p.kind !== "milestone").map((p) => p.userId),
  ]);
  const members = [state.users.find((u) => u.id === me.id) ?? (me as unknown as User), ...state.users.filter((u) => u.id !== me.id && u.active)];

  return (
    <div style={{ ["--page-w" as string]: "1080px" }}>
      <TopBar
        title="Feed"
        leading={
          <Link to="/" className={s.mobileLogo} aria-label="Cavvie Challenge home">
            <Logo compact />
          </Link>
        }
        actions={<HeaderActions />}
      />
      <div className={cx("page", s.layout)}>
        <TodayHero members={members} checkedIn={checkedIn} picked={person} onPick={(h) => setFilter("who", h)} />

        <div className={s.column}>
          <div className={s.filters}>
            <ChipRow label="Filter by activity type">
              {person && (
                <Chip selected onClick={() => setFilter("who", null)} aria-label={`Showing ${person.name}. Clear person filter`}>
                  {person.id === me.id ? "You" : person.name.split(" ")[0]}
                  <X size={14} strokeWidth={2.5} aria-hidden />
                </Chip>
              )}
              {FILTERS.map((f) => {
                const meta = f === "all" ? null : CATEGORY[f];
                return (
                  <Chip
                    key={f}
                    selected={type === f}
                    icon={meta?.icon}
                    iconColor={meta?.color}
                    onClick={() => setFilter("type", f)}
                  >
                    {meta ? meta.plural : "All"}
                  </Chip>
                );
              })}
            </ChipRow>
          </div>

          {type === "all" && !person && <Away members={members.filter((u) => state.members[u.id]?.away && !checkedIn.has(u.id))} />}

          {groups.length === 0 && loading ? (
            <PostSkeletons />
          ) : groups.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Nothing here yet"
              action={
                <Button onClick={() => setParams({}, { replace: true })} size="sm">
                  Clear filters
                </Button>
              }
            >
              {person
                ? `${person.name.split(" ")[0]} hasn’t posted ${type === "all" ? "anything" : CATEGORY[type].plural.toLowerCase()} yet.`
                : type === "all"
                  ? "No one has posted yet. Log something and you’ll be first."
                  : "No posts match this filter."}
            </EmptyState>
          ) : (
            <div key={`${type}|${who ?? ""}`} className={s.results}>
            {groups.map((g) => (
              <section key={g.key} className={s.day} aria-labelledby={`day-${g.key}`}>
                <h2 id={`day-${g.key}`} className={s.dayLabel}>
                  {g.label}
                </h2>
                <div className={s.posts}>
                  <AnimatePresence initial={false}>
                    {g.items.map((p) => (
                      <m.div
                        key={p.id}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0, overflow: "hidden", transition: { duration: 0.24, ease: EASE } }}
                        transition={{ duration: 0.3, ease: EASE }}
                      >
                        <PostCard post={p} fresh={p.id === fresh} />
                      </m.div>
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            ))}
            </div>
          )}
          {groups.length > 0 && all && (
            <div ref={sentinel} className={s.more}>
              {failed ? (
                <Button size="sm" onClick={() => fetchPage(true)}>
                  Couldn’t load more. Try again
                </Button>
              ) : more ? (
                <span className="muted" role="status">
                  {loading ? "Loading older posts…" : ""}
                </span>
              ) : (
                <span className="muted">You’re all caught up.</span>
              )}
            </div>
          )}
        </div>

        <aside className={s.aside} aria-label="This week">
          <AsideGoals />
          <Link to="/log" className={s.asideCta}>
            <Plus size={20} aria-hidden /> Log something for today
          </Link>
        </aside>
      </div>
    </div>
  );
}

/** The page opens with the group: how many are in today, and everyone's face. Being in lights you up; not yet is just not yet. */
function TodayHero({ members, checkedIn, picked, onPick }: { members: User[]; checkedIn: Set<string>; picked?: User; onPick: (handle: string | null) => void }) {
  const { me, state } = useStore();
  const count = members.filter((u) => checkedIn.has(u.id)).length;
  const mine = state.members[me.id]?.streak ?? 0;
  // You, then whoever is in, then the rest.
  const faces = [...members].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id) || Number(checkedIn.has(b.id)) - Number(checkedIn.has(a.id)));
  return (
    <section className={s.today} aria-labelledby="today">
      <div className={s.todayText}>
        <p className={cx(s.todayCount, "display")} aria-hidden>
          <Ticker value={count} format={(n) => String(Math.round(n))} />
          <span className={s.todayOf}>/{members.length}</span>
        </p>
        <div>
          <h2 id="today" className={cx(s.todayTitle, "display")}>
            <span className="sr-only">
              {count} of {members.length}:{" "}
            </span>
            {count === 0 ? "Who’s first today?" : count === members.length ? "Everyone’s in today" : "In today"}
          </h2>
          <p className={s.todayNote}>
            {mine > 0 ? (
              <>
                You’re on a <strong>{mine}-day</strong> streak.
              </>
            ) : (
              "Log anything today to start a streak."
            )}
          </p>
        </div>
      </div>
      <ul className={s.faces}>
        {faces.map((u) => {
          const active = picked?.id === u.id;
          const done = checkedIn.has(u.id);
          const streak = state.members[u.id]?.streak ?? 0;
          return (
            <li key={u.id}>
              <button
                type="button"
                className={cx(s.face, done && s.faceIn, active && s.faceActive)}
                aria-pressed={active}
                aria-label={`${u.id === me.id ? "You" : u.name}${done ? ", checked in today" : ", not yet today"}${streak > 1 ? `, ${streak}-day streak` : ""}. Show only their posts`}
                onClick={() => onPick(active ? null : u.handle)}
              >
                <Avatar user={u} size={72} ring={done} />
                <span className={s.faceName}>{u.id === me.id ? "You" : u.name.split(" ")[0]}</span>
                <span className={cx(s.streak, "num")} aria-hidden>
                  {streak > 1 && (
                    <>
                      <Flame size={14} />
                      {streak}
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <Link to="/community" className={s.face} aria-label="See the whole group">
            <span className={s.groupLink}>
              <Orbit size={28} aria-hidden />
            </span>
            <span className={s.faceName}>Group</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}

function AsideGoals() {
  const { state, me, userById } = useStore();
  const goals = state.goals
    .filter((g) => g.isPublic && g.userId !== me.id)
    .map((g) => ({ g, pct: g.pct }))
    .filter((x) => x.pct < 1)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4);
  return (
    <section className={s.panel} aria-labelledby="aside-goals">
      <h2 id="aside-goals" className={s.panelTitle}>
        Close to the finish
      </h2>
      <ul className={s.goals}>
        {goals.map(({ g }) => {
          const u = userById(g.userId);
          return (
            <li key={g.id} className={s.goal}>
              <div className={s.goalTop}>
                <span className={s.goalTitle}>
                  <Link to={`/u/${u.handle}`} className={s.goalWho}>
                    {u.name.split(" ")[0]}
                  </Link>{" "}
                  {g.title}
                </span>
                <span className={cx(s.goalPct, "num")}><Ticker value={Math.round(g.pct * 100)} format={(n) => String(Math.round(n))} still />%</span>
              </div>
              <ProgressBar value={g.pct} max={1} label={g.current == null ? `${u.name}: ${g.title}, ${Math.round(g.pct * 100)}%` : `${u.name}: ${g.title}, ${fmt(g.current, 1)} of ${fmt(g.target ?? 0)} ${g.unit}`} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
