import { useMemo, useState } from "react";
import { Link } from "react-router";
import { CalendarDays, Check, Flame, Plus, Table2, TrendingDown, TrendingUp, Minus as Flat } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { Dashboard, DayActivity, Report as ReportData } from "../data/types";
import { useStore } from "../state/store";
import { useDashboard } from "../state/queries";
import { TopBar } from "../components/AppShell";
import { FoodWeek } from "../components/FoodWeek";
import { Heatmap } from "../components/Heatmap";
import { AchievementGrid, GoalList, NewGoalSheet } from "../components/Goals";
import { Button, Chip, ChipRow, EmptyState, Segmented } from "../components/ui";
import { PanelSkeleton } from "../components/Skeleton";
import { Ticker } from "../motion/Ticker";
import { useReducedMotionPref } from "../theme/appearance";
import { DAY, cx, fmt } from "../lib/util";
import s from "./Progress.module.css";

type Period = "week" | "month";

export default function Progress() {
  const { state, me } = useStore();
  const [period, setPeriod] = useState<Period>("week");
  const [goalSheet, setGoalSheet] = useState(false);
  const { data: dash, error, reload } = useDashboard(me.handle);
  const myGoals = state.goals.filter((g) => g.userId === me.id);
  const myEarned = state.earned.filter((e) => e.userId === me.id);
  const weightGoal = myGoals.find((g) => g.metric === "weight" && !g.done)?.target ?? undefined;

  return (
    <div style={{ ["--page-w" as string]: "1120px" }}>
      <TopBar title="Your progress" />
      <div className={cx("page", s.grid, me.nutrition.macros && s.withFood)}>
        {error && !dash ? (
          <section className={cx(s.panel, s.week)}>
            <EmptyState icon={TrendingUp} title="Couldn’t load your numbers" action={<Button onClick={reload}>Try again</Button>}>
              {error}
            </EmptyState>
          </section>
        ) : !dash ? (
          <>
            <section className={cx(s.panel, s.week)} aria-busy="true">
              <PanelSkeleton height={260} label="Crunching your numbers…" />
            </section>
            <section className={cx(s.panel, s.report)} aria-hidden>
              <PanelSkeleton height={400} />
            </section>
            <section className={cx(s.panel, s.weight)} aria-hidden>
              <PanelSkeleton height={350} />
            </section>
            <section className={cx(s.panel, s.lifts)} aria-hidden>
              <PanelSkeleton height={350} />
            </section>
          </>
        ) : (
          <>
            <section className={s.week} aria-labelledby="week-title">
              <WeekStrip days={dash.heatmap} streak={dash.streak.current} longest={dash.streak.longest} loggedToday={dash.loggedToday} />
            </section>

            <section className={cx(s.panel, s.report)} aria-labelledby="report-title">
              <div className={s.panelHead}>
                <h2 id="report-title" className={s.panelTitle}>
                  {period === "week" ? "Weekly report" : "Monthly report"}
                </h2>
                <div className={s.periodToggle}>
                  <Segmented<Period>
                    label="Report period"
                    value={period}
                    onChange={setPeriod}
                    options={[
                      { value: "week", label: "This week" },
                      { value: "month", label: "This month" },
                    ]}
                  />
                </div>
              </div>
              <Report period={period} cur={period === "week" ? dash.reports.week : dash.reports.month} prev={period === "week" ? dash.reports.lastWeek : dash.reports.lastMonth} />
            </section>

            <section className={cx(s.panel, s.heat)} aria-labelledby="heat-title">
              <div className={s.panelHead}>
                <h2 id="heat-title" className={s.panelTitle}>
                  Showing up
                </h2>
                <Link to="/calendar" className={s.panelLink}>
                  <CalendarDays size={16} aria-hidden /> Calendar
                </Link>
              </div>
              <Heatmap days={dash.heatmap} />
            </section>

            <section className={cx(s.panel, s.weight, s.tintWeight)} aria-labelledby="weight-title">
              <WeightChart points={dash.weight} goal={weightGoal} />
            </section>

            <section className={cx(s.panel, s.lifts, s.tintLifts)} aria-labelledby="lift-title">
              <LiftChart lifts={dash.lifts} />
            </section>
          </>
        )}

        {me.nutrition.macros && (
          <section className={cx(s.panel, s.food)} aria-labelledby="food-title">
            <FoodWeek />
          </section>
        )}

        <section className={cx(s.panel, s.goals)} aria-labelledby="goals-title">
          <div className={s.panelHead}>
            <h2 id="goals-title" className={s.panelTitle}>
              Goals
            </h2>
            <Button size="sm" icon={Plus} onClick={() => setGoalSheet(true)}>
              New goal
            </Button>
          </div>
          <GoalList goals={myGoals} editable emptyText="Set a goal and the group can cheer you on: a weekly workout count, a lift, a weight, or a daily habit." />
        </section>

        <section className={cx(s.panel, s.awards)} aria-labelledby="awards-title">
          <div className={s.panelHead}>
            <h2 id="awards-title" className={s.panelTitle}>
              Achievements
            </h2>
            <span className={cx(s.count, "num")}>
              {myEarned.length} of {state.achievements.length}
            </span>
          </div>
          <AchievementGrid earned={myEarned} showLocked />
        </section>
      </div>
      <NewGoalSheet open={goalSheet} onClose={() => setGoalSheet(false)} />
    </div>
  );
}

