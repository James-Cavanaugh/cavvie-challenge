import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Bell, CalendarDays, ChartLine, ChevronLeft, CircleUser, House, MessageCircle, Orbit, Plus, Search, ShieldCheck, type LucideIcon } from "lucide-react";
import { StartReminder } from "./StartReminder";
import { useStore } from "../state/store";
import { celebrate } from "../motion/Celebration";
import { ScreenBoundary } from "./ScreenBoundary";
import { Avatar, Button, IconButton } from "./ui";
import { SlidingText } from "./SlidingInput";
import { PREVIEW, storageKey } from "../preview/mode";
import { groupTitle, unseenMilestones } from "../lib/group";
import { IN_LAB } from "../theme/lab";
import { PreviewBar } from "../preview/PreviewBar";
import { cx } from "../lib/util";
import s from "./AppShell.module.css";

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: "/", label: "Feed", icon: House, end: true },
  { to: "/progress", label: "Progress", icon: ChartLine },
  { to: "/chat", label: "Chat", icon: MessageCircle },
  { to: "/me", label: "You", icon: CircleUser },
];

/** Desktop rail only: the phone tab bar keeps five slots and reaches these from headers. */
const RAIL_EXTRA: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/community", label: "Your group", icon: Orbit },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/search", label: "Search", icon: Search },
];

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span key={count} className={s.badge} aria-hidden>
      {count > 9 ? "9+" : count}
    </span>
  );
}

/** Search and notifications, for page headers on phones (the rail has them on desktop). */
export function HeaderActions() {
  const { state } = useStore();
  const navigate = useNavigate();
  const unread = state.unread;
  return (
    <div className={s.headerActions}>
      <IconButton icon={Search} label="Search" onClick={() => navigate("/search")} />
      <span className={s.bellWrap}>
        <IconButton icon={Bell} label={unread ? `Notifications, ${unread} unread` : "Notifications"} onClick={() => navigate("/notifications")} />
        <UnreadBadge count={unread} />
      </span>
    </div>
  );
}

/**
 * Two Cs, for Cavvie Challenge: a big and a small runner on neighbouring lanes, one curled around the
 * other. The same drawing is in public/icon.svg (then run scripts/icons.mjs).
 */
export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className={s.logo}>
      <svg viewBox="0 0 64 64" width="32" height="32" aria-hidden>
        <rect width="64" height="64" rx="16" fill="var(--volt)" />
        <g className={s.runner}>
          <path d="M40.49 13.46A20 20 0 1 0 47.39 45.89" fill="none" stroke="var(--on-volt)" strokeWidth="6.6" strokeLinecap="round" />
          <circle cx="48.76" cy="19.69" r="4.3" fill="var(--on-volt)" />
        </g>
        <g className={s.runner}>
          <path d="M34 22.45A9.6 9.6 0 1 0 38.64 39.77" fill="none" stroke="var(--on-volt)" strokeWidth="6.2" strokeLinecap="round" />
          <circle cx="41.9" cy="28.4" r="3.9" fill="var(--on-volt)" />
        </g>
      </svg>
      {!compact && (
        <span className={s.wordmark}>
          Cavvie <span className={s.wordmarkSub}>Challenge</span>
        </span>
      )}
    </span>
  );
}

/**
 * Marks the current item in a navigation that stays put while the page scrolls. It slides between equal
 * slots in CSS: measured on the page instead, it would jump by the scroll reset that comes with a new
 * page. Left out where nothing is current, so it fades in on arrival and never crosses from an old spot.
 * It leaves on the press, not when the new page is ready: a heavy page can take half a second to draw.
 */
function NavMark({ at, className }: { at: number; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pressed, setPressed] = useState<number | null>(null);
  const shown = at >= 0;
  useEffect(() => setPressed(null), [at]);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    if (!nav) return;
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // opens elsewhere
      const link = (e.target as Element).closest("a");
      const slot = link ? [...nav.querySelectorAll("a")].indexOf(link) : -1;
      if (slot >= 0) setPressed(slot);
    };
    nav.addEventListener("click", onClick);
    return () => nav.removeEventListener("click", onClick);
  }, [shown]);
  return shown ? <span ref={ref} className={className} style={{ ["--at" as string]: pressed ?? at }} aria-hidden /> : null;
}

