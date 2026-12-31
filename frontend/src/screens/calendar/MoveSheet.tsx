import { useState } from "react";
import type { DayPlan } from "../../data/types";
import { Sheet } from "../../components/Sheet";
import { Button, Chip, Field } from "../../components/ui";
import { addDays } from "../../lib/calendar";
import { dayAhead, onDay } from "../../lib/util";
import s from "../Calendar.module.css";

/** Pick another day for one day of a plan. */
export function MoveSheet({ moving, today, onClose, onMove }: { moving: { plan: DayPlan; day: string } | null; today: string; onClose: () => void; onMove: (plan: DayPlan, day: string, to: string) => void }) {
  return (
    <Sheet open={Boolean(moving)} onClose={onClose} title={moving ? `Move ${moving.plan.title}` : "Move"}>
      {moving && <MoveForm key={`${moving.plan.id}:${moving.day}`} {...moving} today={today} onMove={onMove} />}
    </Sheet>
  );
}

function MoveForm({ plan, day, today, onMove }: { plan: DayPlan; day: string; today: string; onMove: (plan: DayPlan, day: string, to: string) => void }) {
  const [other, setOther] = useState("");
  const days = Array.from({ length: 8 }, (_, i) => addDays(today, i)).filter((d) => d !== day).slice(0, 7);
  return (
    <div className={s.planForm}>
      <p className={s.hint}>
        Planned for {onDay(day)}.{plan.weekly ? " Only this one moves. The other weeks stay." : ""}
        {plan.going.length > 0 ? " Whoever joined moves along and gets a notification." : ""}
      </p>
      <div className={s.dayChoices} role="group" aria-label="Move to">
        {days.map((d) => (
          <Chip key={d} onClick={() => onMove(plan, day, d)}>
            {dayAhead(d)}
          </Chip>
        ))}
      </div>
      <form
        className={s.otherDay}
        onSubmit={(e) => {
          e.preventDefault();
          if (other && other !== day) onMove(plan, day, other);
        }}
      >
        <Field label="Another day" type="date" value={other} onChange={(e) => setOther(e.target.value)} />
        <Button type="submit" variant="primary" disabled={!other || other === day}>
          Move
        </Button>
      </form>
    </div>
  );
}
