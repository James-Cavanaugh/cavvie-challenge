import { useId } from "react";
import { Link } from "react-router";
import { ChevronDown, Plus } from "lucide-react";
import type { CalendarDay, CalendarPlan, DailyMetric } from "../../data/types";
import { useStore } from "../../state/store";
import { Avatar, Button, CategoryGlyph } from "../../components/ui";
import { DayMetrics } from "../../components/DayMetrics";
import { CATEGORY } from "../../lib/categories";
import { parseDay, worthShowing } from "../../lib/calendar";
import { clock, cx, onDay, fmt, plural } from "../../lib/util";
import { PlanRow, type PlanActions } from "./PlanRow";
import s from "../Calendar.module.css";

interface Props {
  day: string;
  today: string;
  cell?: CalendarDay;
  /** The plans behind the days, on one member's calendar. */
  plans?: CalendarPlan[];
  metric?: DailyMetric;
  mine: boolean;
  group: boolean;
  loading: boolean;
  on: PlanActions;
  onPlan: (day: string) => void;
  statsOpen: boolean;
  onStats: (open: boolean) => void;
  onSaved: () => void;
}

export function DayPanel({ day, today, cell, plans, metric, mine, group, loading, on, onPlan, statsOpen, onStats, onSaved }: Props) {
  const { me, userById } = useStore();
  const posts = cell?.posts ?? [];
  const planned = (cell?.plans ?? []).filter((p) => !group || worthShowing(p, day, me.id, today));
  const nothing = day > today ? (planned.length ? "" : "Nothing planned yet.") : mine ? "Nothing logged this day." : "Nothing shared this day.";
  return (
    <section className={s.dayPanel} aria-labelledby="day-title">
      <div className={s.dayHead}>
        <h2 key={day} id="day-title" className={s.dayTitle}>
          {day === today ? "Today" : parseDay(day).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        </h2>
        {(mine || group) && day >= today && (
          <Button size="sm" variant="ghost" icon={Plus} aria-label={`Plan something for ${onDay(day)}`} onClick={() => onPlan(day)}>
            Add
          </Button>
        )}
      </div>

      {planned.length > 0 && (
        <div className={s.block}>
          <h3 className={s.blockTitle}>Planned</h3>
          <ul key={day} className={cx(s.items, s.swap)}>
            {planned.map((p) => (
              <PlanRow key={p.id} plan={p} day={day} today={today} exercises={plans?.find((x) => x.id === p.id)?.items?.length ?? 0} named={group} on={on} />
            ))}
          </ul>
        </div>
      )}

      {(posts.length > 0 || nothing) && (
        <div className={s.block}>
          {day <= today && <h3 className={s.blockTitle}>Logged</h3>}
          {posts.length ? (
            <ul key={day} className={cx(s.items, s.swap)}>
              {posts.map((p) => (
                <li key={p.id}>
                  <Link to={`/post/${p.id}`} className={s.postItem}>
                    <span className={s.postGlyph}>
                      <CategoryGlyph kind={p.kind} size={36} />
                      {group && <Avatar user={userById(p.userId)} size={18} className={s.postFace} />}
                    </span>
                    <span className={s.itemText}>
                      <span className={s.itemTitle}>{p.title}</span>
                      <span className={s.itemMeta}>
                        {group ? userById(p.userId).name.split(" ")[0] : CATEGORY[p.kind].label} · {clock(p.at)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.none}>{loading && !cell ? "Loading…" : nothing}</p>
          )}
          {mine && day <= today && (
            <Link to={day === today ? "/log" : `/log?day=${day}`} className={`reach ${s.logLink}`}>
              {posts.length ? "Log something else" : "Log something for this day"}
            </Link>
          )}
        </div>
      )}

      {mine && day <= today ? (
        <DayStats key={day} day={day} metric={metric} open={statsOpen} onOpen={onStats} onSaved={onSaved} />
      ) : (
        !group && metric && hasStats(metric) && (
          <div className={s.block}>
            <h3 className={s.blockTitle}>Day stats</h3>
            <p className={s.none}>{describe(metric)}</p>
          </div>
        )
      )}
    </section>
  );
}

const hasStats = (m: DailyMetric) => m.restDay || m.steps !== null || m.sleepHours !== null || m.waterGlasses !== null || m.energy !== null;

function describe(m: DailyMetric): string {
  return [
    m.restDay && "Rest day",
    m.steps !== null && `${fmt(m.steps)} steps`,
    m.sleepHours !== null && `${fmt(m.sleepHours, 1)} h sleep`,
    m.waterGlasses !== null && `${plural(m.waterGlasses, "glass", "glasses")} of water`,
    m.energy !== null && `energy ${m.energy} of 5`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One line until it's opened, so plans and posts come first. */
function DayStats({ day, metric, open, onOpen, onSaved }: { day: string; metric?: DailyMetric; open: boolean; onOpen: (open: boolean) => void; onSaved: () => void }) {
  const id = useId();
  return (
    <div className={s.statsFold}>
      <button type="button" className={s.statsToggle} aria-expanded={open} aria-controls={id} onClick={() => onOpen(!open)}>
        <span className={s.itemText}>
          <span className={s.itemTitle}>Day stats</span>
          <span className={s.itemMeta}>{metric && hasStats(metric) ? describe(metric) : "Steps, sleep, water, energy, or a rest day"}</span>
        </span>
        <ChevronDown size={20} aria-hidden className={cx(s.chevron, open && s.chevronOpen)} />
      </button>
      <div id={id} className={s.statsBody} hidden={!open}>
        {open && <DayMetrics key={metric ? "loaded" : "empty"} day={day} metric={metric} onSaved={onSaved} heading={false} />}
      </div>
    </div>
  );
}
