import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { BookmarkPlus, CalendarClock, Dumbbell, Play, Plus, Repeat, Timer, X } from "lucide-react";
import type { CalendarPlan, ExerciseEntry, Post, RoutineItem, SetEntry, WorkoutData } from "../../data/types";
import { exerciseById } from "../../data/library";
import { errorMessage } from "../../lib/api";
import { EditGate } from "../../components/EditGate";
import { savePlan, useApi } from "../../state/queries";
import { useStore } from "../../state/store";
import { useDraft } from "../../state/useDraft";
import { useToast } from "../../components/Toast";
import { TopBar } from "../../components/AppShell";
import { RestTimerSettings } from "../../components/RestTimerSettings";
import { ScheduleSheet, type Schedule } from "../../components/ScheduleSheet";
import { Sheet } from "../../components/Sheet";
import { CaptionField, FlowSection, FlowShell, PhotoPicker, WhenPicker } from "../../components/Flow";
import { Button, Field, IconButton, Stepper, Toggle } from "../../components/ui";
import { ExerciseBlock, newSet } from "./ExerciseBlock";
import { Ticker } from "../../motion/Ticker";
import { SortableItem } from "./SortableItem";
import { ExercisePicker } from "./ExercisePicker";
import { workoutTotals } from "../../lib/stats";
import { cx, dayAhead, fmt, formatClock, isoDate, pastDay, timeOfDay, uid, weekday, weekdayIndex } from "../../lib/util";
import { AnimatePresence } from "motion/react";
import s from "./Workout.module.css";

/**
 * plan: exercises are picked and nothing runs yet. live: Start was pressed, the clock runs.
 * after: the workout is over and gets written down, or a posted one is edited.
 */
type Phase = "plan" | "live" | "after";

interface WorkoutDraft {
  name: string;
  /** Missing in drafts saved before workouts had to be started. */
  phase?: Phase;
  startedAt: number | null;
  exercises: ExerciseEntry[];
  step: "log" | "finish";
  when: number | null;
  durationMin: number | null;
  caption: string;
  photo: string | null;
  routineId?: string | null;
  planId?: string | null;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** For a workout logged afterwards, until its real length is filled in. */
const USUAL_MIN = 45;

function entryFor(exerciseId: string, sets = 3): ExerciseEntry {
  return { id: uid("ex"), exerciseId, note: "", sets: Array.from({ length: sets }, () => newSet()) };
}

function entriesFromRoutine(items: RoutineItem[]): ExerciseEntry[] {
  return items.map((it) => ({
    id: uid("ex"),
    exerciseId: it.exerciseId,
    note: "",
    sets: Array.from({ length: Math.max(1, it.sets || 3) }, () => ({ ...newSet(), weight: it.weight ?? null, reps: it.reps ?? null })),
  }));
}

/** Exercises as a plan or routine keeps them: how many sets, and the numbers of the last one. */
function toItems(exercises: ExerciseEntry[]): RoutineItem[] {
  return exercises.map((e) => {
    const last = e.sets[e.sets.length - 1];
    return { exerciseId: e.exerciseId, sets: Math.min(20, Math.max(1, e.sets.length)), reps: last?.reps ?? null, weight: last?.weight ?? null };
  });
}

export default function WorkoutLogger() {
  return <EditGate kind="workout">{(post) => <PlanGate edit={post} />}</EditGate>;
}

/** `?plan=<id>` opens a workout from the calendar: wait for it before the form fills itself in. */
function PlanGate({ edit }: { edit: Post | null }) {
  const { state } = useStore();
  const [params] = useSearchParams();
  const id = edit ? null : params.get("plan");
  const { data, error } = useApi<CalendarPlan>(id ? `/plans/${id}` : null);
  // A saved draft wins over the plan, so there's nothing to wait for.
  if ((id && !data && !error) || (!edit && !state.ready)) return <TopBar title="Workout" back />;
  return <WorkoutFlow key={id ?? "none"} edit={edit} plan={data ?? null} />;
}

function WorkoutFlow({ edit, plan }: { edit: Post | null; plan: CalendarPlan | null }) {
  const { state, me, addPost, updatePost, saveRoutine } = useStore();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const past = pastDay(params.get("day"));
  const routine = state.routines.find((r) => r.id === (plan ? plan.routineId : params.get("routine")));
  const editData = edit?.data.type === "workout" ? edit.data : null;

  const draft = useDraft<WorkoutDraft>(
    "workout",
    () =>
      editData && edit
        ? {
            name: editData.name,
            phase: "after",
            startedAt: null,
            exercises: editData.exercises.map((e) => ({ ...e, id: e.id || uid("ex"), sets: e.sets.map((x) => ({ ...x, done: true })) })),
            step: "finish",
            when: edit.createdAt,
            durationMin: editData.durationMin,
            caption: edit.caption ?? "",
            photo: edit.photo ?? null,
          }
        : {
            name: plan?.title ?? routine?.name ?? `${weekday(past ?? Date.now(), "long")} workout`,
            phase: past ? "after" : "plan",
            startedAt: null,
            exercises: plan?.items?.length ? entriesFromRoutine(plan.items) : routine ? entriesFromRoutine(routine.items) : [],
            step: "log",
            when: null,
            durationMin: null,
            caption: "",
            photo: null,
            routineId: routine?.id ?? null,
            planId: plan?.id ?? null,
          },
    !edit,
  );
  const w = draft.value;
  const phase: Phase = w.phase ?? (w.startedAt ? "live" : "plan");
  const set = (patch: Partial<WorkoutDraft>) => draft.update((prev) => ({ ...prev, ...patch }));

  const [sorting, setSorting] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveAsRoutine, setSaveAsRoutine] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [timerSheet, setTimerSheet] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [restEnds, setRestEnds] = useState<number | null>(null);

