import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AtSign, Bell, BellOff, CalendarClock, CheckCheck, Hand, Heart, Megaphone, MessageCircle, Target, Trophy, UserRoundPlus, type LucideIcon } from "lucide-react";
import type { Notification } from "../data/types";
import { useStore } from "../state/store";
import { api, errorMessage } from "../lib/api";
import { TopBar } from "../components/AppShell";
import { Avatar, Button, EmptyState } from "../components/ui";
import { cx, dayLabel, relativeTime, startOfDay } from "../lib/util";
import s from "./Notifications.module.css";

const ICON: Record<Notification["kind"], LucideIcon> = {
  mention: AtSign,
  comment: MessageCircle,
  reaction: Heart,
  wave: Hand,
  join: UserRoundPlus,
  reminder: Bell,
  achievement: Trophy,
  goal: Target,
  plan: CalendarClock,
  announcement: Megaphone,
};

function hrefFor(n: Notification) {
  if (n.postId) return `/post/${n.postId}${n.kind === "comment" || n.kind === "mention" ? "#comments" : ""}`;
  if (n.messageId) return `/chat#message-${n.messageId}`;
  if (n.kind === "plan" || n.kind === "join") return "/calendar";
  if (n.kind === "reminder") return "/log";
  if (n.kind === "goal" || n.kind === "achievement") return "/progress";
  return "/";
}

export default function Notifications() {
  const { userById, setUnread } = useStore();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api
      .get<{ items: Notification[]; unread: number }>("/notifications")
      .then((r) => {
        setItems(r.items);
        setError(null);
        // Opening the list counts as seeing it: clear the badge, keep the dots until next visit.
        if (r.unread > 0) api.post("/notifications/read", {}).then(() => setUnread(0)).catch(() => undefined);
        else setUnread(0);
      })
      .catch((err) => setError(errorMessage(err)));

  useEffect(() => {
    load();
    const onLive = (e: Event) => {
      const n = (e as CustomEvent<Notification>).detail;
      setItems((list) => (list ? [{ ...n, read: false }, ...list.filter((x) => x.id !== n.id)] : list));
      api.post("/notifications/read", { ids: [Number(n.id)] }).then(() => setUnread((c) => Math.max(0, c - 1))).catch(() => undefined);
    };
    window.addEventListener("cavvie:notification", onLive);
    return () => window.removeEventListener("cavvie:notification", onLive);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups: { key: number; label: string; items: Notification[] }[] = [];
  for (const n of items ?? []) {
    const key = startOfDay(n.createdAt);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(n);
    else groups.push({ key, label: dayLabel(n.createdAt), items: [n] });
  }
  const anyUnread = (items ?? []).some((n) => !n.read);

  return (
    <>
      <TopBar
        title="Notifications"
        back
        actions={
          anyUnread && (
            <Button size="sm" variant="ghost" icon={CheckCheck} onClick={() => setItems((l) => l?.map((n) => ({ ...n, read: true })) ?? l)}>
              Mark all read
            </Button>
          )
        }
      />
      <div className={cx("page", s.page)}>
        {error && !items ? (
          <EmptyState icon={BellOff} title="Couldn’t load notifications" action={<Button onClick={load}>Try again</Button>}>
            {error}
          </EmptyState>
        ) : !items ? (
          <p className="muted" role="status">
            Loading…
          </p>
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title="Nothing yet">
            You’ll hear about @mentions, comments and cheers on your posts, plus reminders you turn on in <Link to="/settings">Settings</Link>.
          </EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-label={g.label} className={s.group}>
              <h2 className={s.groupLabel}>{g.label}</h2>
              <ul className={s.list}>
                {g.items.map((n) => {
                  const Icon = ICON[n.kind] ?? Bell;
                  const actor = n.actorId ? userById(n.actorId) : null;
                  return (
                    <li key={n.id}>
                      <Link to={hrefFor(n)} className={cx(s.row, !n.read && s.unread)}>
                        <span className={s.lead}>
                          {actor ? <Avatar user={actor} size={40} /> : <span className={cx(s.iconTile, s[`k-${n.kind}`])}><Icon size={20} aria-hidden /></span>}
                          {actor && (
                            <span className={cx(s.kindBadge, s[`k-${n.kind}`])} aria-hidden>
                              <Icon size={12} strokeWidth={2.5} />
                            </span>
                          )}
                        </span>
                        <span className={s.text}>
                          <span className={s.body}>{actor && <><b>{actor.name}</b> </>}{n.text}</span>
                          <time className={s.time} dateTime={new Date(n.createdAt).toISOString()}>
                            {relativeTime(n.createdAt)}
                          </time>
                        </span>
                        {!n.read && <span className={s.dot} aria-label="New" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}
