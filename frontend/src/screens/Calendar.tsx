import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { useSearchParams } from "react-router";
import { CalendarDays, CalendarPlus, CalendarSync, ChevronLeft, ChevronRight, Columns3, CopyPlus, UsersRound } from "lucide-react";
import type { CalendarDay, CalendarPlan, CalendarWindow, DailyMetric, DayPlan } from "../data/types";
import { useStore } from "../state/store";
import { copyWeek, deletePlan, joinPlan, leavePlan, movePlan, skipPlan, tickPlan, useApi, usePlansVersion } from "../state/queries";
import { api, errorMessage } from "../lib/api";
import { TopBar } from "../components/AppShell";
import { useToast } from "../components/Toast";
import { Avatar, Button, Chip, ChipRow, IconButton, Segmented } from "../components/ui";
import { addDays, addMonths, mondayOf, monthOf, parseDay, range, summarize, withPlan } from "../lib/calendar";
import { onDay, isoDate, plural } from "../lib/util";
import { DayPanel } from "./calendar/DayPanel";
import { MonthGrid, MonthLegend } from "./calendar/MonthGrid";
import { MoveSheet } from "./calendar/MoveSheet";
import type { PlanActions } from "./calendar/PlanRow";
import { PlanSheet, type PlanDraft } from "./calendar/PlanSheet";
import { SummaryBand } from "./calendar/SummaryBand";
import { SyncSheet } from "./calendar/SyncSheet";
import { WeekBoard } from "./calendar/WeekBoard";
import s from "./Calendar.module.css";

type View = "month" | "week";
const EVERYONE = "all";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NONE: Record<string, CalendarDay> = {};

