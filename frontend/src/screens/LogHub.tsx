import { useRef, useState } from "react";
import { morph, plainClick } from "../motion/morph";
import { Link, useNavigate, useSearchParams } from "react-router";
import { CalendarClock, CalendarDays, ChevronRight, Dumbbell, Footprints, History, Repeat, Scale, Utensils } from "lucide-react";
import type { Category, DailyMetric, Group, UpcomingPlan } from "../data/types";
import { useStore } from "../state/store";
import { TopBar } from "../components/AppShell";
import { Sheet } from "../components/Sheet";
import { FoodToday } from "../components/FoodToday";
import { useApi, useUpcoming } from "../state/queries";
import { DayMetrics } from "../components/DayMetrics";
import { Button, CategoryGlyph, Segmented } from "../components/ui";
import { CATEGORY, LOG_CATEGORIES } from "../lib/categories";
import { cx, dayAhead, dayLabel, fmt, isoDate, pastDay, plural, relativeTime, timeOfDay } from "../lib/util";
import s from "./LogHub.module.css";

export default function LogHub() {
  const { state, me } = useStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const slide = useRef("");
  const [group, setGroup] = useState<Group>((params.get("group") as Group) ?? "fitness");
  const options = LOG_CATEGORIES.filter((c) => CATEGORY[c].group === group);
  const drafts = (Object.entries(state.drafts) as [Category, { savedAt: number }][]).sort((a, b) => b[1].savedAt - a[1].savedAt);

  const myRoutines = state.routines.filter((r) => r.ownerId === me.id);
  const { weight, weighedAt } = me.fuel;
  const upcoming = useUpcoming().data?.items ?? [];
  const [dayStats, setDayStats] = useState(false);
  const today = isoDate(new Date());
  // Opened from a day on the calendar: everything logged from here is dated then.
  const past = pastDay(params.get("day"));
  const day = past ? isoDate(new Date(past)) : null;
  const dated = (path: string) => (day ? `${path}${path.includes("?") ? "&" : "?"}day=${day}` : path);
  const todayStats = useApi<{ items: DailyMetric[] }>(`/users/${me.handle}/metrics?from=${today}&to=${today}`);

  return (
    <>
      <TopBar title="Log activity" back="/" />
      <div className={`page ${s.page}`}>
        {day && (
          <p className={s.dated} role="status">
            <CalendarDays size={20} aria-hidden />
            <span>
              Logging for <b>{dayLabel(past!)}</b>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setParams(group === "fitness" ? {} : { group }, { replace: true })}>
              Use today
            </Button>
          </p>
        )}
        <Segmented<Group>
          label="What are you logging"
          size="lg"
          value={group}
          onChange={(g) => {
            slide.current = g === "food" ? s.forward : s.back;
            setGroup(g);
            setParams({ ...(g === "fitness" ? {} : { group: g }), ...(day ? { day } : {}) }, { replace: true });
          }}
          options={[
            { value: "fitness", label: "Fitness", icon: Dumbbell },
            { value: "food", label: "Food", icon: Utensils },
          ]}
        />

        <ul key={group} className={cx(s.options, slide.current)} aria-label={group === "fitness" ? "Fitness activities" : "Food entries"}>
          {options.map((c) => {
            const meta = CATEGORY[c];
            return (
              <li key={c}>
                <Link
                  to={dated(`/log/${c}`)}
                  className={s.option}
                  style={{ ["--tint" as string]: CATEGORY[c].color }}
                  onClick={(e) => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    morph({ go: () => navigate(dated(`/log/${c}`)), from: e.currentTarget.querySelector("[data-hub-glyph]"), to: "[data-flow-glyph]", name: "glyph" });
                  }}
                >
                  <span className={s.glyph} data-hub-glyph={c}>
                    <CategoryGlyph kind={c} size={48} />
                  </span>
                  <span className={s.optionText}>
                    <span className={s.optionLabel}>{meta.label}</span>
                    <span className={s.optionBlurb}>{meta.blurb}</span>
                  </span>
                  {state.drafts[c] && <span className={s.draftTag}>Draft</span>}
                  <ChevronRight size={20} className={s.chev} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>

        {group === "food" && !day && <FoodToday />}

        {group === "fitness" && !day && upcoming.length > 0 && (
          <section aria-labelledby="ahead" className={s.section}>
            <h2 id="ahead" className={s.heading}>
              Coming up
            </h2>
            <ul className={s.quick}>
              {upcoming.slice(0, 5).map((p) => (
                <li key={p.planId}>
                  <Link to={planHref(p)} className={s.quickRow}>
                    <CalendarClock size={20} aria-hidden className={s.quickIcon} />
                    <span className={s.quickText}>
                      {p.title}
                      <span className={s.quickMeta}>
                        {dayAhead(p.day)}
                        {p.startTime ? `, ${timeOfDay(p.startTime)}` : ""}
                        {p.exercises ? ` · ${plural(p.exercises, "exercise")}` : ""}
                      </span>
                    </span>
                    <ChevronRight size={18} aria-hidden className={s.chev} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {drafts.length > 0 && (
          <section aria-labelledby="drafts" className={s.section}>
            <h2 id="drafts" className={s.heading}>
              Pick up where you left off
            </h2>
            <ul className={s.quick}>
              {drafts.map(([kind, d]) => (
                <li key={kind}>
                  <Link to={`/log/${kind}`} className={s.quickRow}>
                    <History size={20} aria-hidden className={s.quickIcon} />
                    <span className={s.quickText}>
                      {CATEGORY[kind].label} draft
                      <span className={s.quickMeta}>Saved {relativeTime(d.savedAt)}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden className={s.chev} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="quick" className={s.section}>
          <h2 id="quick" className={s.heading}>
            Quick log
          </h2>
          <ul className={s.quick}>
            {group === "fitness" ? (
              <>
                {myRoutines.slice(0, 3).map((r) => (
                  <li key={r.id}>
                    <Link to={dated(`/log/workout?routine=${r.id}`)} className={s.quickRow}>
                      <Repeat size={20} aria-hidden className={s.quickIcon} />
                      <span className={s.quickText}>
                        {r.name}
                        <span className={s.quickMeta}>{r.exerciseIds.length} exercises · your routine</span>
                      </span>
                      <ChevronRight size={18} aria-hidden className={s.chev} />
                    </Link>
                  </li>
                ))}
                {!day && <li>
                  <button type="button" className={s.quickRow} onClick={() => setDayStats(true)}>
                    <Footprints size={20} aria-hidden className={s.quickIcon} />
                    <span className={s.quickText}>
                      Steps, sleep and water
                      <span className={s.quickMeta}>{todayStats.data?.items[0] ? describeDay(todayStats.data.items[0]) : "Today’s day stats, or mark a rest day"}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden className={s.chev} />
                  </button>
                </li>}
                <li>
                  <Link to={dated("/log/weight")} className={s.quickRow}>
                    <Scale size={20} aria-hidden className={s.quickIcon} />
                    <span className={s.quickText}>
                      Morning weigh-in
                      <span className={s.quickMeta}>{weight && weighedAt ? `Last: ${fmt(weight, 1)} lb, ${relativeTime(weighedAt)}` : "Start your trend line"}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden className={s.chev} />
                  </Link>
                </li>
              </>
            ) : (
              state.savedMeals.length === 0 ? (
                <li className={s.quickEmpty}>Save a meal when you log it and it shows up here for one-tap logging.</li>
              ) : state.savedMeals.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <Link to={dated(`/log/meal?saved=${m.id}`)} className={s.quickRow}>
                    <Utensils size={20} aria-hidden className={s.quickIcon} />
                    <span className={s.quickText}>
                      {m.name}
                      <span className={s.quickMeta}>
                        {fmt(m.items.reduce((n, i) => n + i.calories, 0))} cal · {m.items.length} {m.items.length === 1 ? "item" : "items"}
                      </span>
                    </span>
                    <ChevronRight size={18} aria-hidden className={s.chev} />
                  </Link>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
      <Sheet open={dayStats} onClose={() => setDayStats(false)} title="Today’s stats">
        {dayStats && (
          <DayMetrics
            key={todayStats.data ? "loaded" : "loading"}
            day={today}
            metric={todayStats.data?.items[0]}
            onSaved={() => {
              todayStats.reload();
              setDayStats(false);
            }}
          />
        )}
      </Sheet>
    </>
  );
}

/** Where a plan is carried out. */
function planHref(p: UpcomingPlan): string {
  if (p.kind === "stretch") return `/log/stretch?plan=${p.planId}`;
  return p.kind === "workout" || p.kind === "cardio" ? `/log/workout?plan=${p.planId}` : `/calendar?day=${p.day}`;
}

function describeDay(m: DailyMetric): string {
  const parts: string[] = [];
  if (m.restDay) parts.push("Rest day");
  if (m.steps != null) parts.push(`${fmt(m.steps)} steps`);
  if (m.sleepHours != null) parts.push(`${fmt(m.sleepHours, 1)} h sleep`);
  if (m.waterGlasses != null) parts.push(`${m.waterGlasses} water`);
  return parts.length ? `Today: ${parts.join(" · ")}` : "Today’s day stats, or mark a rest day";
}