/* ---------- Week strip ---------- */

function WeekStrip({ days, streak, longest, loggedToday }: { days: DayActivity[]; streak: number; longest: number; loggedToday: boolean }) {
  const last7 = days.slice(-7);
  const note =
    streak === 0
      ? "Log anything today to start a streak."
      : !loggedToday
        ? `Log something today to make it ${streak + 1}.`
        : streak >= longest && streak > 2
          ? `${streak} days straight: your longest run yet.`
          : longest > streak
            ? `Your best is ${longest} days. Keep going.`
            : "Nice. See you tomorrow.";
  const recent = weekly(days);
  const active = days.filter((d) => d.count > 0).length;
  // A streak of nothing is no headline. Then the page leads with the days that did count.
  const big = streak > 0 ? streak : active;
  return (
    <>
      <Backdrop values={recent} />
      <div className={s.weekLead}>
        <p className={cx(s.weekNumber, "display")}>
          <Ticker value={big} format={(n) => String(Math.round(n))} />
        </p>
        <div>
          <h2 id="week-title" className={cx(s.weekTitle, "display")}>
            {streak > 0 && <Flame size={26} aria-hidden />}
            {streak > 0 ? "day streak" : active === 1 ? "active day" : "active days"}
          </h2>
          <p className={s.weekNote}>{note}</p>
        </div>
      </div>
      {recent.length > 1 && (
        <p className={s.backdropKey}>
          Activities per week. Best: <span className="num">{Math.max(...recent)}</span>
        </p>
      )}
      <ol className={s.days}>
        {last7.map((d, i) => {
          const date = new Date(d.date + "T12:00");
          const today = i === last7.length - 1;
          const on = d.count > 0;
          return (
            <li key={d.date} style={{ ["--i" as string]: i }} className={cx(s.day, on && s.dayOn, d.rest && !on && s.dayRest, today && s.today)}>
              <span className={s.dayName}>{date.toLocaleDateString(undefined, { weekday: "narrow" })}</span>
              <span className={s.dayDot} aria-hidden>
                {on ? <Check size={16} strokeWidth={3} /> : d.rest ? "R" : null}
              </span>
              <span className="sr-only">
                {date.toLocaleDateString(undefined, { weekday: "long" })}: {on ? `${d.count} activities` : d.rest ? "rest day" : "no activity"}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Activities per seven days, oldest first, counted back from today so the last one is a full week too. */
function weekly(days: DayActivity[]): number[] {
  const out: number[] = [];
  for (let end = days.length; end >= 7; end -= 7) out.unshift(days.slice(end - 7, end).reduce((n, d) => n + d.count, 0));
  return out;
}

/** The weeks as a landscape behind the headline. */
function Backdrop({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const top = Math.max(...values, 1);
  const at = values.map((v, i) => [(i / (values.length - 1)) * 100, 96 - (v / top) * 88]);
  const line = at.map(([x, y], i) => (i === 0 ? `M${x} ${y}` : `C${(at[i - 1][0] + x) / 2} ${at[i - 1][1]} ${(at[i - 1][0] + x) / 2} ${y} ${x} ${y}`)).join("");
  return (
    <svg className={s.backdrop} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d={`${line}V100H0Z`} className={s.backdropFill} />
      <path d={line} className={s.backdropLine} />
    </svg>
  );
}

/* ---------- Report ---------- */

function Report({ period, cur, prev }: { period: Period; cur: ReportData; prev: ReportData }) {
  const span = Math.round((new Date(cur.end + "T12:00").getTime() - new Date(cur.start + "T12:00").getTime()) / DAY) + 1;
  const rows: { label: string; value: number; prev: number; unit?: string; decimals?: number }[] = [
    { label: "Days you showed up", value: cur.activeDays, prev: prev.activeDays, unit: `of ${span}` },
    { label: "Workouts", value: cur.workouts, prev: prev.workouts },
    { label: "Workout time", value: cur.workoutMinutes, prev: prev.workoutMinutes, unit: "min" },
    { label: "Weight lifted", value: cur.volume, prev: prev.volume, unit: "lb" },
    { label: "Stretching sessions", value: cur.stretches, prev: prev.stretches },
    { label: "Meals logged", value: cur.meals, prev: prev.meals },
  ];
  if (cur.avgCalories !== null) rows.push({ label: "Avg calories", value: cur.avgCalories, prev: prev.avgCalories ?? cur.avgCalories, unit: "cal" });
  const counted = rows.slice(1, 6).filter((r) => r.label !== "Workout time");
  const best = counted.reduce((a, b) => (b.value - b.prev > a.value - a.prev ? b : a));
  const thisLabel = period === "week" ? "this week" : "this month";
  const weight = cur.weightChange;

  return (
    <div className={s.reportBody}>
      <p className={s.headline}>
        You showed up <strong className="num">{cur.activeDays}</strong> {cur.activeDays === 1 ? "day" : "days"} {thisLabel}
        {weight !== null && weight !== 0 && (
          <>
            {" "}
            and {weight < 0 ? "lost" : "gained"} <strong className="num">{fmt(Math.abs(weight), 1)} lb</strong>
          </>
        )}
        .{best.value > best.prev ? ` Biggest jump: ${best.label.toLowerCase()}.` : cur.activeDays === 0 ? " A fresh start is one log away." : ""}
      </p>
      <table className={s.reportTable}>
        <caption className="sr-only">Compared with last {period}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">This period</th>
            <th scope="col">Change from last {period}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const delta = r.value - r.prev;
            const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Flat;
            return (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="num">
                  <Ticker value={r.value} format={(n) => fmt(n)} /> {r.unit && <span className={s.unit}>{r.unit}</span>}
                </td>
                <td className={cx(s.delta, delta > 0 && s.deltaUp)}>
                  <Icon size={14} aria-hidden />
                  <span className="num">
                    {delta > 0 ? "+" : delta < 0 ? "−" : ""}
                    {fmt(Math.abs(delta))}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={s.reportFoot}>Compared with last {period}.</p>
    </div>
  );
}

/* ---------- Charts ---------- */

function ChartTooltip({ active, payload, unit, label }: TooltipContentProps<number, string> & { unit: string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className={s.tooltip}>
      <span className={s.tooltipDate}>{new Date(label as number).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      <span className={cx(s.tooltipValue, "num")}>
        {fmt(p.value as number, 1)} {unit}
      </span>
    </div>
  );
}

const axisTick = { fill: "var(--ink-muted)", fontSize: 12, fontFamily: "var(--font-num)" };

function DataTable({ rows, unit, valueLabel }: { rows: { ts: number; v: number }[]; unit: string; valueLabel: string }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.dataTable}>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">
              {valueLabel} ({unit})
            </th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.ts}>
              <td>{new Date(r.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td>
              <td className="num">{fmt(r.v, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeightChart({ points, goal }: { points: Dashboard["weight"]; goal?: number }) {
  const reduced = useReducedMotionPref();
  const [range, setRange] = useState<"1m" | "3m" | "all">("3m");
  const [table, setTable] = useState(false);
  if (points.length === 0) {
    return (
      <>
        <div className={s.panelHead}>
          <h2 id="weight-title" className={s.panelTitle}>
            Weight
          </h2>
        </div>
        <EmptyState icon={TrendingDown} title="No weigh-ins yet" action={<Link to="/log/weight">Log your weight</Link>}>
          Your trend line starts with your first weigh-in. It also sets your daily calories.
        </EmptyState>
      </>
    );
  }
  const cutoff = range === "1m" ? Date.now() - 31 * DAY : range === "3m" ? Date.now() - 92 * DAY : 0;
  let data = points.filter((p) => p.t >= cutoff).map((p) => ({ ts: p.t, v: p.value }));
  if (data.length === 0) data = points.slice(-1).map((p) => ({ ts: p.t, v: p.value }));
  const current = points[points.length - 1].value;
  const first = data[0];
  const change = current - first.v;
  const ChangeIcon = change <= 0 ? TrendingDown : TrendingUp;

  return (
    <>
      <div className={s.panelHead}>
        <div>
          <h2 id="weight-title" className={s.panelTitle}>
            Weight
          </h2>
          <p className={s.chartMeta}>
            <Ticker className={cx(s.big, "num")} value={current} format={(n) => fmt(n, 1)} /> lb
            {data.length > 1 && (
              <span className={s.chartDelta}>
                <ChangeIcon size={14} aria-hidden /> <span className="num">{change > 0 ? "+" : change < 0 ? "−" : ""}{fmt(Math.abs(change), 1)} lb</span> since{" "}
                {new Date(first.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </span>
            )}
          </p>
        </div>
        <TableToggle on={table} onToggle={() => setTable((t) => !t)} />
      </div>
      <ChipRow label="Weight range">
        {(["1m", "3m", "all"] as const).map((r) => (
          <Chip key={r} selected={range === r} onClick={() => setRange(r)}>
            {r === "1m" ? "1 month" : r === "3m" ? "3 months" : "All time"}
          </Chip>
        ))}
      </ChipRow>
      {table ? (
        <DataTable rows={data} unit="lb" valueLabel="Weight" />
      ) : (
        <div className={s.chart} role="img" aria-label={`Weight from ${fmt(first.v, 1)} to ${fmt(current, 1)} pounds.${goal ? ` Goal ${fmt(goal, 1)} pounds.` : ""}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                {/* Fades to nothing: the axis doesn't start at zero, so a solid area would exaggerate the change. */}
                <linearGradient id="fade-weight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--cat-weight)" stopOpacity={0.34} />
                  <stop offset="1" stopColor="var(--cat-weight)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="2 4" />
              <XAxis dataKey="ts" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" })} tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis domain={[(min: number) => Math.floor(Math.min(min, goal ?? min) - 2), (max: number) => Math.ceil(Math.max(max, goal ?? max) + 1)]} tick={axisTick} tickLine={false} axisLine={false} width={44} />
              {goal && <ReferenceLine y={goal} stroke="var(--volt-text)" strokeDasharray="4 4" label={{ value: `Goal ${fmt(goal, 1)}`, position: "insideBottomRight", fill: "var(--volt-text)", fontSize: 12, fontWeight: 600 }} />}
              <Tooltip content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} unit="lb" />} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} />
              <Area type="monotone" dataKey="v" stroke="var(--cat-weight)" strokeWidth={3} fill="url(#fade-weight)" dot={data.length < 3 ? { r: 4, fill: "var(--cat-weight)", stroke: "var(--surface)", strokeWidth: 2 } : false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2, fill: "var(--cat-weight)" }} isAnimationActive={!reduced} animationDuration={650} animationEasing="ease-out" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}

type LiftMetric = "heaviest" | "oneRm" | "volume";

function LiftChart({ lifts }: { lifts: Dashboard["lifts"] }) {
  const reduced = useReducedMotionPref();
  const [liftId, setLift] = useState<string | null>(null);
  const [picked, setMetric] = useState<LiftMetric>("heaviest");
  const [table, setTable] = useState(false);
  const lift = lifts.find((l) => l.exerciseId === liftId) ?? lifts[0];
  // On top of bodyweight, a one-rep max or volume from the added weight alone would mean nothing.
  const metric = lift?.added ? "heaviest" : picked;
  const data = useMemo(() => (lift ? lift.points.map((p) => ({ ts: p.t, v: p[metric] })) : []), [lift, metric]);

  if (!lift) {
    return (
      <>
        <div className={s.panelHead}>
          <h2 id="lift-title" className={s.panelTitle}>
            Strength
          </h2>
        </div>
        <EmptyState icon={TrendingUp} title="No lifts yet" action={<Link to="/log/workout">Log a workout</Link>}>
          Log sets with weight and reps and your heaviest lift, estimated max and volume chart here.
        </EmptyState>
      </>
    );
  }
  const best = Math.max(...data.map((d) => d.v));
  const last = data[data.length - 1];
  const isPr = data.length > 1 && last.v === best;
  const label = metric === "heaviest" ? (lift.added ? "Added weight" : "Heaviest weight") : metric === "oneRm" ? "Est. one-rep max" : "Session volume";

  return (
    <>
      <div className={s.panelHead}>
        <div>
          <h2 id="lift-title" className={s.panelTitle}>
            Strength
          </h2>
          <p className={s.chartMeta}>
            <Ticker className={cx(s.big, "num")} value={last.v} format={(n) => `${lift.added ? "+" : ""}${fmt(n)}`} /> lb{lift.added && " added"}
            {isPr && <span className={s.pr}>Personal best</span>}
          </p>
        </div>
        <TableToggle on={table} onToggle={() => setTable((t) => !t)} />
      </div>
      <ChipRow label="Exercise">
        {lifts.map((l) => (
          <Chip key={l.exerciseId} selected={lift.exerciseId === l.exerciseId} onClick={() => setLift(l.exerciseId)}>
            {l.name}
          </Chip>
        ))}
      </ChipRow>
      {!lift.added && <Segmented<LiftMetric>
        label="Metric"
        value={metric}
        onChange={setMetric}
        options={[
          { value: "heaviest", label: "Heaviest" },
          { value: "oneRm", label: "Est. 1RM" },
          { value: "volume", label: "Volume" },
        ]}
      />}
      {table ? (
        <DataTable rows={data} unit="lb" valueLabel={label} />
      ) : (
        <div className={s.chart} role="img" aria-label={`${lift.name} ${label.toLowerCase()} from ${fmt(data[0].v)} to ${fmt(last.v)} pounds over ${data.length} sessions`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                {/* Fades to nothing: the axis doesn't start at zero, so a solid area would exaggerate the change. */}
                <linearGradient id="fade-lift" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--cat-workout)" stopOpacity={0.34} />
                  <stop offset="1" stopColor="var(--cat-workout)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="2 4" />
              <XAxis dataKey="ts" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" })} tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis domain={["auto", "auto"]} tick={axisTick} tickLine={false} axisLine={false} width={metric === "volume" ? 52 : 44} tickFormatter={(v) => (v >= 10000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} unit="lb" />} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} />
              <Area type="monotone" dataKey="v" stroke="var(--cat-workout)" strokeWidth={3} fill="url(#fade-lift)" dot={{ r: 4, fill: "var(--cat-workout)", stroke: "var(--surface)", strokeWidth: 2 }} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={!reduced} animationDuration={650} animationEasing="ease-out" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}

function TableToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={Table2} aria-pressed={on} onClick={onToggle}>
      {on ? "Chart" : "Table"}
    </Button>
  );
}