  useEffect(() => {
    if (phase !== "live") return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (restEnds && now >= restEnds) setRestEnds(null);
  }, [now, restEnds]);

  // Previous sets per exercise: the most recent post of mine that included it.
  const previous = useMemo(() => {
    const map = new Map<string, SetEntry[]>();
    const mine = state.posts.filter((p) => p.userId === me.id && p.data.type === "workout").sort((a, b) => b.createdAt - a.createdAt);
    for (const p of mine) {
      for (const e of (p.data as WorkoutData).exercises) if (!map.has(e.exerciseId)) map.set(e.exerciseId, e.sets);
    }
    return map;
  }, [state.posts, me.id]);

  const data: WorkoutData = { type: "workout", name: w.name, durationMin: 0, exercises: w.exercises };
  const totals = workoutTotals(data, state.customExercises);
  const elapsedSec = phase === "live" && w.startedAt ? Math.max(0, now - w.startedAt) / 1000 : 0;
  const durationMin = w.durationMin ?? (phase === "live" ? Math.max(1, Math.round(elapsedSec / 60)) : USUAL_MIN);
  const plannedSets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
  const doneSets = totals.sets;

  const updateEntry = (entry: ExerciseEntry) => set({ exercises: w.exercises.map((e) => (e.id === entry.id ? entry : e)) });