/** Shared moments. The last check-in of the day counts only live, not when opening the app later. */
function useGroupMoment() {
  const { state, me } = useStore();
  const active = state.users.filter((u) => u.active);
  const everyone = active.length > 1 && active.every((u) => state.members[u.id]?.checkedIn);
  const before = useRef(everyone);
  useEffect(() => {
    if (everyone && !before.current) celebrate({ icon: "group", title: "Everyone checked in today", detail: `All ${active.length} of you showed up.` });
    before.current = everyone;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [everyone]);

  // Milestones the whole group passed, once per person and browser, also if they happened while away.
  const { group } = state;
  useEffect(() => {
    if (!group || IN_LAB) return;
    const key = storageKey(`group-seen:${me.id}`);
    try {
      const saved = localStorage.getItem(key);
      const seen = saved ? (JSON.parse(saved) as string[]) : null;
      const fresh = unseenMilestones(group, seen);
      if (seen && fresh.length === 0) return;
      localStorage.setItem(key, JSON.stringify([...new Set([...(seen ?? []), ...group.reached.map((r) => r.id)])]));
      celebrate(...fresh.map((r) => ({ icon: "group" as const, title: groupTitle(r), detail: "Everyone’s logging got the group here." })));
    } catch {
      /* no storage: skip the moment rather than repeat it on every visit */
    }
  }, [group, me.id]);
}

export function AppShell() {
  const { me, state } = useStore();
  useGroupMoment();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const inFlow = pathname.startsWith("/log");
  const meActive = pathname === "/me" || pathname === `/u/${me.handle}`;
  const isAt = (to: string) => (to === "/" ? pathname === "/" : to === "/me" ? meActive : pathname === to || pathname.startsWith(`${to}/`));

  return (
    <div className={cx(s.shell, inFlow && s.inFlow)}>
      <a href="#main" className={s.skip}>
        Skip to content
      </a>
      <StartReminder />
      <aside className={s.rail} aria-label="Main">
        <NavLink to="/" className={s.railLogo} aria-label="Cavvie Challenge home">
          <Logo />
        </NavLink>
        <nav className={s.railNav}>
          <NavMark className={s.railPill} at={[...NAV, ...RAIL_EXTRA, { to: "/notifications" }, { to: "/admin" }].findIndex(({ to }) => isAt(to))} />
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => cx(s.railItem, (isActive || (to === "/me" && meActive)) && s.railActive)}
            >
              <Icon size={22} aria-hidden />
                  {label}
            </NavLink>
          ))}
          {RAIL_EXTRA.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => cx(s.railItem, isActive && s.railActive)}>
              <Icon size={22} aria-hidden />
                  {label}
            </NavLink>
          ))}
          <NavLink to="/notifications" className={({ isActive }) => cx(s.railItem, isActive && s.railActive)} aria-label={state.unread ? `Notifications, ${state.unread} unread` : undefined}>
            <span className={s.bellWrap}>
                  <Bell size={22} aria-hidden />
                  <UnreadBadge count={state.unread} />
                </span>
                Notifications
          </NavLink>
          {me.isAdmin && (
            <NavLink to="/admin" className={({ isActive }) => cx(s.railItem, isActive && s.railActive)}>
              <ShieldCheck size={22} aria-hidden />
                  Admin
            </NavLink>
          )}
        </nav>
        <Button variant="primary" size="lg" icon={Plus} block onClick={() => navigate("/log")} className={s.railLog}>
          Log activity
        </Button>
        <NavLink to="/me" className={s.railMe}>
          <Avatar user={state.users.find((u) => u.id === me.id) ?? me} size={36} />
          <span className={s.railMeText}>
            <span className={s.railMeName}>{me.name}</span>
            <span className={s.railMeHandle}>@{me.handle}</span>
          </span>
        </NavLink>
      </aside>

      <main id="main" className={s.main}>
        {PREVIEW && !inFlow && <PreviewBar />}
        {/* Screens load on demand; the shell stays put while they arrive, or if one can't. */}
        <ScreenBoundary key={pathname}>
        <Suspense fallback={null}>
          {/* Keyed by path: each page eases in. Exits are instant, so navigation never waits. */}
          <div key={pathname} data-route={pathname} className={s.route}>
            <Outlet />
          </div>
        </Suspense>
        </ScreenBoundary>
      </main>

      {!inFlow && (
        <nav className={s.tabbar} aria-label="Main">
          <NavMark className={s.tabLine} at={[...NAV.slice(0, 2), { to: "/log" }, ...NAV.slice(2)].findIndex(({ to }) => isAt(to))} />
          {NAV.slice(0, 2).map((item) => (
            <Tab key={item.to} {...item} />
          ))}
          <NavLink to="/log" className={s.logTab} aria-label="Log an activity">
            <span className={s.logPill}>
              <Plus size={24} strokeWidth={2.5} aria-hidden />
            </span>
            <span className={s.tabLabel}>Log</span>
          </NavLink>
          {NAV.slice(2).map((item) => (
            <Tab key={item.to} {...item} forceActive={item.to === "/me" && meActive} />
          ))}
        </nav>
      )}
    </div>
  );
}

function Tab({ to, label, icon: Icon, end, forceActive }: { to: string; label: string; icon: LucideIcon; end?: boolean; forceActive?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx(s.tab, (isActive || forceActive) && s.tabActive)}>
      <Icon size={24} aria-hidden />
          <span className={s.tabLabel}>{label}</span>
    </NavLink>
  );
}

interface TopBarProps {
  title: string;
  back?: boolean | string;
  onBack?: () => void;
  actions?: ReactNode;
  leading?: ReactNode;
  subtitle?: ReactNode;
  /** Sits between Back and the title. */
  mark?: ReactNode;
  hideTitleOnDesktop?: boolean;
}

/** Sticky page header. Back goes to history when possible, else to the given path. */
export function TopBar({ title, back, onBack, actions, leading, subtitle, mark }: TopBarProps) {
  const navigate = useNavigate();
  const goBack = () => {
    if (onBack) return onBack();
    if (typeof back === "string") return navigate(back);
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate("/");
  };
  return (
    <header className={s.topbar}>
      <div className={s.topbarInner}>
        {back ? <IconButton icon={ChevronLeft} label="Back" onClick={goBack} size={26} className={s.back} /> : leading}
        {mark}
        <div className={s.titleWrap}>
          <h1 className={s.title}>
            <SlidingText>{title}</SlidingText>
          </h1>
          {subtitle && <p className={s.subtitle}>{subtitle}</p>}
        </div>
        {actions && <div className={s.topActions}>{actions}</div>}
      </div>
    </header>
  );
}