/** "Dec 28 – Jan 3" */
function weekLabel(first: string, last: string) {
  const short = (day: string) => parseDay(day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${short(first)} – ${short(last)}`;
}

/** `?view=week&who=rosa&day=2027-01-31`. Nothing means my own month, today. `who=all` is everyone. */
export default function Calendar() {
  const { me, state, userByHandle } = useStore();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const today = isoDate(new Date());
  const view: View = params.get("view") === "week" ? "week" : "month";
  const group = params.get("who") === EVERYONE;
  const members = state.users.filter((u) => u.active);
  const person = (!group && params.get("who") && userByHandle(params.get("who")!)) || members.find((u) => u.id === me.id)!;
  const mine = !group && person.id === me.id;
  const asked = params.get("day") ?? "";
  const selected = DAY.test(asked) && !Number.isNaN(parseDay(asked).getTime()) ? asked : today;

  const { first, last } = view === "week" ? { first: mondayOf(selected), last: addDays(mondayOf(selected), 6) } : monthOf(selected);
  const list = useMemo(() => range(first, last), [first, last]);
  const span = `from=${first}&to=${last}`;
  const version = usePlansVersion();
  const cal = useApi<CalendarWindow>(group ? `/calendar?${span}` : `/users/${person.handle}/calendar?${span}`, [version, state.posts.length], me.id);
  const metrics = useApi<{ items: DailyMetric[] }>(group ? null : `/users/${person.handle}/metrics?${span}`, [], me.id);

  // A drop or a tick shows at once. The next answer from the server replaces it.
  const [ahead, setAhead] = useState<Record<string, CalendarDay> | null>(null);
  useEffect(() => setAhead(null), [cal.data]);
  const days = ahead ?? cal.data?.days ?? NONE;

  const [planning, setPlanning] = useState<PlanDraft | null>(null);
  const [moving, setMoving] = useState<{ plan: DayPlan; day: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const from = useRef(0); // which side the next month or week slides in from

  const show = (next: { view?: View; who?: string; day?: string }) => {
    const v = next.view ?? view;
    const who = next.who ?? (group ? EVERYONE : person.handle);
    const day = next.day ?? selected;
    setParams({ ...(v === "week" ? { view: v } : {}), ...(who === me.handle ? {} : { who }), ...(day === today ? {} : { day }) }, { replace: true });
  };
  const pick = (day: string) => {
    from.current = day < first ? -1 : day > last ? 1 : 0;
    show({ day });
  };
  /** The next or previous month or week. Coming back to this one lands on today. */
  const go = (by: 1 | -1) => {
    const to = view === "week" ? addDays(first, 7 * by) : addMonths(first, by);
    const end = view === "week" ? addDays(to, 6) : monthOf(to).last;
    from.current = by;
    show({ day: to <= today && today <= end ? today : to });
  };

  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: TouchEvent) => {
      touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!touch.current) return;
      const dx = e.changedTouches[0].clientX - touch.current.x;
      const dy = e.changedTouches[0].clientY - touch.current.y;
      touch.current = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
    },
  };

  /** Shows a change at once, and takes it back if the server says no. */
  const attempt = async <T,>(call: Promise<T>, shown?: Record<string, CalendarDay>): Promise<T | undefined> => {
    if (shown) setAhead(shown);
    try {
      return await call;
    } catch (err) {
      setAhead(null);
      toast(errorMessage(err));
    }
  };
  const move = async (plan: DayPlan, day: string, to: string) => {
    setMoving(null);
    const moved = await attempt(movePlan(plan.id, day, to), withPlan(days, plan.id, day, { to }));
    if (!moved) return;
    // Undoing a move other people were told about would only confuse them more.
    const undo = async () => {
      if (!plan.weekly) return void (await attempt(movePlan(moved.id, to, day)));
      await attempt(deletePlan(moved.id).then(() => skipPlan(plan.id, day, false)));
    };
    toast(`${plan.title} moved to ${onDay(to)}`, plan.going.length ? undefined : { label: "Undo", run: () => void undo() });
  };
  const actions: PlanActions = {
    tick: (plan, day, done) => void attempt(tickPlan(plan.id, day, done), withPlan(days, plan.id, day, { done })),
    move: (plan, day) => setMoving({ plan, day }),
    edit: async (plan, day) => {
      const full = await attempt(api.get<CalendarPlan>(`/plans/${plan.id}`));
      if (full) setPlanning({ plan: full, day });
    },
    join: async (plan, day) => {
      if (await attempt(joinPlan(plan.id, day))) toast(`You’re in. ${plan.title} is on your calendar too.`);
    },
    leave: async (plan, day) => {
      await attempt(leavePlan(plan.id, day).then(() => toast(`${plan.title} is off your calendar`)));
    },
  };
  const repeatWeek = async () => {
    const added = await attempt(copyWeek(addDays(first, -7), first));
    if (!added) return;
    if (!added.items.length) return toast("Nothing to copy. Everything from last week is here already.");
    toast(`${plural(added.items.length, "plan")} copied`, { label: "Undo", run: () => void attempt(Promise.all(added.items.map((p) => deletePlan(p.id)))) });
  };
  const planFor = (day: string) => setPlanning({ day: day < today ? today : day });

  const sum = useMemo(() => summarize(days, list, today, group ? members.length : 1), [days, list, today, group, members.length]);
  const current = first <= today && today <= last;
  const period = view === "week" ? weekLabel(first, last) : parseDay(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const unit = view === "week" ? "week" : "month";
  const busy = cal.loading && !cal.data;

  return (
    <div style={{ ["--page-w" as string]: "1120px" }}>
      <TopBar
        title={group ? "Group calendar" : mine ? "Your calendar" : `${person.name.split(" ")[0]}’s calendar`}
        back
        actions={
          (mine || group) && (
            <>
              <IconButton icon={CalendarSync} label="Use another calendar app" onClick={() => setSyncing(true)} />
              <Button size="sm" icon={CalendarPlus} onClick={() => planFor(selected)}>
                Plan
              </Button>
            </>
          )
        }
      />
      <div className={`page ${s.page}`}>
        <div className={s.toolbar}>
          <ChipRow label="Whose calendar" className={s.people}>
            {[person, ...members]
              .filter((u, i, all) => all.findIndex((x) => x.id === u.id) === i)
              .sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : a.name.localeCompare(b.name)))
              .flatMap((u) => {
                const chip = (
                  <Chip key={u.id} selected={!group && u.id === person.id} leading={<Avatar user={u} size={22} />} onClick={() => show({ who: u.handle })}>
                    {u.id === me.id ? "You" : u.name.split(" ")[0]}
                  </Chip>
                );
                return u.id !== me.id
                  ? [chip]
                  : [
                      chip,
                      <Chip key={EVERYONE} selected={group} icon={UsersRound} onClick={() => show({ who: EVERYONE })}>
                        Everyone
                      </Chip>,
                    ];
              })}
          </ChipRow>
          <Segmented<View>
            label="Month or week"
            value={view}
            onChange={(v) => {
              from.current = 0;
              show({ view: v });
            }}
            options={[
              { value: "month", label: "Month", icon: CalendarDays },
              { value: "week", label: "Week", icon: Columns3 },
            ]}
          />
        </div>

        <div className={view === "month" ? s.layout : undefined}>
          <section className={s.monthPanel} aria-labelledby="period" {...swipe}>
            <div className={s.monthHead}>
              <IconButton icon={ChevronLeft} label={`Previous ${unit}`} onClick={() => go(-1)} />
              <h2 id="period" className={s.monthTitle} aria-live="polite">
                {period}
              </h2>
              {!current && (
                <Button size="sm" variant="ghost" className={s.todayButton} onClick={() => pick(today)}>
                  Today
                </Button>
              )}
              <IconButton icon={ChevronRight} label={`Next ${unit}`} onClick={() => go(1)} />
            </div>
            {cal.error ? <p className={s.error}>{cal.error}</p> : !busy && <SummaryBand key={`${first}:${view}:${group || person.id}`} sum={sum} members={group ? members.length : 1} />}
            {view === "month" ? (
              <>
                <MonthGrid days={days} month={first} selected={selected} today={today} group={group} busy={cal.loading} from={from.current} onSelect={pick} />
                <MonthLegend days={days} group={group} />
              </>
            ) : (
              <>
                <WeekBoard
                  days={days}
                  list={list}
                  today={today}
                  group={group}
                  editable={mine || group}
                  busy={cal.loading}
                  from={from.current}
                  on={actions}
                  onDrop={move}
                  onPlan={planFor}
                  onOpenDay={(day) => {
                    from.current = 0;
                    show({ view: "month", day });
                  }}
                />
                {mine && last >= today && (
                  <Button icon={CopyPlus} className={s.copyWeek} onClick={() => void repeatWeek()}>
                    Copy last week’s plans
                  </Button>
                )}
              </>
            )}
          </section>

          {view === "month" && (
            <DayPanel
              day={selected}
              today={today}
              cell={days[selected]}
              plans={cal.data?.plans}
              metric={metrics.data?.items.find((x) => x.day === selected)}
              mine={mine}
              group={group}
              loading={cal.loading}
              on={actions}
              onPlan={planFor}
              statsOpen={statsOpen}
              onStats={setStatsOpen}
              onSaved={() => {
                cal.reload();
                metrics.reload();
              }}
            />
          )}
        </div>
      </div>
      <PlanSheet
        state={planning}
        onClose={() => setPlanning(null)}
        onSaved={(day) => {
          setPlanning(null);
          pick(day);
        }}
      />
      <MoveSheet moving={moving} today={today} onClose={() => setMoving(null)} onMove={move} />
      <SyncSheet open={syncing} onClose={() => setSyncing(false)} />
    </div>
  );
}
