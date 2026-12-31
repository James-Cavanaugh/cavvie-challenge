import { useState } from "react";
import { useNavigate } from "react-router";
import { Repeat, Trash2 } from "lucide-react";
import type { CalendarPlan } from "../../data/types";
import { useStore } from "../../state/store";
import { deletePlan, savePlan, skipPlan } from "../../state/queries";
import { errorMessage } from "../../lib/api";
import { parseDay } from "../../lib/calendar";
import { Sheet } from "../../components/Sheet";
import { useToast } from "../../components/Toast";
import { Button, Chip, ChipRow, Field, Segmented, Select, TextArea, Toggle } from "../../components/ui";
import { onDay, plural, weekdayIndex } from "../../lib/util";
import { PLAN_KIND } from "./kinds";
import s from "../Calendar.module.css";

/** Server weekdays are Monday = 0 … Sunday = 6. */
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const KINDS = (["workout", "cardio", "stretch", "rest", "other"] as const).map((value) => ({ value, label: PLAN_KIND[value].label }));

// 2024-01-01 was a Monday.
const weekdayName = (i: number) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" });
const shortDay = (day: string) => parseDay(day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export interface PlanDraft {
  plan?: CalendarPlan;
  /** The day it was opened from. */
  day: string;
}

export function PlanSheet({ state, onClose, onSaved }: { state: PlanDraft | null; onClose: () => void; onSaved: (day: string) => void }) {
  return (
    <Sheet open={Boolean(state)} onClose={onClose} title={state?.plan ? "Edit plan" : "Plan a day"} size="tall">
      {state && <PlanForm key={`${state.plan?.id}:${state.day}`} plan={state.plan} day={state.day} onSaved={onSaved} />}
    </Sheet>
  );
}

function PlanForm({ plan, day, onSaved }: { plan?: CalendarPlan; day: string; onSaved: (day: string) => void }) {
  const { state, me } = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const [title, setTitle] = useState(plan?.title ?? "");
  const [kind, setKind] = useState<CalendarPlan["kind"]>(plan?.kind ?? "workout");
  const [startDay, setStart] = useState(plan?.repeat === "weekly" ? day : (plan?.startDay ?? day));
  /** A weekly plan changes for this one day, or from this day on. Earlier weeks stay as they were. */
  const series = plan?.repeat === "weekly";
  const [scope, setScope] = useState<"day" | "later">("day");
  const part = series ? { scope, day } : null;
  const [repeats, setWeekly] = useState(plan?.repeat === "weekly");
  const weekly = repeats && !(series && scope === "day");
  const [weekdays, setWeekdays] = useState<number[]>(plan?.weekdays.length ? plan.weekdays : [weekdayIndex(day)]);
  const [until, setUntil] = useState(plan?.untilDay ?? "");
  const [routineId, setRoutineId] = useState(plan?.routineId ?? "");
  const [startTime, setStartTime] = useState(plan?.startTime ?? "");
  const [notes, setNotes] = useState(plan?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const routines = state.routines.filter((r) => r.ownerId === me.id);
  const routine = routines.find((r) => r.id === routineId);
  const name = title.trim() || routine?.name || (kind === "rest" ? "Rest day" : "");

  const submit = () => {
    setTouched(true);
    if (!name || !startDay) return;
    setBusy(true);
    const body: Parameters<typeof savePlan>[0] = {
      title: name,
      kind,
      startDay,
      repeat: weekly ? "weekly" : "none",
      weekdays: weekly ? [...weekdays].sort() : [],
      untilDay: weekly && until ? until : null,
      routineId: kind === "workout" && routineId ? routineId : null,
      startTime: kind !== "rest" && startTime ? startTime : null,
      // Exercises picked in the logger stay with the plan until a different routine takes over.
      items: kind === "workout" && routineId === (plan?.routineId ?? "") ? plan?.items : null,
      notes: notes.trim(),
    };
    savePlan(body, plan?.id, part)
      .then(() => {
        toast(plan ? "Plan updated" : weekly ? "Added to your calendar every week" : "Added to your calendar");
        onSaved(startDay);
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  const remove = () => {
    if (!plan) return;
    setBusy(true);
    deletePlan(plan.id, part)
      .then(() => {
        if (part?.scope === "day") toast(`${plan.title} is off for ${onDay(day)}`, { label: "Undo", run: () => void skipPlan(plan.id, day, false).catch((err) => toast(errorMessage(err))) });
        else toast("Plan removed");
        onSaved(day);
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <div className={s.planForm}>
      {series && (
        <Segmented<"day" | "later">
          label="Which days to change"
          value={scope}
          onChange={setScope}
          options={[
            { value: "day", label: `Only ${shortDay(day)}` },
            { value: "later", label: "This and later" },
          ]}
        />
      )}
      {plan?.joined && <p className={s.hint}>You’re doing this one together. Change the day or time and it becomes your own plan.</p>}
      <Select label="What kind of day" value={kind} onChange={(e) => setKind(e.target.value as CalendarPlan["kind"])} options={KINDS} />
      {kind === "workout" && (
        routines.length ? (
          <Select
            label="Routine (optional)"
            value={routineId}
            onChange={(e) => setRoutineId(e.target.value)}
            options={[{ value: "", label: "No routine" }, ...routines.map((r) => ({ value: r.id, label: r.name }))]}
            hint="Start it from the calendar in one tap."
          />
        ) : (
          <p className={s.hint}>
            Want the exercises in it too?{" "}
            <button type="button" className={s.inlineLink} onClick={() => navigate("/log/workout")}>
              Build the workout, then schedule it
            </button>
          </p>
        )
      )}
      <Field label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={routine?.name ?? (kind === "rest" ? "Rest day" : "e.g. Leg day, Long run")} maxLength={80} error={touched && !name ? "Give it a name" : undefined} />
      {plan?.items?.length && kind === "workout" ? <p className={s.hint}>{plural(plan.items.length, "exercise")} planned. Open it from the calendar or the log page to change them.</p> : null}
      {!(series && scope === "later") && <Field label={weekly ? "Starting" : "Day"} type="date" value={startDay} onChange={(e) => setStart(e.target.value)} required />}
      {kind !== "rest" && <Field label="Start time (optional)" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} hint={startTime ? "You get a reminder when it’s time." : undefined} />}
      {!(series && scope === "day") && <Toggle icon={Repeat} checked={weekly} onChange={setWeekly} label="Repeat every week" />}
      {weekly && (
        <>
          <ChipRow label="Repeat on">
            {WEEKDAYS.map((i) => (
              <Chip key={i} selected={weekdays.includes(i)} onClick={() => setWeekdays((w) => (w.includes(i) ? (w.length > 1 ? w.filter((x) => x !== i) : w) : [...w, i]))}>
                {weekdayName(i)}
              </Chip>
            ))}
          </ChipRow>
          <Field label="Until (optional)" type="date" value={until} min={startDay} onChange={(e) => setUntil(e.target.value)} />
        </>
      )}
      <TextArea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} />
      <Button variant="primary" size="lg" block onClick={submit} disabled={busy || !startDay}>
        {busy ? "Saving…" : plan ? "Save plan" : "Add to calendar"}
      </Button>
      {plan && (
        <Button variant="danger" icon={Trash2} block onClick={remove} disabled={busy}>
          {!series ? "Remove plan" : scope === "day" ? `Skip ${shortDay(day)}` : "Remove this and later"}
        </Button>
      )}
    </div>
  );
}
