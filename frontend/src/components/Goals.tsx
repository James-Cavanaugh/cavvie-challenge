import { useMemo, useState } from "react";
import {
  Award,
  CalendarCheck,
  Check,
  Dumbbell,
  Ellipsis,
  Flame,
  Footprints,
  Lock,
  Medal,
  MessageCircle,
  PersonArmsSpread,
  Salad,
  Scale,
  Sparkles,
  Sunrise,
  Target,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Achievement, EarnedAchievement, Exercise, Goal, GoalMetric } from "../data/types";
import { EXERCISES } from "../data/library";
import { findExercises } from "../lib/search";
import { useStore } from "../state/store";
import { errorMessage } from "../lib/api";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { Button, Chip, Field, ProgressBar, Segmented, Select, Toggle } from "./ui";
import { cx, fmt } from "../lib/util";
import { Ticker } from "../motion/Ticker";
import s from "./Goals.module.css";

const KIND_LABEL: Record<Goal["kind"], string> = { target: "Target", recurring: "Recurring", habit: "Habit" };

function goalMeta(g: Goal) {
  const parts = [KIND_LABEL[g.kind]];
  if (g.kind !== "target" && g.period) parts.push(g.periodLabel || `every ${g.period}`);
  if (g.due) parts.push(`by ${new Date(g.due + "T12:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`);
  return parts.join(" · ");
}

export function GoalList({ goals, emptyText = "No goals yet.", editable }: { goals: Goal[]; emptyText?: string; editable?: boolean }) {
  const [managing, setManaging] = useState<Goal | null>(null);
  if (goals.length === 0) return <p className={s.empty}>{emptyText}</p>;
  return (
    <>
      <ul className={s.goals}>
        {goals.map((g) => (
          <GoalRow key={g.id} goal={g} editable={editable} onManage={() => setManaging(g)} />
        ))}
      </ul>
      {editable && <ManageGoalSheet goal={managing} onClose={() => setManaging(null)} />}
    </>
  );
}

