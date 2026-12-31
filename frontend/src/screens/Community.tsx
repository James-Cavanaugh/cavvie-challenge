import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Check, Flame, MessageCircle, UserRound, Users } from "lucide-react";
import { useStore } from "../state/store";
import { TopBar } from "../components/AppShell";
import type { GroupProgress } from "../data/types";
import { GROUP_LABEL, groupTitle } from "../lib/group";
import { Avatar, ButtonLink, CategoryGlyph, ProgressBar } from "../components/ui";
import { Ticker } from "../motion/Ticker";
import { EASE, spring } from "../motion/tokens";
import { bondsFrom, placeMembers } from "../lib/constellation";
import { DAY, cx, fmt, relativeTime, startOfDay } from "../lib/util";
import s from "./Community.module.css";

/** The group as a constellation. Uses only posts and check-ins the server already shared with this person. */
export default function Community() {
  const { state, me, loadPosts } = useStore();
  const [picked, setPicked] = useState<string>(me.id);
  const [pulse, setPulse] = useState<{ userId: string; n: number } | null>(null);

  useEffect(() => {
    loadPosts({ type: "all", who: null }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const on = (e: Event) => setPulse((p) => ({ userId: (e as CustomEvent<string>).detail, n: (p?.n ?? 0) + 1 }));
    window.addEventListener("cavvie:activity", on);
    return () => window.removeEventListener("cavvie:activity", on);
  }, []);

  const members = useMemo(() => state.users.filter((u) => u.active), [state.users]);
  const spots = useMemo(() => placeMembers(members.map((u) => u.id), me.id), [members, me.id]);
  const bonds = useMemo(() => bondsFrom(state.posts, Date.now() - 7 * DAY).filter((b) => spots.has(b.a) && spots.has(b.b)), [state.posts, spots]);
  const today = startOfDay(Date.now());
  const isIn = (id: string) => Boolean(state.members[id]?.checkedIn) || state.posts.some((p) => p.userId === id && p.kind !== "milestone" && p.createdAt >= today);
  const count = members.filter((u) => isIn(u.id)).length;
  const user = members.find((u) => u.id === picked) ?? members[0];
  const recent = state.posts.filter((p) => p.userId === user?.id).slice(0, 3);
  const streak = state.members[user?.id ?? ""]?.streak ?? 0;

  return (
    <div style={{ ["--page-w" as string]: "1080px" }}>
      <TopBar title="Your group" />
      <div className={cx("page", s.layout)}>
        <section aria-label="Group constellation">
          <p className={s.count}>
            <span className={s.countNumber}>
              <Ticker className="num" value={count} format={(n) => String(Math.round(n))} />
            </span>
            {count === 0 ? "check-ins so far. Today is wide open." : count === members.length ? "checked in. That’s everyone!" : `of ${members.length} checked in today`}
          </p>
          <div className={s.sky}>
          <svg className={s.links} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {bonds.map((b) => {
              const p = spots.get(b.a)!;
              const q = spots.get(b.b)!;
              return <line key={`${b.a}|${b.b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={cx(s.link, (b.a === user?.id || b.b === user?.id) && s.linkOn)} strokeWidth={1 + Math.min(3, b.count * 0.4)} />;
            })}
          </svg>
          <ul>
            {members.map((u, i) => {
              const spot = spots.get(u.id)!;
              const done = isIn(u.id);
              const name = u.id === me.id ? "You" : u.name.split(" ")[0];
              return (
                <li key={u.id} className={s.spot} style={{ left: `${spot.x}%`, top: `${spot.y}%`, ["--i" as string]: i }}>
                  <button type="button" className={cx(s.node, done && s.nodeIn)} aria-pressed={u.id === user?.id} aria-label={`${u.id === me.id ? "You" : u.name}${done ? ", checked in today" : ""}`} onClick={() => setPicked(u.id)}>
                    <span className={s.halo}>
                      {pulse?.userId === u.id && <span key={pulse.n} className={s.wave} />}
                      <Avatar user={u} size={u.id === me.id ? 68 : 54} />
                      {done && (
                        <span className={s.tick}>
                          <Check size={12} strokeWidth={3.5} aria-hidden />
                        </span>
                      )}
                    </span>
                    <span className={s.name}>
                      {name}
                      {u.id === user?.id && <m.span layoutId="picked-member" className={s.underline} transition={spring.settle} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          </div>
          <p className={s.key}>Lines join people who cheered each other this week.</p>
        </section>

        {user && (
          <section className={s.panel} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <m.div key={user.id} className={s.detail} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.22, ease: EASE }}>
                <div className={s.who}>
                  <Avatar user={user} size={56} />
                  <div>
                    <h2 className={s.whoName}>{user.id === me.id ? "You" : user.name}</h2>
                    {streak > 1 ? (
                      <p className={s.streak}>
                        <Flame size={16} aria-hidden />
                        <span>
                          <Ticker className="num" value={streak} format={(n) => String(Math.round(n))} still />-day streak
                        </span>
                      </p>
                    ) : (
                      <p className={s.soft}>{isIn(user.id) ? "Checked in today" : user.focus || "Part of the group"}</p>
                    )}
                  </div>
                </div>
                {recent.length > 0 ? (
                  <ul className={s.recent}>
                    {recent.map((p) => (
                      <li key={p.id}>
                        <Link to={`/post/${p.id}`} className={s.post}>
                          <CategoryGlyph kind={p.kind} size={36} />
                          <span className={s.postText}>
                            <span className={s.postTitle}>{p.data.type === "milestone" ? p.data.headline : p.title}</span>
                            <span className={s.soft}>{relativeTime(p.createdAt)}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={s.soft}>Nothing in the recent feed. Their profile has the full story.</p>
                )}
                <div className={s.actions}>
                  <ButtonLink icon={UserRound} to={user.id === me.id ? "/me" : `/u/${user.handle}`}>
                    Profile
                  </ButtonLink>
                  {user.id !== me.id && (
                    <ButtonLink icon={MessageCircle} to="/chat">
                      Open chat
                    </ButtonLink>
                  )}
                </div>
              </m.div>
            </AnimatePresence>
          </section>
        )}

        {state.group && <Together group={state.group} />}
      </div>
    </div>
  );
}

/** What everyone has done together, and what's next. Totals only: nobody's share, nobody missing. */
function Together({ group }: { group: GroupProgress }) {
  return (
    <section className={s.together} aria-labelledby="together">
      <h2 id="together" className={s.togetherTitle}>
        Together
      </h2>
      <ul className={s.totals}>
        {group.totals.map(({ kind, value, next }) => (
          <li key={kind} className={s.total}>
            <p>
              <Ticker className={cx("num", s.totalValue)} value={Math.floor(value)} format={(n) => fmt(Math.round(n))} />
              <span className={s.totalLabel}>{kind === "weeks" && value === 1 ? "week with everyone in" : GROUP_LABEL[kind]}</span>
            </p>
            <ProgressBar value={value} max={next} label={`${fmt(value)} of ${fmt(next)} ${GROUP_LABEL[kind]}`} />
            <p className={s.soft}>
              {fmt(Math.max(1, Math.ceil(next - value)))} to go until {fmt(next)}
            </p>
          </li>
        ))}
      </ul>
      {group.reached.length > 0 && (
        <ul className={s.reached} aria-label="Milestones reached together">
          {group.reached.slice(0, 3).map((r, i) => (
            <li key={r.id} className={s.milestone} style={{ ["--i" as string]: i }}>
              <span className={s.medal} aria-hidden>
                <Users size={18} />
              </span>
              <span className={s.postText}>
                <span className={s.milestoneName}>{groupTitle(r)}</span>
                <time className={s.soft} dateTime={new Date(r.at).toISOString()}>
                  {new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
