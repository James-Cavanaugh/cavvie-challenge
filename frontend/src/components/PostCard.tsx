import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Award, Ellipsis, Flame, Lock, Megaphone, MessageCircle, MessageSquare, Pencil, SmilePlus, Repeat, Target, Trash2, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { Post, Reaction } from "../data/types";
import { EXERCISES, STRETCHES, exerciseById, stretchById } from "../data/library";
import { useStore } from "../state/store";
import { errorMessage } from "../lib/api";
import { useToast } from "./Toast";
import { Avatar, Button, CategoryBadge, IconButton } from "./ui";
import { Sheet } from "./Sheet";
import { MentionText } from "./Mentions";
import { PhotoFrame } from "./Photo";
import { PostArt } from "../art/PostArt";
import { bestSet, describeSet, mealCalories, pace, stretchTotalSec, topSet, workoutTotals } from "../lib/stats";
import { cx, fmt, formatDuration, formatSeconds, plural, relativeTime } from "../lib/util";
import { morph, plainClick } from "../motion/morph";
import { EASE, spring } from "../motion/tokens";
import { Comments } from "./Comments";
import { myReactions, ReactionChoices, ReactionPills, usePopped } from "./Reactions";
import { macroLine, sumMacros } from "./Macros";
import { BodyMap } from "./BodyMap";
import s from "./PostCard.module.css";