function GoalRow({ goal: g, editable, onManage }: { goal: Goal; editable?: boolean; onManage: () => void }) {
  const { checkIn } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const done = g.done;
  const isCheckin = g.metric === "checkin";

  const toggleCheckin = () => {
    setBusy(true);
    checkIn(g.id, !g.checkedToday)
      .then((updated) => {
        if (updated.checkedToday) toast(updated.done && !g.done ? `${g.title}: done for ${g.period === "month" ? "the month" : "the week"}!` : "Checked in for today");
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <li className={s.goal}>
      <div className={s.goalTop}>
        <span className={cx(s.goalIcon, done && s.goalIconDone)} aria-hidden>
          {done ? <Trophy size={18} /> : <Target size={18} />}
        </span>
        <span className={s.goalText}>
          <span className={s.goalTitle}>{g.title}</span>
          <span className={s.goalMeta}>
            {goalMeta(g)}
            {!g.isPublic && (
              <>
                {" · "}
                <Lock size={12} aria-hidden /> Private
              </>
            )}
          </span>
        </span>
        {g.hidden || g.current == null ? (
          <span className={s.goalValue}>
            <span className={s.goalOf}>
              <Lock size={12} aria-hidden /> {Math.round(g.pct * 100)}%
            </span>
          </span>
        ) : (
          <span className={cx(s.goalValue, "num")}>
            <Ticker value={g.current} format={(n) => fmt(n, 1)} />
            <span className={s.goalOf}>
              /{fmt(g.target ?? 0, 1)} {g.unit}
            </span>
          </span>
        )}
        {editable && <button type="button" className={s.more} aria-label={`Manage ${g.title}`} onClick={onManage}><Ellipsis size={20} aria-hidden /></button>}
      </div>
      <ProgressBar value={g.pct} max={1} label={g.hidden || g.current == null ? `${g.title}: ${Math.round(g.pct * 100)}% of the way` : `${g.title}: ${fmt(g.current, 1)} of ${fmt(g.target ?? 0, 1)} ${g.unit}`} />
      {editable && isCheckin && (
        <Button size="sm" variant={g.checkedToday ? "secondary" : "primary"} icon={Check} onClick={toggleCheckin} disabled={busy} className={s.checkin} aria-pressed={Boolean(g.checkedToday)}>
          {g.checkedToday ? "Checked in today" : "Check in for today"}
        </Button>
      )}
    </li>
  );
}

function ManageGoalSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { updateGoal, deleteGoal } = useStore();
  const toast = useToast();
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setConfirm(false);
    setValue("");
    onClose();
  };
  if (!goal) return <Sheet open={false} onClose={close} title="Goal">{null}</Sheet>;
  const manual = goal.metric === "custom" || (goal.kind === "target" && (goal.metric === "steps" || goal.metric === "sleep"));

  const run = (p: Promise<unknown>, message: string) => {
    setBusy(true);
    p.then(() => {
      toast(message);
      close();
    })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <Sheet open={Boolean(goal)} onClose={close} title={confirm ? "Delete this goal?" : goal.title}>
      {confirm ? (
        <div className={s.form}>
          <p className={s.formHint}>Its progress and check-ins go with it. Achievements you earned stay.</p>
          <Button variant="danger" block disabled={busy} onClick={() => run(deleteGoal(goal.id), "Goal deleted")}>
            Delete goal
          </Button>
          <Button block onClick={() => setConfirm(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className={s.form}>
          {manual && (
            <form
              className={s.formRow}
              onSubmit={(e) => {
                e.preventDefault();
                const n = parseFloat(value);
                if (!Number.isFinite(n)) return;
                run(updateGoal(goal.id, { manualValue: n }), "Progress updated");
              }}
            >
              <Field label={`Where you are now (${goal.unit || "value"})`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={goal.current == null ? "" : fmt(goal.current, 1)} />
              <Button type="submit" variant="primary" disabled={busy || !value} className={s.alignEnd}>
                Update
              </Button>
            </form>
          )}
          <Toggle
            icon={Award}
            checked={goal.isPublic}
            onChange={(v) => run(updateGoal(goal.id, { isPublic: v }), v ? "Goal is visible to the group" : "Goal is private now")}
            label="Share with the group"
            description="Public goals show on your profile and in the feed sidebar."
          />
          <Button block disabled={busy} onClick={() => run(updateGoal(goal.id, { archived: true }), "Goal archived")}>
            Archive goal
          </Button>
          <Button variant="danger" block onClick={() => setConfirm(true)}>
            Delete goal…
          </Button>
        </div>
      )}
    </Sheet>
  );
}

const ICONS: Record<Achievement["icon"], LucideIcon> = {
  flame: Flame,
  dumbbell: Dumbbell,
  stretch: PersonArmsSpread,
  salad: Salad,
  scale: Scale,
  medal: Medal,
  sunrise: Sunrise,
  users: Users,
  trophy: Trophy,
  footprints: Footprints,
  calendar: CalendarCheck,
  zap: Zap,
  star: Sparkles,
  message: MessageCircle,
};

export function AchievementGrid({ earned, showLocked }: { earned: EarnedAchievement[]; showLocked?: boolean }) {
  const { state } = useStore();
  const ids = new Set(earned.map((e) => e.achievementId));
  const list = showLocked ? state.achievements : state.achievements.filter((a) => ids.has(a.id));
  if (list.length === 0) return <p className={s.empty}>No badges yet. Your first workout earns one.</p>;
  return (
    <ul className={s.achievements}>
      {list.map((a) => {
        const got = earned.find((e) => e.achievementId === a.id);
        const Icon = got ? (ICONS[a.icon] ?? Medal) : Lock;
        return (
          <li key={a.id} className={cx(s.achievement, !got && s.locked)}>
            <span className={cx(s.badge, got && s[`tier-${a.tier}`])} aria-hidden>
              <Icon size={22} strokeWidth={2.25} />
            </span>
            <span className={s.achName}>{a.name}</span>
            <span className={s.achMeta}>{got ? new Date(got.earnedAt + "T12:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : a.description}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- New goal ---------- */

interface Preset {
  value: string;
  label: string;
  kind: Goal["kind"];
  metric: GoalMetric;
  unit: string;
  hint: string;
  placeholder: string;
  threshold?: { label: string; unit: string; placeholder: string };
}

const PRESETS: Preset[] = [
  { value: "workouts", label: "Workouts", kind: "recurring", metric: "workouts", unit: "workouts", hint: "Counts every workout you post.", placeholder: "4" },
  { value: "active_days", label: "Active days", kind: "recurring", metric: "active_days", unit: "days", hint: "Days you post anything: a workout, stretch, meal or weigh-in.", placeholder: "5" },
  { value: "stretches", label: "Stretch sessions", kind: "recurring", metric: "stretches", unit: "sessions", hint: "Counts every stretch session you post.", placeholder: "3" },
  { value: "meals", label: "Meals logged", kind: "recurring", metric: "meals", unit: "meals", hint: "Counts meals you post.", placeholder: "14" },
  { value: "distance", label: "Distance", kind: "recurring", metric: "distance", unit: "mi", hint: "Adds up miles from runs, walks and rides you log.", placeholder: "15" },
  {
    value: "steps",
    label: "Step days",
    kind: "recurring",
    metric: "steps",
    unit: "days",
    hint: "Days your logged steps reach the number below (log steps from the calendar).",
    placeholder: "5",
    threshold: { label: "Steps that count as a day", unit: "steps", placeholder: "8000" },
  },
  {
    value: "sleep",
    label: "Sleep nights",
    kind: "recurring",
    metric: "sleep",
    unit: "nights",
    hint: "Nights your logged sleep reaches the hours below.",
    placeholder: "5",
    threshold: { label: "Hours that count", unit: "h", placeholder: "7" },
  },
  { value: "checkin", label: "Daily habit (check in)", kind: "habit", metric: "checkin", unit: "days", hint: "Tap “check in” on days you do it, like meal prep or no soda.", placeholder: "5" },
  { value: "weight", label: "Body weight", kind: "target", metric: "weight", unit: "lb", hint: "Tracks your latest weigh-in against the target.", placeholder: "180" },
  { value: "lift", label: "Lift a weight", kind: "target", metric: "lift", unit: "lb", hint: "Tracks your heaviest logged set of one exercise.", placeholder: "225" },
  { value: "custom", label: "Something else", kind: "target", metric: "custom", unit: "", hint: "Any number you update yourself.", placeholder: "10" },
];

export function NewGoalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addGoal, state } = useStore();
  const toast = useToast();
  const [presetKey, setPresetKey] = useState("workouts");
  const preset = PRESETS.find((p) => p.value === presetKey) ?? PRESETS[0];
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [threshold, setThreshold] = useState("");
  const [unit, setUnit] = useState("");
  const [exerciseId, setExerciseId] = useState("");
  const [due, setDue] = useState("");
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [isPublic, setPublic] = useState(true);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const lifts = useMemo(
    () => EXERCISES.filter((e) => e.category === "strength" && !e.archived).sort((a, b) => a.name.localeCompare(b.name)),
    // The registry refills when libraryVersion moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.libraryVersion],
  );
  const targetNum = parseFloat(target);
  const thresholdNum = parseFloat(threshold);
  const lift = lifts.find((e) => e.id === exerciseId);
  const autoTitle =
    preset.kind === "target"
      ? preset.metric === "lift" && lift
        ? `${lift.name} ${target || "…"} lb`
        : preset.metric === "weight"
          ? `Reach ${target || "…"} lb`
          : ""
      : `${target || "…"} ${preset.metric === "steps" ? `${threshold || "8k"}-step days` : preset.metric === "sleep" ? `nights of ${threshold || "7"}h sleep` : preset.unit} a ${period}`;
  const fallbackTitle = autoTitle.includes("…") ? "" : autoTitle;
  const errors = {
    title: touched && !title.trim() && !fallbackTitle ? "Name the goal" : undefined,
    target: touched && !(targetNum > 0) ? "Enter a number to aim for" : undefined,
    exercise: touched && preset.metric === "lift" && !exerciseId ? "Pick the lift" : undefined,
    threshold: touched && preset.threshold && !(thresholdNum > 0) ? "Enter a number" : undefined,
  };

  const reset = () => {
    setTitle("");
    setTarget("");
    setThreshold("");
    setUnit("");
    setExerciseId("");
    setDue("");
    setTouched(false);
  };

  const submit = () => {
    setTouched(true);
    const name = title.trim() || fallbackTitle;
    if (!name || !(targetNum > 0) || (preset.metric === "lift" && !exerciseId) || (preset.threshold && !(thresholdNum > 0))) return;
    setBusy(true);
    addGoal({
      title: name,
      kind: preset.kind,
      metric: preset.metric,
      unit: preset.metric === "custom" ? unit.trim() : preset.unit,
      targetValue: targetNum,
      ...(preset.threshold ? { threshold: thresholdNum } : {}),
      ...(preset.metric === "lift" ? { exerciseId } : {}),
      ...(preset.kind === "target" ? (due ? { dueDate: due } : {}) : { period }),
      isPublic,
    })
      .then(() => {
        toast(isPublic ? "Goal added. The group can cheer you on." : "Private goal added");
        reset();
        onClose();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New goal"
      size="tall"
      footer={
        <Button variant="primary" size="lg" block onClick={submit} disabled={busy}>
          {busy ? "Adding…" : "Add goal"}
        </Button>
      }
    >
      <div className={s.form}>
        <Select
          label="What are you tracking?"
          value={presetKey}
          onChange={(e) => {
            setPresetKey(e.target.value);
            setTouched(false);
          }}
          options={PRESETS.map(({ value, label }) => ({ value, label }))}
          hint={preset.hint}
        />
        {preset.metric === "lift" && (
          <LiftField lifts={lifts} value={exerciseId} onChange={setExerciseId} error={errors.exercise} />
        )}
        <div className={s.formRow}>
          <Field
            label={preset.kind === "target" ? "Target" : `Aim for, each ${period}`}
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={preset.placeholder}
            suffix={preset.metric === "custom" ? undefined : preset.unit}
            error={errors.target}
          />
          {preset.metric === "custom" ? (
            <Field label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pages, laps, km" maxLength={20} />
          ) : preset.threshold ? (
            <Field label={preset.threshold.label} inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder={preset.threshold.placeholder} suffix={preset.threshold.unit} error={errors.threshold} />
          ) : preset.kind === "target" ? (
            <Field label="By (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          ) : null}
        </div>
        {preset.kind !== "target" && (
          <div className={s.formGroup}>
            <span className={s.formLabel}>Resets every</span>
            <Segmented<"week" | "month">
              label="Resets every"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
          </div>
        )}
        {preset.metric === "custom" && preset.kind === "target" && <Field label="By (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />}
        <Field label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={fallbackTitle || "e.g. Read 10 books"} maxLength={100} error={errors.title} hint={!title && fallbackTitle ? "Leave blank to use the suggestion." : undefined} />
        <Toggle icon={Award} checked={isPublic} onChange={setPublic} label="Share with the group" description="Public goals show on your profile, and the group sees when you hit them." />
      </div>
    </Sheet>
  );
}

/** Pick one exercise by typing part of its name. */
function LiftField({ lifts, value, onChange, error }: { lifts: Exercise[]; value: string; onChange: (id: string) => void; error?: string }) {
  const [query, setQuery] = useState("");
  const chosen = lifts.find((e) => e.id === value);
  const { items, closest } = findExercises(lifts, query);
  const shown = (query ? items : lifts.filter((e) => e.common)).filter((e) => e.id !== value).slice(0, 6);
  return (
    <div className={s.lift}>
      <Field label="Exercise" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search lifts…" error={error} hint={closest ? "No exact match. These are the closest." : query && !items.length ? "No lift by that name" : undefined} />
      <div className={s.liftChoices} role="group" aria-label="Choose a lift">
        {chosen && (
          <Chip selected onClick={() => onChange("")}>
            {chosen.name}
          </Chip>
        )}
        {shown.map((e) => (
          <Chip
            key={e.id}
            onClick={() => {
              onChange(e.id);
              setQuery("");
            }}
          >
            {e.name}
          </Chip>
        ))}
      </div>
    </div>
  );
}
