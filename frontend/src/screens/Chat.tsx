import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { ArrowDown, AtSign, Paperclip, Repeat, Reply, SendHorizontal, SmilePlus, Trash2, X } from "lucide-react";
import type { ChatMessage, Post, Reaction, Routine } from "../data/types";
import { useStore } from "../state/store";
import { api, errorMessage } from "../lib/api";
import { useToast } from "../components/Toast";
import { Button } from "../components/ui";
import { TopBar } from "../components/AppShell";
import { Sheet } from "../components/Sheet";
import { myReactions, ReactionChoices, ReactionPills, usePopped } from "../components/Reactions";
import { MentionInput, MentionText, type MentionInputHandle } from "../components/Mentions";
import { Avatar, CategoryGlyph, IconButton } from "../components/ui";
import { CATEGORY } from "../lib/categories";
import { mealCalories, workoutTotals } from "../lib/stats";
import { clock, cx, dayLabel, fmt, formatDuration, startOfDay } from "../lib/util";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { isMotionReduced } from "../theme/appearance";
import { spring } from "../motion/tokens";
import s from "./Chat.module.css";

const TYPING_SEND_MS = 3000;
const TYPING_SHOW_MS = 5000;

/** Who else is writing right now. A name leaves when they send, or stop for a few seconds. */
function useTyping(myId: string, lastMessage: ChatMessage | undefined): string[] {
  const [until, setUntil] = useState<Record<string, number>>({});
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id !== myId) setUntil((u) => ({ ...u, [id]: Date.now() + TYPING_SHOW_MS }));
    };
    window.addEventListener("cavvie:typing", on);
    return () => window.removeEventListener("cavvie:typing", on);
  }, [myId]);
  useEffect(() => {
    if (lastMessage) setUntil(({ [lastMessage.userId]: _sent, ...rest }) => rest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage?.id]);
  const next = Math.min(...Object.values(until));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const t = window.setTimeout(() => setUntil((u) => Object.fromEntries(Object.entries(u).filter(([, at]) => at > Date.now()))), Math.max(0, next - Date.now()) + 20);
    return () => window.clearTimeout(t);
  }, [next]);
  return Object.keys(until);
}