/** Several badges on one card: their names, and what each was for on request. */
function BadgeStack({ badges, names, open: always }: { badges: { name: string; description: string }[]; names: string; open?: boolean }) {
  const [open, setOpen] = useState(false);
  const shown = always || open;
  return (
    <>
      {shown ? (
        <ul className={s.badges}>
          {badges.map((b) => (
            <li key={b.name}>
              <strong>{b.name}</strong> {b.description}
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.milestoneDetail}>{names}</p>
      )}
      {!always && (
        <button type="button" className={`reach ${s.badgesToggle}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "See what they’re for"}
        </button>
      )}
    </>
  );
}

interface PostCardProps {
  post: Post;
  detail?: boolean;
  /** Just posted by you: the card lands with a one-time ring. */
  fresh?: boolean;
}

export function PostCard({ post, detail, fresh }: PostCardProps) {
  const ref = useRef<HTMLElement>(null);
  // A backdated post lands lower in the feed; bring it into view so the moment is seen.
  useEffect(() => {
    const el = ref.current;
    if (!fresh || !el) return;
    const r = el.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.7) el.scrollIntoView({ block: "center" });
  }, [fresh]);
  const { userById, me, deletePost } = useStore();
  const author = userById(post.userId);
  const navigate = useNavigate();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const closeMenu = () => {
    setMenuOpen(false);
    setConfirmDelete(false);
  };
  const isMine = post.userId === me.id;
  const canDelete = isMine || me.isAdmin;
  const editable = isMine && post.kind !== "milestone";
  // Where a card and its page find each other (motion/morph.ts).
  const mark = detail ? { "data-post-open": post.id } : { "data-post": post.id };

  if (post.data.type === "milestone") {
    const badges = post.data.badges ?? [];
    const stacked = badges.length > 1;
    return (
      <article ref={ref} {...mark} className={cx(s.post, s.milestone, fresh && s.fresh)} aria-labelledby={`${post.id}-title`}>
        <div className={s.milestoneMain}>
          <span className={cx(s.medal, stacked && s.medalStack)} aria-hidden>
            {post.data.variant === "streak" ? <Flame size={34} /> : post.data.variant === "goal" ? <Target size={34} /> : post.data.variant === "pr" ? <Trophy size={34} /> : post.data.variant === "announcement" ? <Megaphone size={34} /> : <Award size={34} />}
          </span>
          <div className={s.milestoneText}>
            <p className={s.milestoneKicker}>
              <Link to={`/u/${author.handle}`} className={s.nameLink}>
                {author.name.split(" ")[0]}
              </Link>{" "}
              {
                {
                  goal: "reached a goal",
                  streak: "is on a streak",
                  pr: "set a personal best",
                  announcement: "posted an announcement",
                  achievement: stacked ? "is on a roll" : "earned an achievement",
                }[post.data.variant]
              }
              <span className={s.dot} aria-hidden>
                ·
              </span>
              <time dateTime={new Date(post.createdAt).toISOString()}>{relativeTime(post.createdAt)}</time>
            </p>
            <h3 id={`${post.id}-title`} className={s.milestoneHeadline}>
              {detail ? post.data.headline : <PostLink post={post}>{post.data.headline}</PostLink>}
            </h3>
            {stacked ? <BadgeStack badges={badges} names={post.data.detail} open={detail} /> : <p className={s.milestoneDetail}>{post.data.detail}</p>}
          </div>
          <Avatar user={author} size={36} link />
        </div>
        <ReactionBar post={post} detail={detail} />
      </article>
    );
  }

  return (
    <article ref={ref} {...mark} className={cx(s.post, fresh && s.fresh)} style={{ ["--tint" as string]: `var(--cat-${post.kind})` }} aria-labelledby={`${post.id}-title`}>
      <header className={s.header}>
        <Avatar user={author} size={40} link />
        <div className={s.headerText}>
          <Link to={`/u/${author.handle}`} className={`reach ${s.author}`}>
            {author.name}
          </Link>
          <p className={s.meta}>
            <CategoryBadge kind={post.kind} size="sm" />
            <time dateTime={new Date(post.createdAt).toISOString()}>{relativeTime(post.createdAt)}</time>
            {post.editedAt && <span className={s.edited}>· edited</span>}
          </p>
        </div>
        <IconButton icon={Ellipsis} label="Post options" onClick={() => setMenuOpen(true)} />
      </header>

      {post.photo && (
        <PhotoFrame className={s.photo} src={post.photo} size={post.photoSize} alt={`Photo from ${author.name.split(" ")[0]}’s ${post.title.toLowerCase()}`} />
      )}

      <div className={s.hero}>
        <div className={s.heroText}>
          <h3 id={`${post.id}-title`} className={s.title}>
            {detail ? post.title : <PostLink post={post}>{post.title}</PostLink>}
          </h3>
          {post.data.type === "workout" && post.data.routineName && post.data.routineName !== post.title && (
            <p className={s.routineNote}>
              <Repeat size={14} aria-hidden /> From the routine {post.data.routineName}
            </p>
          )}
          {post.caption && (
            <p className={s.caption}>
              <MentionText text={post.caption} />
            </p>
          )}
          <PostStats post={post} />
        </div>
        {/* A photo of the food beats a drawing of it. */}
        {!(post.photo && post.kind === "meal") && <PostArt post={post} />}
      </div>

      <PostSummary post={post} detail={detail} />

      <ReactionBar post={post} detail={detail} />

      <Sheet open={menuOpen} onClose={closeMenu} title={confirmDelete ? "Delete this post?" : "Post options"}>
        {confirmDelete ? (
          <div className={s.menu}>
            <p className={s.confirmText}>It disappears from the feed, along with its reactions and comments. This can’t be undone.</p>
            <Button
              icon={Trash2}
              variant="danger"
              block
              onClick={() => {
                closeMenu();
                deletePost(post.id)
                  .then(() => {
                    toast(isMine ? "Post deleted" : "Post removed");
                    if (detail) navigate("/");
                  })
                  .catch((err) => toast(errorMessage(err)));
              }}
            >
              Delete post
            </Button>
            <Button block onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
          </div>
        ) : (
        <div className={s.menu}>
          <Button
            icon={MessageSquare}
            block
            onClick={() => {
              setMenuOpen(false);
              navigate(`/chat?attach=${post.id}`);
            }}
          >
            Share in group chat
          </Button>
          {editable && (
            <Button
              icon={Pencil}
              block
              onClick={() => {
                setMenuOpen(false);
                navigate(`/log/${post.kind}?edit=${post.id}`);
              }}
            >
              Edit post
            </Button>
          )}
          {canDelete && (
            <Button icon={Trash2} variant="danger" block onClick={() => setConfirmDelete(true)}>
              {isMine ? "Delete post…" : "Remove post (admin)…"}
            </Button>
          )}
        </div>
        )}
      </Sheet>
    </article>
  );
}

/* ---------- Stats row ---------- */

/** The first number of a post is its headline, set large. The rest sit under it. */
function Stat({ label, value, unit, note, lead }: { label: string; value: string; unit?: string; note?: ReactNode; lead?: boolean }) {
  return (
    <div className={cx(s.stat, lead && s.lead)}>
      <dt className={s.statLabel}>{label}</dt>
      <dd className={s.statValue}>
        <span className="num">{value}</span>
        {unit && <span className={s.statUnit}>{unit}</span>}
        {note}
      </dd>
    </div>
  );
}

function PostStats({ post }: { post: Post }) {
  const { state, me } = useStore();
  const d = post.data;
  const isMine = post.userId === me.id;
  switch (d.type) {
    case "workout": {
      const t = workoutTotals(d, state.customExercises);
      if (t.isCardio) {
        return (
          <dl className={s.stats}>
            {t.distance > 0 && <Stat lead label="Distance" value={fmt(t.distance, 1)} unit="mi" />}
            <Stat lead={t.distance === 0} label="Time" value={formatDuration(d.durationMin)} />
            {t.distance > 0 ? <Stat label="Pace" value={pace(t.cardioMin, t.distance)} unit="/mi" /> : <Stat label="Exercises" value={String(d.exercises.length)} />}
          </dl>
        );
      }
      const top = topSet(d, state.customExercises);
      return (
        <dl className={s.stats}>
          {top && <Stat lead label={`${top.exercise.name}, best set`} value={top.set.weight ? `${top.exercise.metric === "reps" ? "+" : ""}${fmt(top.set.weight)}` : String(top.set.reps)} unit={top.set.weight ? `lb × ${top.set.reps}` : "reps"} />}
          <Stat lead={!top} label="Time" value={formatDuration(d.durationMin)} />
          {t.volume > 0 && <Stat label="Volume" value={fmt(t.volume)} unit="lb" />}
          <Stat label="Sets" value={String(t.sets)} />
        </dl>
      );
    }
    case "stretch": {
      const total = stretchTotalSec(d, (id) => stretchById(id)?.perSide ?? false);
      return (
        <dl className={s.stats}>
          <Stat lead label="Total time" value={formatSeconds(total)} />
          <Stat label="Stretches" value={String(d.stretches.length)} />
          {d.feel && <Stat label="Feeling" value={d.feel === "loose" ? "Loose" : d.feel === "okay" ? "Okay" : "Tight"} />}
        </dl>
      );
    }
    case "weight": {
      const shown = (d.shareNumber || isMine) && d.value !== null;
      const change = d.change ?? null;
      const Trend = change !== null && change <= 0 ? TrendingDown : TrendingUp;
      return (
        <dl className={s.stats}>
          {shown ? (
            <Stat lead label="Weight" value={fmt(d.value ?? 0, 1)} unit="lb" note={!d.shareNumber ? <Lock size={14} className={s.lock} aria-label="Only you can see this" /> : undefined} />
          ) : (
            <Stat lead label="Weight" value="Private" note={<Lock size={14} className={s.lock} aria-hidden />} />
          )}
          {change !== null && (
            <Stat
              label="Since last"
              value={change === 0 ? "Steady" : shown ? `${change > 0 ? "+" : "−"}${fmt(Math.abs(change), 1)}` : change < 0 ? "Down" : "Up"}
              unit={shown && change !== 0 ? "lb" : undefined}
              note={change === 0 ? undefined : <Trend size={16} className={s.trend} aria-hidden />}
            />
          )}
        </dl>
      );
    }
    case "meal": {
      return (
        <dl className={s.stats}>
          {d.caloriesHidden ? <Stat lead label="Calories" value="Private" /> : <Stat lead label="Calories" value={fmt(mealCalories(d))} unit="cal" />}
          <Stat label="Items" value={String(d.items.length)} />
          {!d.caloriesHidden && macroLine(d.items) && <Stat label="Protein" value={fmt(sumMacros(d.items).protein)} unit="g" />}
          {post.title.toLowerCase() !== d.mealType && <Stat label="Meal" value={d.mealType[0].toUpperCase() + d.mealType.slice(1)} />}
        </dl>
      );
    }
    case "calories": {
      const shown = (d.shareNumber || isMine) && d.consumed !== null && d.target !== null;
      const diff = (d.target ?? 0) - (d.consumed ?? 0);
      return (
        <dl className={s.stats}>
          {shown ? (
            <>
              <Stat lead label="Eaten" value={fmt(d.consumed ?? 0)} unit="cal" note={!d.shareNumber ? <Lock size={14} className={s.lock} aria-label="Only you can see this" /> : undefined} />
              <Stat label="Target" value={fmt(d.target ?? 0)} />
              <Stat label={diff >= 0 ? "Under" : "Over"} value={fmt(Math.abs(diff))} />
            </>
          ) : (
            <Stat lead label="Day" value="Logged" note={<Lock size={14} className={s.lock} aria-label="Numbers are private" />} />
          )}
        </dl>
      );
    }
    default:
      return null;
  }
}

/* ---------- Content summary ---------- */

function PostSummary({ post, detail }: { post: Post; detail?: boolean }) {
  const { state } = useStore();
  const d = post.data;
  if (d.type === "workout") {
    const limit = detail ? d.exercises.length : 3;
    const extra = d.exercises.length - limit;
    return (
      <ul className={s.summary} aria-label="Exercises">
        {d.exercises.slice(0, limit).map((entry) => {
          const ex = exerciseById(entry.exerciseId, state.customExercises) ?? EXERCISES[0];
          const best = bestSet(entry) ?? entry.sets[0];
          const working = entry.sets.filter((x) => x.done && x.kind !== "warmup").length;
          return (
            <li key={entry.id} className={s.summaryRow}>
              {detail && (
                <span className={cx(s.glyph, s.glyphWorkout)}>
                  <BodyMap primary={ex.primary} secondary={ex.secondary} size={22} />
                </span>
              )}
              <span className={s.summaryName}>{ex.name}</span>
              <span className={cx(s.summaryValue, "num")}>
                {detail ? plural(working, "set") + " · " : ""}
                {best && describeSet(best, ex)}
              </span>
              {detail && (
                <span className={s.setList}>
                  {entry.sets.map((set, i) => (
                    <span key={set.id} className={cx("num", set.kind === "warmup" && s.warmup)}>
                      {set.kind === "warmup" ? "W" : i + 1 - entry.sets.filter((x, j) => j < i && x.kind === "warmup").length}: {describeSet(set, ex)}
                    </span>
                  ))}
                </span>
              )}
            </li>
          );
        })}
        {extra > 0 && (
          <li className={s.more}>
            <PostLink post={post}>+{plural(extra, "more exercise")}</PostLink>
          </li>
        )}
      </ul>
    );
  }
  if (d.type === "stretch") {
    const limit = detail ? d.stretches.length : 4;
    return (
      <ul className={s.summary} aria-label="Stretches">
        {d.stretches.slice(0, limit).map((entry) => {
          const st = stretchById(entry.stretchId) ?? STRETCHES[0];
          return (
            <li key={entry.stretchId} className={s.summaryRow}>
              {detail && (
                <span className={cx(s.glyph, s.glyphStretch)}>
                  <BodyMap primary={st.areas} size={22} />
                </span>
              )}
              <span className={s.summaryName}>{st.name}</span>
              <span className={cx(s.summaryValue, "num")}>
                {formatSeconds(entry.holdSec)} × {entry.rounds}
                {st.perSide ? " each side" : ""}
              </span>
            </li>
          );
        })}
        {d.stretches.length > limit && (
          <li className={s.more}>
            <PostLink post={post}>+{plural(d.stretches.length - limit, "more stretch", "more stretches")}</PostLink>
          </li>
        )}
      </ul>
    );
  }
  if (d.type === "meal") {
    const limit = detail ? d.items.length : 3;
    return (
      <ul className={s.summary} aria-label="Foods">
        {d.items.slice(0, limit).map((item) => (
          <li key={item.id} className={s.summaryRow}>
            <span className={s.summaryName}>
              {item.name}
              {item.amount && <span className={s.amount}> · {item.amount}</span>}
            </span>
            {item.calories != null && <span className={cx(s.summaryValue, "num")}>{fmt(item.calories)} cal</span>}
            {detail && macroLine([item]) && <span className={s.setList}>{macroLine([item])}</span>}
          </li>
        ))}
        {d.items.length > limit && (
          <li className={s.more}>
            <PostLink post={post}>+{plural(d.items.length - limit, "more item")}</PostLink>
          </li>
        )}
      </ul>
    );
  }
  return null;
}

/* ---------- Links to the post's own page ---------- */

/** Opens the post, with the card itself growing into the page. */
function PostLink({ post, children }: { post: Post; children: ReactNode }) {
  const navigate = useNavigate();
  const href = `/post/${post.id}`;
  return (
    <Link
      to={href}
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        morph({ go: () => navigate(href), from: e.currentTarget.closest("article"), to: `[data-post-open="${post.id}"]`, name: "post" });
      }}
    >
      {children}
    </Link>
  );
}

/* ---------- Reactions and comments ---------- */

const LATEST = 3;

export function ReactionBar({ post, detail }: { post: Post; detail?: boolean }) {
  const { me, react } = useStore();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [talking, setTalking] = useState(false);
  const [popped, pop] = usePopped();
  // On the document, because Safari doesn't focus a button you click.
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicking(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [picking]);
  const mine = myReactions(post.reactions, me.id);
  const count = post.comments.length;

  const choose = (emoji: Reaction) => {
    react(post.id, emoji).catch((err) => toast(errorMessage(err)));
    pop(emoji); // the picker stays open: you can leave more than one
  };

  return (
    <div className={s.reactions}>
      <div className={s.reactionRow}>
        <ReactionPills reactions={post.reactions} popped={popped} onChoose={choose} />
        <div className={s.actions}>
          <button
            type="button"
            className={cx(s.action, picking && s.actionOpen)}
            aria-expanded={picking}
            aria-label={mine.length ? `Change your reactions (${mine.join(" ")})` : "Add a reaction"}
            onClick={() => setPicking((p) => !p)}
          >
            {mine.length ? <span className={s.myEmoji} aria-hidden>{mine.slice(0, 3).map((e) => <span key={e}>{e}</span>)}</span> : <SmilePlus size={20} aria-hidden />}
            <span className={s.actionLabel}>React</span>
          </button>
          {detail ? (
            <a href="#comment" className={s.action} aria-label="Write a comment">
              <MessageCircle size={20} aria-hidden />
              <span className={cx(s.actionLabel, "num")}>{count || ""}</span>
            </a>
          ) : (
            <button type="button" className={cx(s.action, talking && s.actionOpen)} aria-expanded={talking} aria-label={`${plural(count, "comment")}. ${talking ? "Hide" : "Show"} comments`} onClick={() => setTalking((t) => !t)}>
              <MessageCircle size={20} aria-hidden />
              <span className={cx(s.actionLabel, "num")}>{count || ""}</span>
            </button>
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {picking && (
          <m.div key="picker" className={s.picker} role="group" aria-label="Pick reactions" initial={{ opacity: 0, scale: 0.94, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }} transition={spring.snap}>
            <ReactionChoices mine={mine} onChoose={choose} />
          </m.div>
        )}
        {talking && (
          <m.section
            key="comments"
            className={s.talk}
            aria-label="Comments"
            // Clipped only while it opens and closes: the @ list has to reach outside it.
            initial={{ opacity: 0, height: 0, overflow: "hidden" }}
            animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
            exit={{ opacity: 0, height: 0, overflow: "hidden", transition: { duration: 0.18, ease: EASE } }}
            transition={{ duration: 0.26, ease: EASE }}
          >
            <div className={s.talkInner}>
              {count > LATEST && (
                <p className={s.more}>
                  <PostLink post={post}>See all {plural(count, "comment")}</PostLink>
                </p>
              )}
              <Comments post={post} inputId={`comment-${post.id}`} latest={LATEST} />
            </div>
          </m.section>
        )}
      </AnimatePresence>
    </div>
  );
}
