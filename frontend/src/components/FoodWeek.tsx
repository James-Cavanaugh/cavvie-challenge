import { Link } from "react-router";
import { Salad } from "lucide-react";
import type { FoodDay } from "../data/types";
import { MACROS } from "../lib/nutrition";
import { cx, fmt, plural, weekday } from "../lib/util";
import { useFoodDays } from "../state/queries";
import { useStore } from "../state/store";
import { EmptyState, PrivateNote } from "./ui";
import s from "./FoodWeek.module.css";

/** Seven days of protein, carbs and fat against their targets. Shown to people who track them. */
export function FoodWeek() {
  const { me } = useStore();
  const { data } = useFoodDays();
  const target = me.fuel.macros;
  const days = data?.days ?? [];
  // A day without meals is a day nobody wrote down, not a day of eating nothing.
  const logged = days.filter((d) => d.meals > 0 && d.protein + d.carbs + d.fat > 0);
  // Today isn't over, so it only counts while it is all there is.
  const whole = logged.filter((d) => d !== days.at(-1));
  const counted = whole.length ? whole : logged;
  return (
    <>
      <div className={s.head}>
        <h2 id="food-title" className={s.title}>
          Macros this week
        </h2>
        <PrivateNote />
      </div>
      {!target || !data ? null : logged.length === 0 ? (
        <EmptyState icon={Salad} title="No macros yet" action={<Link to="/log/meal" className="reach">Log a meal</Link>}>
          Pick foods from the library and their protein, carbs and fat fill in on their own.
        </EmptyState>
      ) : (
        <>
          <p className={s.note}>{whole.length ? `Average of ${plural(whole.length, "day")} with meals logged, not counting today.` : "So far today."} The dashed line is your target.</p>
          <div className={s.rows}>
            {MACROS.map((m) => {
              const average = Math.round(counted.reduce((n, d) => n + d[m.key], 0) / counted.length);
              const top = Math.max(target[m.key], ...days.map((d) => d[m.key]), 1);
              return (
                <figure key={m.key} className={s.macro} style={{ ["--c" as string]: `var(--macro-${m.key})` }}>
                  <figcaption>
                    <span className={s.label}>{m.label}</span>
                    <span className={s.value}>
                      <strong className="num">{fmt(average)}</strong> <span className="num">of {fmt(target[m.key])} g</span>
                    </span>
                  </figcaption>
                  <ol className={s.bars}>
                    <li className={s.line} style={{ bottom: `${(target[m.key] / top) * 100}%` }} aria-hidden />
                    {days.map((d, i) => (
                      <Bar key={d.day} day={d} grams={Math.round(d[m.key])} share={d[m.key] / top} today={i === days.length - 1} label={m.label} />
                    ))}
                  </ol>
                  <div className={s.names} aria-hidden>
                    {days.map((d) => (
                      <span key={d.day}>{weekday(new Date(`${d.day}T12:00:00`).getTime(), "narrow")}</span>
                    ))}
                  </div>
                </figure>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function Bar({ day, grams, share, today, label }: { day: FoodDay; grams: number; share: number; today: boolean; label: string }) {
  const at = new Date(`${day.day}T12:00:00`).getTime();
  return (
    <li className={cx(s.day, today && s.today)} title={day.meals ? `${weekday(at, "long")}: ${grams} g` : undefined}>
      <span className={s.bar} style={{ height: `${share * 100}%` }} aria-hidden />
      <span className="sr-only">
        {weekday(at, "long")}: {day.meals ? `${grams} grams of ${label.toLowerCase()}` : "nothing logged"}
      </span>
    </li>
  );
}