export default function Chat() {
  const { state, me, userById, sendMessage, loadMessages, fetchPost } = useStore();
  const toast = useToast();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<string | null>(params.get("attach"));
  const [attachedRoutine, setAttachedRoutine] = useState<string | null>(params.get("routine"));
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [attachSheet, setAttachSheet] = useState(false);
  const [sending, setSending] = useState(false);
  const [asked, setAsked] = useState(false); // whether the group has messages is known only after asking once
  const [loadingOlder, setLoadingOlder] = useState(false);
  const inputRef = useRef<MentionInputHandle>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const keepOffset = useRef<number | null>(null);
  const opened = useRef(Date.now()); // messages after this ease in; history just appears
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      atBottom.current = document.documentElement.scrollHeight - window.innerHeight - window.scrollY < 140;
      if (atBottom.current) setUnseen(0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const mention = params.get("mention");
    if (params.get("attach") || params.get("routine") || mention) {
      if (mention) setText(`@${mention} `);
      setParams({}, { replace: true });
      inputRef.current?.focus();
    }
  }, [params, setParams]);

  // Latest page on open (live updates arrive over the socket after that).
  useEffect(() => {
    loadMessages()
      .then(() => {
        const linked = hash.match(/^#message-(\d+)$/)?.[1]; // from a notification
        if (linked) window.setTimeout(() => void jumpTo(linked));
      })
      .catch(() => undefined)
      .finally(() => setAsked(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const messages = useRef(state.messages);
  messages.current = state.messages;
  const cursor = useRef(state.messagesCursor);
  cursor.current = state.messagesCursor;

  /** Scrolls to a message and marks it for a moment, loading earlier pages if it's further back. */
  const jumpTo = async (id: string) => {
    for (let i = 0; i < 10 && cursor.current && !messages.current.some((x) => x.id === id); i++) {
      keepOffset.current = document.documentElement.scrollHeight - window.scrollY;
      await loadMessages(true).catch(() => undefined);
      await new Promise((done) => window.setTimeout(done, 30)); // let the page render
    }
    const el = document.getElementById(`message-${id}`);
    if (!el) return toast("That message isn’t here anymore.");
    el.scrollIntoView({ block: "center", behavior: isMotionReduced() ? "auto" : "smooth" });
    setFlash(id);
  };
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2200);
    return () => window.clearTimeout(t);
  }, [flash]);

  // A reaction or an opened menu makes the thread taller: stay at the end if that's where you were.
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = thread.current;
    if (!el) return;
    const grown = new ResizeObserver(() => {
      if (atBottom.current && keepOffset.current === null) window.scrollTo({ top: document.documentElement.scrollHeight });
    });
    grown.observe(el);
    return () => grown.disconnect();
  }, []);

  // Posts shared in chat may be older than anything the feed has loaded.
  useEffect(() => {
    const known = new Set(state.posts.map((p) => p.id));
    const missing = [...new Set(state.messages.map((m) => m.postRef).filter((id): id is string => Boolean(id) && !known.has(id!)))];
    for (const id of missing.slice(0, 10)) fetchPost(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.messages]);

  const lastId = state.messages[state.messages.length - 1]?.id;
  useLayoutEffect(() => {
    if (keepOffset.current !== null) {
      // Loaded older messages above: hold the reader's place.
      window.scrollTo({ top: document.documentElement.scrollHeight - keepOffset.current });
      keepOffset.current = null;
      return;
    }
    const newest = state.messages[state.messages.length - 1];
    if (!atBottom.current && newest && newest.userId !== me.id && newest.createdAt > opened.current) {
      // Someone is reading further up: leave their place alone and offer a way down.
      setUnseen((n) => n + 1);
      return;
    }
    // The composer is sticky at the end of the page, so the true bottom is the document end.
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [lastId, state.messages.length]);

  const typing = useTyping(me.id, state.messages[state.messages.length - 1]).map((id) => userById(id).name.split(" ")[0]);
  const typingLine = typing.length === 0 ? "" : typing.length === 1 ? `${typing[0]} is typing…` : typing.length === 2 ? `${typing[0]} and ${typing[1]} are typing…` : "Several people are typing…";
  const toldAt = useRef(0);
  const write = (value: string) => {
    setText(value);
    if (!value.trim() || Date.now() - toldAt.current < TYPING_SEND_MS) return;
    toldAt.current = Date.now();
    api.post("/typing").catch(() => undefined);
  };

  const groups = useMemo(() => {
    const out: { key: number; label: string; items: ChatMessage[] }[] = [];
    for (const m of state.messages) {
      const key = startOfDay(m.createdAt);
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(m);
      else out.push({ key, label: dayLabel(m.createdAt), items: [m] });
    }
    return out;
  }, [state.messages]);

  const quoted = replyTo ? state.messages.find((x) => x.id === replyTo) : undefined; // gone if it was deleted meanwhile

  const send = () => {
    const body = text.trim();
    if ((!body && !attached && !attachedRoutine) || sending) return;
    setSending(true);
    sendMessage(body, { post: attached ?? undefined, routine: attachedRoutine ?? undefined, replyTo: quoted?.id })
      .then(() => {
        setText("");
        toldAt.current = 0;
        setAttached(null);
        setAttachedRoutine(null);
        setReplyTo(null);
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setSending(false));
  };

  const older = () => {
    setLoadingOlder(true);
    keepOffset.current = document.documentElement.scrollHeight - window.scrollY;
    loadMessages(true)
      .catch((err) => {
        keepOffset.current = null;
        toast(errorMessage(err));
      })
      .finally(() => setLoadingOlder(false));
  };

  const attachedRoutineObj = attachedRoutine ? state.routines.find((r) => r.id === attachedRoutine) : undefined;
  const attachedPost = state.posts.find((p) => p.id === attached);

  return (
    <div className={s.chat}>
      <TopBar title="Group chat" subtitle={`${state.users.length} members · everyone can see this`} />
      <div ref={thread} className={cx("page", s.thread)} role="log" aria-label="Messages" aria-live="polite">
        {state.messagesCursor && (
          <div className={s.older}>
            <Button size="sm" onClick={older} disabled={loadingOlder}>
              {loadingOlder ? "Loading…" : "Load earlier messages"}
            </Button>
          </div>
        )}
        {asked && groups.length === 0 && <p className={s.emptyChat}>No messages yet. Say hi to the group.</p>}
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label} className={s.day}>
            <p className={s.dayLabel}>
              <span>{g.label}</span>
            </p>
            {g.items.map((msg, i) => {
              const prev = g.items[i - 1];
              return (
                <Message
                  key={msg.id}
                  msg={msg}
                  runStart={!prev || prev.userId !== msg.userId || msg.createdAt - prev.createdAt > 10 * 60_000}
                  arriving={msg.createdAt > opened.current}
                  flash={flash === msg.id}
                  onReply={() => {
                    setReplyTo(msg.id);
                    inputRef.current?.focus();
                  }}
                  onJump={jumpTo}
                />
              );
            })}
          </section>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className={s.composer}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) setReplyTo(null);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <AnimatePresence>
          {unseen > 0 && (
            <m.button
              type="button"
              className={s.newMessages}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: isMotionReduced() ? "auto" : "smooth" })}
            >
              <ArrowDown size={16} aria-hidden /> {unseen === 1 ? "1 new message" : `${unseen} new messages`}
            </m.button>
          )}
        </AnimatePresence>
        <div className={s.composerInner}>
          <p className={cx(s.typing, typingLine && s.typingOn)}>
            {typingLine && (
              <span className={s.dots} aria-hidden>
                <i />
                <i />
                <i />
              </span>
            )}
            <span role="status">{typingLine}</span>
          </p>
          <AnimatePresence initial={false}>
            {quoted && (
              <m.div key="reply" className={s.attachment} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.snap}>
                <span className={s.replying}>
                  <Reply size={18} aria-hidden />
                  <span className={s.refText}>
                    <span className={s.refTitle}>Replying to {quoted.userId === me.id ? "yourself" : userById(quoted.userId).name.split(" ")[0]}</span>
                    <span className={s.refMeta}>{quoted.text || "Shared something"}</span>
                  </span>
                </span>
                <IconButton icon={X} label="Stop replying" size={18} onClick={() => setReplyTo(null)} />
              </m.div>
            )}
            {attachedPost && (
              <m.div key="post" className={s.attachment} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.snap}>
                <PostRef post={attachedPost} compact />
                <IconButton icon={X} label="Remove attached post" size={18} onClick={() => setAttached(null)} />
              </m.div>
            )}
            {attachedRoutineObj && (
              <m.div key="routine" className={s.attachment} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.snap}>
                <RoutineRef routine={attachedRoutineObj} compact />
                <IconButton icon={X} label="Remove attached routine" size={18} onClick={() => setAttachedRoutine(null)} />
              </m.div>
            )}
          </AnimatePresence>
          <div className={s.composerRow}>
            <IconButton icon={AtSign} label="Mention someone" onClick={() => inputRef.current?.insert("@")} />
            <IconButton icon={Paperclip} label="Share a post or routine" onClick={() => setAttachSheet(true)} />
            <MentionInput ref={inputRef} value={text} onChange={write} label="Message the group" placeholder="Message the group…" onSubmit={send} placement="above" />
            <IconButton icon={SendHorizontal} label="Send" type="submit" variant={text.trim() || attached || attachedRoutine ? "primary" : "secondary"} disabled={(!text.trim() && !attached && !attachedRoutine) || sending} />
          </div>
        </div>
      </form>

      <Sheet open={attachSheet} onClose={() => setAttachSheet(false)} title="Share in chat" size="tall">
        {state.routines.filter((r) => r.ownerId === me.id).length > 0 && (
          <>
            <h3 className={s.attachHeading}>Your routines</h3>
            <ul className={s.attachList}>
              {state.routines
                .filter((r) => r.ownerId === me.id)
                .map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={s.attachRow}
                      onClick={() => {
                        setAttachedRoutine(r.id);
                        setAttachSheet(false);
                        inputRef.current?.focus();
                      }}
                    >
                      <RoutineRef routine={r} compact asDiv />
                    </button>
                  </li>
                ))}
            </ul>
            <h3 className={s.attachHeading}>Recent posts</h3>
          </>
        )}
        <ul className={s.attachList}>
          {state.posts
            .filter((p) => p.kind !== "milestone" || p.userId === me.id)
            .slice(0, 20)
            .map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={s.attachRow}
                  onClick={() => {
                    setAttached(p.id);
                    setAttachSheet(false);
                    inputRef.current?.focus();
                  }}
                >
                  <PostRef post={p} compact asDiv />
                </button>
              </li>
            ))}
        </ul>
      </Sheet>
    </div>
  );
}

