import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Repeat, Trash2, Users } from "lucide-react";
import { exerciseById } from "../data/library";
import type { FoodItem, Routine, RoutineItem, SavedMeal } from "../data/types";
import { errorMessage } from "../lib/api";
import { cx, fmt } from "../lib/util";
import { ExercisePicker } from "../screens/workout/ExercisePicker";
import { useStore } from "../state/store";
import { MacroFields, withMacros } from "./Macros";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { Button, Field, IconButton, Stepper, TextArea, Toggle } from "./ui";
import s from "./LibraryEditors.module.css";

/* ---------- Routines ---------- */

/** Create a routine from scratch, or change one you own: name, notes, the
 *  exercises in order with their sets, reps and starting weight, and who sees it. */
export function RoutineEditor({ routine, open, onClose, onSaved }: { routine?: Routine | null; open: boolean; onClose: () => void; onSaved?: (r: Routine) => void }) {
  const { saveRoutine, deleteRoutine } = useStore();
  const toast = useToast();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<RoutineItem[]>([]);
  const [shared, setShared] = useState(true);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; items?: string }>({});

  useEffect(() => {
    if (!open) return;
    setName(routine?.name ?? "");
    setNotes(routine?.notes ?? "");
    setItems(routine?.items.map((i) => ({ ...i })) ?? []);
    setShared(routine?.shared ?? true);
    setErrors({});
    setConfirmDelete(false);
  }, [open, routine]);

  const update = (index: number, patch: Partial<RoutineItem>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const move = (index: number, by: number) =>
    setItems((list) => {
      const next = [...list];
      const [it] = next.splice(index, 1);
      next.splice(index + by, 0, it);
      return next;
    });

  const save = async () => {
    const problems: typeof errors = {};
    if (!name.trim()) problems.name = "Give it a name, like “Push day”.";
    if (items.length === 0) problems.items = "Add at least one exercise.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const saved = await saveRoutine({ id: routine?.id, name: name.trim(), notes: notes.trim(), items, shared });
      toast(routine ? "Routine updated" : `Saved ${saved.name}`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!routine) return;
    setBusy(true);
    try {
      await deleteRoutine(routine.id);
      toast("Routine deleted");
      onSaved?.(routine);
      onClose();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet
        open={open && !picking}
        // Hiding the sheet while the picker is up fires the dialog's close event: that isn't the member closing it.
        onClose={() => {
          if (!picking) onClose();
        }}
        title={routine ? `Edit ${routine.name}` : "New routine"}
        size="tall"
        footer={
          <div className={s.footer}>
            {routine &&
              (confirmDelete ? (
                <Button variant="danger" icon={Trash2} onClick={remove} disabled={busy}>
                  Delete for good
                </Button>
              ) : (
                <IconButton icon={Trash2} label={`Delete ${routine.name}`} onClick={() => setConfirmDelete(true)} />
              ))}
            <Button variant="primary" block onClick={save} disabled={busy}>
              {routine ? "Save changes" : "Save routine"}
            </Button>
          </div>
        }
      >
        <div className={s.form}>
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Push day" error={errors.name} />
          <fieldset className={s.fieldset}>
            <legend className={s.legend}>Exercises, in order</legend>
            {items.length === 0 ? (
              <p className={s.empty}>{errors.items ?? "Nothing here yet. Add the exercises you do, in the order you do them."}</p>
            ) : (
              <ol className={s.items}>
                {items.map((it, i) => {
                  const ex = exerciseById(it.exerciseId);
                  const label = ex?.name ?? it.exerciseId;
                  const added = ex?.metric === "reps"; // bodyweight: any weight is extra
                  const lifts = !ex || ex.metric === "weight-reps" || added;
                  const counts = !ex || ex.metric === "weight-reps" || ex.metric === "reps";
                  return (
                    <li key={`${it.exerciseId}-${i}`} className={s.item}>
                      <div className={s.itemHead}>
                        <span className={cx(s.itemIndex, "num")}>{i + 1}</span>
                        <span className={s.itemName}>{label}</span>
                        <IconButton icon={ArrowUp} label={`Move ${label} up`} size={18} onClick={() => move(i, -1)} disabled={i === 0} />
                        <IconButton icon={ArrowDown} label={`Move ${label} down`} size={18} onClick={() => move(i, 1)} disabled={i === items.length - 1} />
                        <IconButton icon={Trash2} label={`Remove ${label}`} size={18} onClick={() => setItems((list) => list.filter((_, j) => j !== i))} />
                      </div>
                      <div className={s.itemNumbers}>
                        <div className={s.number}>
                          <span className={s.numberLabel}>Sets</span>
                          <Stepper label={`${label} sets`} value={it.sets} min={1} max={20} onChange={(sets) => update(i, { sets })} />
                        </div>
                        {counts && (
                          <div className={s.number}>
                            <span className={s.numberLabel}>Reps</span>
                            <Stepper label={`${label} reps`} value={it.reps ?? 0} min={0} max={100} onChange={(reps) => update(i, { reps: reps || null })} />
                          </div>
                        )}
                        {lifts && (
                          <div className={s.number}>
                            <span className={s.numberLabel}>{added ? "Added (lb)" : "Start at (lb)"}</span>
                            <Stepper label={`${label} ${added ? "added weight" : "weight"}`} value={it.weight ?? 0} min={0} max={2000} step={5} decimals={1} onChange={(weight) => update(i, { weight: weight || null })} />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <Button icon={Plus} onClick={() => setPicking(true)} disabled={items.length >= 30}>
              Add exercises
            </Button>
          </fieldset>
          <TextArea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} placeholder="Rest times, cues, what to swap in when the rack is busy…" />
          <Toggle icon={Users} checked={shared} onChange={setShared} label="Share with the group" description="Shared routines show on your profile, and anyone can save a copy." />
        </div>
      </Sheet>
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        existing={items.map((i) => i.exerciseId)}
        onAdd={(ids) => {
          setItems((list) => [...list, ...ids.map((exerciseId) => ({ exerciseId, sets: 3, reps: /duration/.test(exerciseById(exerciseId)?.metric ?? "") ? null : 10, weight: null }))].slice(0, 30));
          setErrors((e) => ({ ...e, items: undefined }));
          setPicking(false);
        }}
      />
    </>
  );
}

/* ---------- Saved meals ---------- */

/** Rename a saved meal, fix the calories or amounts, drop foods, and choose who sees it.
 *  New foods are added the usual way: log the meal, then save it again. */
export function SavedMealEditor({ meal, open, onClose, onSaved }: { meal: SavedMeal | null; open: boolean; onClose: () => void; onSaved?: () => void }) {
  const { me, saveMeal, deleteMeal } = useStore();
  const toast = useToast();
  const [name, setName] = useState("");
  const [items, setItems] = useState<FoodItem[]>([]);
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open || !meal) return;
    setName(meal.name);
    setItems(meal.items.map((i) => ({ ...i })));
    setShared(meal.shared ?? true);
    setConfirmDelete(false);
    setError(undefined);
  }, [open, meal]);

  if (!meal) return null;
  const total = items.reduce((n, i) => n + (i.calories || 0), 0);
  const update = (index: number, patch: Partial<FoodItem>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  const save = async () => {
    if (!name.trim()) return setError("Give it a name.");
    if (items.length === 0) return setError("Keep at least one food, or delete the meal.");
    setBusy(true);
    try {
      await saveMeal({ id: meal.id, name: name.trim(), items, shared });
      toast("Meal updated");
      onSaved?.();
      onClose();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteMeal(meal.id);
      toast("Meal deleted");
      onSaved?.();
      onClose();
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Edit ${meal.name}`}
      size="tall"
      footer={
        <div className={s.footer}>
          {confirmDelete ? (
            <Button variant="danger" icon={Trash2} onClick={remove} disabled={busy}>
              Delete for good
            </Button>
          ) : (
            <IconButton icon={Trash2} label={`Delete ${meal.name}`} onClick={() => setConfirmDelete(true)} />
          )}
          <Button variant="primary" block onClick={save} disabled={busy}>
            Save changes
          </Button>
        </div>
      }
    >
      <div className={s.form}>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} error={error} />
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>
            Foods · <span className="num">{fmt(total)}</span> cal
          </legend>
          <ul className={s.items}>
            {items.map((it, i) => (
              <li key={`${it.id}-${i}`} className={s.item}>
                <div className={s.itemHead}>
                  <span className={s.itemName}>{it.name}</span>
                  <IconButton icon={Trash2} label={`Remove ${it.name}`} size={18} onClick={() => setItems((list) => list.filter((_, j) => j !== i))} />
                </div>
                <div className={s.itemNumbers}>
                  <div className={s.number}>
                    <span className={s.numberLabel}>Calories</span>
                    <Stepper label={`${it.name} calories`} value={it.calories} min={0} max={10000} step={10} onChange={(calories) => update(i, { calories })} />
                  </div>
                  <Field label="Amount" value={it.amount ?? ""} onChange={(e) => update(i, { amount: e.target.value })} maxLength={40} placeholder="1 cup" />
                </div>
                {me.nutrition.macros && <MacroFields value={it} name={it.name} onChange={(patch) => setItems((list) => list.map((x, j) => (j === i ? withMacros(x, patch) : x)))} />}
              </li>
            ))}
          </ul>
        </fieldset>
        <Toggle icon={Users} checked={shared} onChange={setShared} label="Share with the group" description="Shared meals show on your profile so others can log them too." />
      </div>
    </Sheet>
  );
}

/** Small header button used on the profile and log hub. */
export function NewRoutineButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" icon={Repeat} onClick={onClick}>
      New routine
    </Button>
  );
}