  const post = async () => {
    const exercises = w.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
      .filter((e) => e.sets.length > 0);
    const name = w.name.trim() || "Workout";
    const payload = {
      kind: "workout" as const,
      title: name,
      caption: w.caption.trim(),
      photo: w.photo,
      createdAt: w.when ?? undefined,
      routineId: w.routineId ?? null,
      planId: w.planId ?? null,
      data: { type: "workout" as const, name, durationMin, exercises },
    };
    setBusy(true);
    try {
      if (edit) {
        await updatePost(edit.id, payload);
        toast("Workout updated");
        navigate(`/post/${edit.id}`, { replace: true });
        return;
      }
      const created = await addPost(payload);
      draft.finish();
      if (saveAsRoutine) {
        await saveRoutine({
          name,
          shared: true,
          items: toItems(exercises),
        }).catch((err) => toast(errorMessage(err)));
      }
      toast(saveAsRoutine ? "Workout posted and saved as a routine" : "Workout posted to the feed");
      navigate("/", { state: { fresh: created.id } });
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const begin = () => {
    set({ phase: "live", startedAt: Date.now() });
    window.scrollTo({ top: 0 });
  };

  const schedule = async ({ startDay, startTime, weekly }: Schedule) => {
    const title = w.name.trim() || "Workout";
    await savePlan(
      {
        title, kind: "workout", startDay, startTime, repeat: weekly ? "weekly" : "none", weekdays: weekly ? [weekdayIndex(startDay)] : [], routineId: w.routineId ?? null, items: toItems(w.exercises),
        notes: plan?.notes ?? "",
      },
      plan?.id,
      // What a weekly plan already did stays on the calendar.
      plan?.repeat === "weekly" ? { scope: "later", day: isoDate(new Date()) } : null,
    );
    draft.finish();
    toast(`${title} is on your calendar: ${dayAhead(startDay)}${startTime ? `, ${timeOfDay(startTime)}` : ""}`);
    navigate("/log", { replace: true });
  };

  const move = (from: number, by: 1 | -1) => {
    if (!w.exercises[from + by]) return;
    const next = [...w.exercises];
    [next[from], next[from + by]] = [next[from + by], next[from]];
    set({ exercises: next });
  };

  if (w.step === "finish") {
    return (
      <FlowShell
        kind="workout"
        step={1}
        title={edit ? "Edit workout" : "Finish workout"}
        onBack={() => set({ step: "log" })}
        action={
          <Button variant="primary" size="lg" onClick={post} disabled={busy}>
            {busy ? "Saving…" : edit ? "Save changes" : "Post workout"}
          </Button>
        }
      >
        <FlowSection>
          <Field label="Workout name" value={w.name} onChange={(e) => set({ name: e.target.value })} />
        </FlowSection>
        <dl className={s.summaryStrip}>
          <div>
            <dt>Exercises</dt>
            <dd className="num">{w.exercises.filter((e) => e.sets.some((x) => x.done)).length}</dd>
          </div>
          <div>
            <dt>Sets</dt>
            <dd>
              <Ticker className="num" value={doneSets} format={(n) => String(Math.round(n))} still />
            </dd>
          </div>
          <div>
            <dt>Volume</dt>
            <dd>
              <Ticker className="num" value={totals.volume} format={fmt} still /> <span className={s.unit}>lb</span>
            </dd>
          </div>
        </dl>
        <FlowSection title="When">
          <WhenPicker value={w.when} onChange={(when) => set({ when })} />
        </FlowSection>
        <FlowSection title="Duration">
          <Stepper label="Duration in minutes" value={durationMin} onChange={(v) => set({ durationMin: v })} step={5} min={1} max={600} unit="min" />
        </FlowSection>
        <FlowSection title="Photo">
          <PhotoPicker value={w.photo} onChange={(photo) => set({ photo })} prompt="Gym selfie? Whiteboard?" />
        </FlowSection>
        <CaptionField value={w.caption} onChange={(caption) => set({ caption })} />
        {!edit && !w.routineId && (
          <FlowSection>
            <Toggle icon={BookmarkPlus} checked={saveAsRoutine} onChange={setSaveAsRoutine} label="Save as a routine" description="Start it again in one tap. Shared routines show on your profile." />
          </FlowSection>
        )}
      </FlowShell>
    );
  }

  return (
    <FlowShell
      kind="workout"
      title={w.name}
      subtitle={
        <span className="num">
          {phase === "plan"
            ? "Not started yet"
            : `${edit ? "Editing" : phase === "after" ? "Already done" : formatClock(elapsedSec)} · ${doneSets} ${doneSets === 1 ? "set" : "sets"} done`}
        </span>
      }
      restoredAt={draft.restoredAt}
      onDiscard={edit ? undefined : draft.discard}
      onDismissRestored={draft.dismissRestored}
      headerActions={phase === "live" ? <IconButton icon={Timer} label="Rest timer settings" onClick={() => setTimerSheet(true)} /> : undefined}
      actionNote={phase !== "plan" && doneSets === 0 && w.exercises.length > 0 ? (phase === "after" ? "Fill in at least one set." : "Check off at least one set to finish.") : undefined}
      action={
        phase === "plan" ? (
          <div className={s.actions}>
            <Button size="lg" icon={CalendarClock} disabled={w.exercises.length === 0} onClick={() => setScheduling(true)}>
              Schedule
            </Button>
            <Button variant="primary" size="lg" icon={Play} onClick={begin}>
              Start workout
            </Button>
          </div>
        ) : (
          <Button variant="primary" size="lg" disabled={doneSets === 0} onClick={() => set({ step: "finish" })}>
            Finish
          </Button>
        )
      }
    >
      {phase === "plan" ? (
        <>
          {plan && w.planId === plan.id && plan.startTime && (
            <p className={s.planned}>
              <CalendarClock size={20} aria-hidden />
              <span>
                Planned for {plan.repeat === "weekly" ? `every ${plan.weekdays.map((d) => WEEKDAYS[d]).join(", ")}` : dayAhead(plan.startDay)}, {timeOfDay(plan.startTime)}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setScheduling(true)}>
                Change
              </Button>
            </p>
          )}
          <Field label="Workout name" value={w.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
        </>
      ) : (
      <dl className={s.summaryStrip}>
        {phase === "live" ? (
          <div>
            <dt>Duration</dt>
            <dd className={cx("num", s.live)}>{formatClock(elapsedSec)}</dd>
          </div>
        ) : (
          <div>
            <dt>Exercises</dt>
            <dd className="num">{w.exercises.length}</dd>
          </div>
        )}
        <div>
          <dt>Volume</dt>
          <dd>
              <Ticker className="num" value={totals.volume} format={fmt} still /> <span className={s.unit}>lb</span>
          </dd>
        </div>
        <div>
          <dt>Sets</dt>
          <dd>
              <Ticker className="num" value={doneSets} format={(n) => String(Math.round(n))} still />
            </dd>
        </div>
      </dl>
      )}

      {w.exercises.length === 0 ? (
        <div className={s.start}>
          <div className={s.startHead}>
            <Dumbbell size={28} aria-hidden />
            <p className={s.startTitle}>Add your first exercise</p>
            <p className={s.startBody}>Pick from the library, make your own, or start from a saved routine.</p>
          </div>
          <Button variant="primary" size="lg" icon={Plus} block onClick={() => setPicker(true)}>
            Add exercise
          </Button>
          <ul className={s.routines} aria-label="Routines">
            {state.routines.filter((r) => r.ownerId === me.id).map((r) => (
              <li key={r.id}>
                <button type="button" className={s.routine} onClick={() => set({ name: r.name, exercises: entriesFromRoutine(r.items), routineId: r.id })}>
                  <Repeat size={18} aria-hidden />
                  <span className={s.routineText}>
                    <span className={s.routineName}>{r.name}</span>
                    <span className={s.routineList}>
                      {r.exerciseIds
                        .map((id) => exerciseById(id)?.name)
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className={cx(s.exercises, sorting && s.sorting)}>
          <AnimatePresence initial={false} mode="popLayout">
          {w.exercises.map((entry, i) => {
            const ex = exerciseById(entry.exerciseId, state.customExercises);
            if (!ex) return null;
            return (
              <SortableItem key={entry.id} onMove={(by) => move(i, by)} onSorting={setSorting}>
              {(grip) => <ExerciseBlock
                onGrip={w.exercises.length > 1 ? grip : undefined}
                entry={entry}
                exercise={ex}
                previous={previous.get(entry.exerciseId) ?? []}
                onChange={updateEntry}
                onRemove={() => set({ exercises: w.exercises.filter((e) => e.id !== entry.id) })}
                onMoveUp={i > 0 ? () => move(i, -1) : undefined}
                onMoveDown={i < w.exercises.length - 1 ? () => move(i, 1) : undefined}
                planning={phase === "plan"}
                autoDone={phase === "after"}
                onSetDone={() => phase === "live" && me.training.restTimer && setRestEnds(Date.now() + me.training.restSec * 1000)}
              />}
              </SortableItem>
            );
          })}
          </AnimatePresence>
          <Button icon={Plus} size="lg" block onClick={() => setPicker(true)} className={s.addExercise}>
            Add exercise
          </Button>
          {/* Keeps the last rows scrollable above the floating rest timer. */}
          {restEnds && <div className={s.restSpacer} aria-hidden />}
        </div>
      )}

      {phase === "plan" && !edit && (
        <p className={s.late}>
          <span>{w.exercises.length ? `${plannedSets} ${plannedSets === 1 ? "set" : "sets"} planned. The clock starts when you press Start.` : "Did it already?"}</span>
          <Button size="sm" variant="ghost" onClick={() => set({ phase: "after" })}>
            {w.exercises.length ? "Already did it? Log it" : "Log a finished workout"}
          </Button>
        </p>
      )}

      {phase === "live" && restEnds && (
        <div className={s.rest} role="timer" aria-live="off" aria-label="Rest timer">
          <Timer size={20} aria-hidden className={s.restIcon} />
          <span className={s.restLabel}>Rest</span>
          <span className={cx(s.restTime, "num")}>{formatClock((restEnds - now) / 1000)}</span>
          <Button size="sm" variant="ghost" onClick={() => setRestEnds((r) => (r ? Math.max(Date.now(), r - 15_000) : r))}>
            −15s
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRestEnds((r) => (r ? r + 15_000 : r))}>
            +15s
          </Button>
          <IconButton icon={X} label="Skip rest" size={18} onClick={() => setRestEnds(null)} />
        </div>
      )}

      {scheduling && <ScheduleSheet plan={plan && w.planId === plan.id ? plan : null} onClose={() => setScheduling(false)} onSave={schedule} />}
      <Sheet open={timerSheet} onClose={() => setTimerSheet(false)} title="Rest timer">
        <RestTimerSettings />
      </Sheet>
      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        existing={w.exercises.map((e) => e.exerciseId)}
        onAdd={(ids) => set({ exercises: [...w.exercises, ...ids.map((id) => entryFor(id, exerciseById(id, state.customExercises)?.category === "cardio" ? 1 : 3))] })}
      />
    </FlowShell>
  );
}