interface MessageProps {
  msg: ChatMessage;
  /** First of a run by the same person: shows who and when. */
  runStart: boolean;
  arriving: boolean;
  flash: boolean;
  onReply: () => void;
  onJump: (id: string) => void;
}

function Message({ msg, runStart, arriving, flash, onReply, onJump }: MessageProps) {
  const { state, me, userById, reactMessage, deleteMessage } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [popped, pop] = usePopped();
  const mine = msg.userId === me.id;
  const u = userById(msg.userId);
  const post = msg.postRef ? state.posts.find((p) => p.id === msg.postRef) : undefined;
  const routine = msg.routineRef ? state.routines.find((r) => r.id === msg.routineRef) : undefined;
  const quote = msg.replyTo;
  const hasReactions = Object.values(msg.reactions).some((list) => list.length > 0);

  const choose = (emoji: Reaction) => {
    reactMessage(msg.id, emoji).catch((err) => toast(errorMessage(err)));
    pop(emoji);
    setOpen(false);
  };

  return (
    <div id={`message-${msg.id}`} className={cx(s.msg, mine && s.mine, runStart && s.runStart, arriving && s.arriving, flash && s.flash)}>
      {!mine && <div className={s.avatarCol}>{runStart && <Avatar user={u} size={32} link />}</div>}
      <div className={s.bubbleCol}>
        {runStart && !mine && (
          <p className={s.sender}>
            <Link to={`/u/${u.handle}`} className="reach">
              {u.name.split(" ")[0]}
            </Link>
            <time className={s.time}>{clock(msg.createdAt)}</time>
          </p>
        )}
        <div className={s.bubbleRow}>
          <div className={s.bubble}>
            {quote &&
              (quote.userId ? (
                <button type="button" className={s.quote} onClick={() => onJump(quote.id)}>
                  <span className={s.quoteWho}>{quote.userId === me.id ? "You" : userById(quote.userId).name.split(" ")[0]}</span>
                  <span className={s.quoteText}>{quote.text || "Shared something"}</span>
                </button>
              ) : (
                <p className={cx(s.quote, s.quoteText)}>A message that was deleted</p>
              ))}
            {post && <PostRef post={post} />}
            {msg.postRef && !post && <p className={s.missingRef}>A post that was deleted</p>}
            {routine && <RoutineRef routine={routine} />}
            {msg.text && (
              <p className={s.text}>
                <MentionText text={msg.text} />
              </p>
            )}
          </div>
          <div className={cx(s.tools, open && s.toolsOpen)}>
            <IconButton icon={SmilePlus} size={18} label={open ? "Close" : "React and more"} aria-expanded={open} onClick={() => setOpen((o) => !o)} />
            <IconButton icon={Reply} size={18} label={`Reply to ${mine ? "yourself" : u.name.split(" ")[0]}`} className={s.quickReply} onClick={onReply} />
          </div>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <m.div
              key="menu"
              className={s.menu}
              role="group"
              aria-label="Message options"
              initial={{ opacity: 0, scale: 0.94, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
              transition={spring.snap}
              onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            >
              <div className={s.menuEmoji}>
                <ReactionChoices mine={myReactions(msg.reactions, me.id)} onChoose={choose} />
              </div>
              <div className={s.menuActions}>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Reply}
                  onClick={() => {
                    setOpen(false);
                    onReply();
                  }}
                >
                  Reply
                </Button>
                {(mine || me.isAdmin) && (
                  <Button size="sm" variant="ghost" icon={Trash2} aria-label={mine ? "Delete your message" : "Delete message (admin)"} onClick={() => deleteMessage(msg.id).catch((err) => toast(errorMessage(err)))}>
                    Delete
                  </Button>
                )}
              </div>
            </m.div>
          )}
        </AnimatePresence>
        {hasReactions && (
          <div className={s.reactions}>
            <ReactionPills reactions={msg.reactions} popped={popped} onChoose={choose} />
          </div>
        )}
        {mine && runStart && <time className={cx(s.time, s.timeMine)}>{clock(msg.createdAt)}</time>}
      </div>
    </div>
  );
}

