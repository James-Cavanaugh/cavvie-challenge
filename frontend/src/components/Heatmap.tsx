import { useMemo, useState } from "react";
import type { DayActivity } from "../data/types";
import { plural } from "../lib/util";
import s from "./Heatmap.module.css";

interface HeatmapProps {
  days: DayActivity[]; // oldest first, ends today
  label?: string;
}

const DOW = ["Mon", "", "Wed", "", "Fri", "", ""];

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Activity calendar: one column per week (Mon–Sun), five intensity steps. */
export function Heatmap({ days, label }: HeatmapProps) {
  const [focus, setFocus] = useState<DayActivity | null>(null);

  const { cells, months, weeks } = useMemo(() => {
    const first = parse(days[0].date);
    const lead = (first.getDay() + 6) % 7; // Monday = 0
    const padded: (DayActivity | null)[] = [...Array(lead).fill(null), ...days];
    const weeks = Math.ceil(padded.length / 7);
    const months: { col: number; label: string }[] = [];
    let last = -1;
    for (let w = 0; w < weeks; w++) {
      const day = padded[w * 7] ?? padded[w * 7 + lead];
      if (!day) continue;
      const m = parse(day.date).getMonth();
      if (m !== last) {
        if (w < weeks - 1) months.push({ col: w, label: parse(day.date).toLocaleDateString(undefined, { month: "short" }) });
        last = m;
      }
    }
    return { cells: padded, months, weeks };
  }, [days]);

  const active = days.filter((d) => d.count > 0).length;
  const span = `${Math.round(days.length / 7)} weeks`;
  const name = label ?? `Activity over the last ${span}`;
  const total = days.reduce((n, d) => n + d.count, 0);

  return (
    <figure className={s.wrap}>
      <div className={s.scroller}>
        <div className={s.grid} style={{ ["--weeks" as string]: weeks }} role="img" aria-label={`${name}: ${plural(active, "active day")}, ${plural(total, "activity", "activities")}`}>
          <div className={s.months} aria-hidden>
            {months.map((m) => (
              <span key={m.col} style={{ gridColumn: m.col + 1 }}>
                {m.label}
              </span>
            ))}
          </div>
          <div className={s.dow} aria-hidden>
            {DOW.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className={s.cells} onPointerLeave={() => setFocus(null)} aria-hidden>
            {cells.map((c, i) =>
              c ? (
                <span
                  key={c.date}
                  className={s.cell}
                  data-level={Math.min(4, c.count)}
                  data-tip={`${parse(c.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}: ${c.count ? plural(c.count, "activity", "activities") : "Rest day"}`}
                  onPointerEnter={() => setFocus(c)}
                  onClick={() => setFocus(c)}
                />
              ) : (
                <span key={`pad-${i}`} />
              ),
            )}
          </div>
        </div>
      </div>
      <figcaption className={s.caption}>
        <span className={s.focus} aria-live="polite">
          {focus
            ? `${parse(focus.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · ${focus.count ? plural(focus.count, "activity", "activities") : "Rest day"}`
            : `${plural(active, "active day")} in the last ${span}`}
        </span>
        <span className={s.legend} aria-hidden>
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={s.cell} data-level={l} />
          ))}
          More
        </span>
      </figcaption>
    </figure>
  );
}
