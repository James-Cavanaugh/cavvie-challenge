import type { ReactNode } from "react";
import { Ticker } from "../../motion/Ticker";
import type { Summary } from "../../lib/calendar";
import { plural } from "../../lib/util";
import s from "../Calendar.module.css";

const whole = (n: number) => String(Math.round(n));

function Stat({ label, value, of }: { label: string; value: number; of?: number }): ReactNode {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="num">
        <Ticker value={value} format={whole} />
        {of !== undefined && <span className={s.of}> of {of}</span>}
      </dd>
    </div>
  );
}

/** What these days add up to. Days still ahead have no score, only plans. */
export function SummaryBand({ sum, members }: { sum: Summary; members: number }) {
  if (sum.past === 0) return <p className={s.aheadNote}>{sum.ahead ? `${plural(sum.ahead, "plan")} so far.` : "Nothing planned here yet."}</p>;
  return (
    <dl className={s.summary}>
      {members > 1 ? (
        <>
          <Stat label="People active" value={sum.people} of={members} />
          <Stat label="Workouts" value={sum.workouts} />
          <Stat label="Active days" value={sum.active} of={sum.past} />
          <Stat label="Everyone in" value={sum.together} />
        </>
      ) : (
        <>
          <Stat label="Active days" value={sum.active} of={sum.past} />
          <Stat label="Workouts" value={sum.workouts} />
          {sum.planned > 0 ? <Stat label="Plans done" value={sum.done} of={sum.planned} /> : <Stat label="Still planned" value={sum.ahead} />}
          <Stat label="Best streak" value={sum.best} />
        </>
      )}
    </dl>
  );
}