function postLine(post: Post): string {
  const d = post.data;
  switch (d.type) {
    case "workout": {
      const t = workoutTotals(d);
      return t.isCardio ? `${formatDuration(d.durationMin)}${t.distance ? ` · ${fmt(t.distance, 1)} mi` : ""}` : `${d.exercises.length} exercises · ${fmt(t.volume)} lb`;
    }
    case "stretch":
      return `${d.stretches.length} stretches`;
    case "weight":
      return d.value !== null ? `${fmt(d.value, 1)} lb` : "Weighed in";
    case "meal":
      return d.caloriesHidden ? `${d.items.length} items` : `${fmt(mealCalories(d))} cal · ${d.items.length} items`;
    case "calories":
      return d.consumed !== null && d.target !== null ? `${fmt(d.consumed)} of ${fmt(d.target)} cal` : "Logged their day";
    case "milestone":
      return d.headline;
  }
}

function PostRef({ post, compact, asDiv }: { post: Post; compact?: boolean; asDiv?: boolean }) {
  const { userById } = useStore();
  const u = userById(post.userId);
  const body = (
    <>
      <CategoryGlyph kind={post.kind} size={compact ? 36 : 40} />
      <span className={s.refText}>
        <span className={s.refTitle}>{post.title}</span>
        <span className={s.refMeta}>
          {u.name.split(" ")[0]} · {CATEGORY[post.kind].label} · {postLine(post)}
        </span>
      </span>
    </>
  );
  if (asDiv || compact) return <span className={s.ref}>{body}</span>;
  return (
    <Link to={`/post/${post.id}`} className={cx(s.ref, s.refLink)} aria-label={`Shared post: ${post.title} by ${u.name}`}>
      {body}
    </Link>
  );
}

function RoutineRef({ routine, compact, asDiv }: { routine: Routine; compact?: boolean; asDiv?: boolean }) {
  // Matches PostRef: compact and list rows are plain, the in-thread card links to the routine.
  const { userById, me } = useStore();
  const owner = userById(routine.ownerId);
  const inner = (
    <>
      <span className={s.refIcon} aria-hidden>
        <Repeat size={compact ? 18 : 20} />
      </span>
      <span className={s.refText}>
        <span className={s.refTitle}>{routine.name}</span>
        <span className={s.refMeta}>
          {routine.ownerId === me.id ? "Your routine" : `${owner.name.split(" ")[0]}’s routine`} · {routine.items.length} {routine.items.length === 1 ? "exercise" : "exercises"}
        </span>
      </span>
    </>
  );
  if (asDiv || compact) return <span className={s.ref}>{inner}</span>;
  return (
    <Link to={`/log/workout?routine=${routine.id}`} className={cx(s.ref, s.refLink)} aria-label={`Start ${routine.name}`}>
      {inner}
    </Link>
  );
}
