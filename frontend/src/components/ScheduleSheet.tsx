import { useState } from "react";
import type { CalendarPlan } from "../data/types";
import { errorMessage } from "../lib/api";
import { dayAhead, isoDate, timeOfDay, weekday } from "../lib/util";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { Button, Chip, Field, Toggle } from "./ui";
import s from "./ScheduleSheet.module.css";

export interface Schedule {
  startDay: string;
  startTime: string | null;
  weekly: boolean;
}

/** The next half hour, as "17:30". */
function soon(): string {
  const d = new Date(Date.now() + 30 * 60_000);
  if (d.getDate() !== new Date().getDate()) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${d.getMinutes() < 30 ? "00" : "30"}`;
}

/** Pick a day and a start time for a workout. */
export function ScheduleSheet({ plan, onClose, onSave }: { plan?: CalendarPlan | null; onClose: () => void; onSave: (when: Schedule) => Promise<void> }) {
  const toast = useToast();
  const today = isoDate(new Date());
  const [day, setDay] = useState(plan && plan.startDay >= today ? plan.startDay : today);
  const [time, setTime] = useState(plan ? (plan.startTime ?? "") : soon());
  const [weekly, setWeekly] = useState(plan?.repeat === "weekly");
  const [busy, setBusy] = useState(false);
  const now = new Date();
  const past = !weekly && day === today && time !== "" && time < `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const valid = Boolean(day) && day >= today && !past;
  const days = Array.from({ length: 5 }, (_, i) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));

  return (
    <Sheet open onClose={onClose} title={plan ? "Change when it starts" : "Schedule this workout"}>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          onSave({ startDay: day, startTime: time || null, weekly })
            .catch((err) => toast(errorMessage(err)))
            .finally(() => setBusy(false));
        }}
      >
        <div className={s.days} role="group" aria-label="Day">
          {days.map((d) => (
            <Chip key={d} selected={day === d} onClick={() => setDay(d)}>
              {dayAhead(d)}
            </Chip>
          ))}
        </div>
        <div className={s.pair}>
          <Field label="Day" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} required />
          <Field label="Start time" type="time" value={time} onChange={(e) => setTime(e.target.value)} error={past ? "That time has passed" : undefined} hint={time ? undefined : "Any time that day"} />
        </div>
        <Toggle checked={weekly} onChange={setWeekly} label={day ? `Repeat every ${weekday(new Date(`${day}T12:00:00`).getTime(), "long")}` : "Repeat every week"} />
        <Button variant="primary" size="lg" block type="submit" disabled={!valid || busy}>
          {busy ? "Saving…" : `Schedule for ${day ? dayAhead(day) : "…"}${time ? `, ${timeOfDay(time)}` : ""}`}
        </Button>
        <p className={s.note}>It goes on your calendar{time ? ", and you get a reminder when it’s time" : ""}. Nothing starts until you press Start.</p>
      </form>
    </Sheet>
  );
}
