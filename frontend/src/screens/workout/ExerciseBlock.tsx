import { useState, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, Check, Ellipsis, GripVertical, Plus, Trash2, Undo2, Weight } from "lucide-react";
import type { Exercise, ExerciseEntry, SetEntry } from "../../data/types";
import { MUSCLES } from "../../data/library";
import { BodyTile } from "../../components/BodyMap";
import { Sheet } from "../../components/Sheet";
import { Button, IconButton } from "../../components/ui";
import { SlidingInput } from "../../components/SlidingInput";
import { cx, uid } from "../../lib/util";
import s from "./Workout.module.css";

interface Props {
  entry: ExerciseEntry;
  exercise: Exercise;
  previous: SetEntry[];
  onChange: (entry: ExerciseEntry) => void;
  onRemove: () => void;
  /** Missing at the ends of the list. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onSetDone: () => void;
  /** Before it starts: the numbers are a plan, so there is nothing to check off. */
  planning?: boolean;
  /** Logging a finished workout: a set with its numbers filled in counts as done. */
  autoDone?: boolean;
  /** Starts a drag. Missing when there is nothing to reorder. */
  onGrip?: (e: PointerEvent) => void;
}

export function newSet(): SetEntry {
  return { id: uid("set"), kind: "normal", weight: null, reps: null, minutes: null, distance: null, done: false };
}

export function ExerciseBlock({ entry, exercise, previous, onChange, onRemove, onMoveUp, onMoveDown, onSetDone, planning, autoDone, onGrip }: Props) {
  const [menu, setMenu] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const closeMenu = () => {
    setMenu(false);
    setConfirmRemove(false);
  };
  const m = exercise.metric;
  // Bodyweight moves ask for reps alone. A vest or a dumbbell between the feet is an extra you turn on.
  const [extra, setExtra] = useState<boolean | null>(null);
  const added = m === "reps" && (extra ?? (entry.sets.some((x) => x.weight) || previous.some((x) => x.weight)));
  const weighted = m === "weight-reps" || added;
  const cols = weighted || m === "distance-duration" ? 2 : 1;

  const updateSet = (id: string, patch: Partial<SetEntry>) =>
    onChange({
      ...entry,
      sets: entry.sets.map((x) => {
        if (x.id !== id) return x;
        const next = { ...x, ...patch };
        if (autoDone && !("done" in patch) && !("kind" in patch)) next.done = Boolean(m === "weight-reps" || m === "reps" ? next.reps : next.minutes);
        return next;
      }),
    });

  const toggleDone = (set: SetEntry, i: number) => {
    if (set.done) return updateSet(set.id, { done: false });
    const prev = previous[i] ?? previous[previous.length - 1];
    // Untouched fields accept last time's numbers, so one tap logs a repeat set.
    const patch: Partial<SetEntry> = { done: true };
    if (m === "weight-reps") {
      patch.weight = set.weight ?? prev?.weight ?? null;
      patch.reps = set.reps ?? prev?.reps ?? null;
      if (patch.reps === null) return document.getElementById(`${set.id}-reps`)?.focus();
    } else if (m === "reps") {
      if (added) patch.weight = set.weight ?? prev?.weight ?? null;
      patch.reps = set.reps ?? prev?.reps ?? null;
      if (patch.reps === null) return document.getElementById(`${set.id}-reps`)?.focus();
    } else if (m === "duration") {
      patch.minutes = set.minutes ?? prev?.minutes ?? null;
      if (patch.minutes === null) return document.getElementById(`${set.id}-min`)?.focus();
    } else {
      patch.distance = set.distance ?? prev?.distance ?? null;
      patch.minutes = set.minutes ?? prev?.minutes ?? null;
      if (patch.minutes === null) return document.getElementById(`${set.id}-min`)?.focus();
    }
    updateSet(set.id, patch);
    onSetDone();
  };

  const addSet = () => {
    const last = entry.sets[entry.sets.length - 1];
    const next = newSet();
    // Carry the last set's numbers forward as a starting point.
    if (last) Object.assign(next, { weight: last.weight, reps: last.reps, minutes: last.minutes, distance: last.distance });
    onChange({ ...entry, sets: [...entry.sets, next] });
  };

  let working = 0;
  const numberFor = (set: SetEntry) => (set.kind === "warmup" ? "W" : String(++working));

  const prevLabel = (p?: SetEntry) => {
    if (!p) return "–";
    if (m === "weight-reps") return p.weight ? `${p.weight} × ${p.reps ?? 0}` : `${p.reps ?? 0}`;
    if (m === "reps") return p.weight ? `+${p.weight} × ${p.reps ?? 0}` : `${p.reps ?? 0}`;
    if (m === "duration") return `${p.minutes ?? 0} min`;
    return `${p.distance ?? 0} mi`;
  };

  const done = entry.sets.filter((x) => x.done).length;

  return (
    <section className={s.block} aria-labelledby={`${entry.id}-name`}>
      <header className={s.blockHead}>
        <BodyTile primary={exercise.primary} secondary={exercise.secondary} className={s.exGlyph} />
        <div className={s.blockTitleWrap}>
          <h2 id={`${entry.id}-name`} className={s.blockTitle}>
            {exercise.name}
          </h2>
          <p className={s.muscles}>
            {[...exercise.primary, ...exercise.secondary].slice(0, 4).map((mu, i) => (
              <span key={mu} className={cx(s.muscle, i >= exercise.primary.length && s.muscleSecondary)}>
                {MUSCLES[mu].label}
              </span>
            ))}
          </p>
        </div>
        {onGrip && (
          // For pointers only: Move up and Move down in the menu are the keyboard and screen reader way.
          <span className={s.grip} onPointerDown={onGrip} data-tip="Drag to reorder" aria-hidden>
            <GripVertical size={20} />
          </span>
        )}
        <IconButton icon={Ellipsis} label={`Options for ${exercise.name}`} onClick={() => setMenu(true)} />
      </header>

      <SlidingInput
        wrapClassName={s.noteWrap}
        className={s.note}
        placeholder="Add a note…"
        aria-label={`Note for ${exercise.name}`}
        value={entry.note}
        onChange={(e) => onChange({ ...entry, note: e.target.value })}
      />

      <table className={cx(s.table, planning && s.planning)} data-cols={cols}>
        <caption className="sr-only">{planning ? `Planned sets for ${exercise.name}` : `Sets for ${exercise.name}: ${done} of ${entry.sets.length} done`}</caption>
        <thead>
          <tr>
            <th scope="col">Set</th>
            <th scope="col" className={s.prevCol}>
              Previous
            </th>
            {weighted && <th scope="col">{added ? "+ lb" : "lb"}</th>}
            {m === "distance-duration" && <th scope="col">Miles</th>}
            {(m === "weight-reps" || m === "reps") && <th scope="col">Reps</th>}
            {(m === "duration" || m === "distance-duration") && <th scope="col">Min</th>}
            {!planning && (
              <th scope="col">
                <span className="sr-only">Done</span>
                <Check size={16} aria-hidden />
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {entry.sets.map((set, i) => {
            const prev = previous[i];
            const n = numberFor(set);
            return (
              <tr key={set.id} className={cx(s.row, set.done && s.rowDone)}>
                <td>
                  <button
                    type="button"
                    className={cx(s.setNum, set.kind === "warmup" && s.setWarm)}
                    aria-label={`Set ${n}${set.kind === "warmup" ? " (warm-up)" : ""}. Tap to mark as ${set.kind === "warmup" ? "a working set" : "a warm-up"}`}
                    onClick={() => updateSet(set.id, { kind: set.kind === "warmup" ? "normal" : "warmup" })}
                  >
                    {n}
                  </button>
                </td>
                <td className={cx(s.prevCol, s.prev, "num")}>{prevLabel(prev)}</td>
                {weighted && (
                  <td>
                    <NumCell id={`${set.id}-w`} label={`Set ${n} ${added ? "added weight" : "weight"} in pounds`} value={set.weight} placeholder={prev?.weight ?? undefined} decimal onChange={(v) => updateSet(set.id, { weight: v })} />
                  </td>
                )}
                {m === "distance-duration" && (
                  <td>
                    <NumCell id={`${set.id}-d`} label={`Set ${n} distance in miles`} value={set.distance ?? null} placeholder={prev?.distance ?? undefined} decimal onChange={(v) => updateSet(set.id, { distance: v })} />
                  </td>
                )}
                {(m === "weight-reps" || m === "reps") && (
                  <td>
                    <NumCell id={`${set.id}-reps`} label={`Set ${n} reps`} value={set.reps} placeholder={prev?.reps ?? undefined} onChange={(v) => updateSet(set.id, { reps: v })} />
                  </td>
                )}
                {(m === "duration" || m === "distance-duration") && (
                  <td>
                    <NumCell id={`${set.id}-min`} label={`Set ${n} minutes`} value={set.minutes ?? null} placeholder={prev?.minutes ?? undefined} decimal onChange={(v) => updateSet(set.id, { minutes: v })} />
                  </td>
                )}
                {!planning && (
                  <td>
                    <button
                      type="button"
                      className={cx(s.check, set.done && s.checkOn)}
                      aria-pressed={set.done}
                      aria-label={set.done ? `Set ${n} done. Tap to undo` : `Mark set ${n} done`}
                      onClick={() => toggleDone(set, i)}
                    >
                      <Check size={18} strokeWidth={3} aria-hidden />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className={s.blockActions}>
        <Button icon={Plus} onClick={addSet}>
          Add set
        </Button>
        {m === "reps" && (
          <Button
            icon={Weight}
            variant="ghost"
            aria-pressed={added}
            onClick={() => {
              if (added) onChange({ ...entry, sets: entry.sets.map((x) => ({ ...x, weight: null })) });
              setExtra(!added);
            }}
          >
            {added ? "Bodyweight only" : "Added weight"}
          </Button>
        )}
      </div>

      <Sheet open={menu} onClose={closeMenu} title={confirmRemove ? `Remove ${exercise.name}?` : exercise.name}>
        <div className={s.menu}>
          {!confirmRemove && onMoveUp && (
            <Button
              icon={ArrowUp}
              block
              onClick={() => {
                closeMenu();
                onMoveUp();
              }}
            >
              Move up
            </Button>
          )}
          {!confirmRemove && onMoveDown && (
            <Button
              icon={ArrowDown}
              block
              onClick={() => {
                closeMenu();
                onMoveDown();
              }}
            >
              Move down
            </Button>
          )}
          <Button
            icon={Undo2}
            block
            disabled={entry.sets.length <= 1}
            onClick={() => {
              onChange({ ...entry, sets: entry.sets.slice(0, -1) });
              closeMenu();
            }}
          >
            Remove last set
          </Button>
          <Button
            icon={Trash2}
            variant="danger"
            block
            onClick={() => {
              // Completed sets are real work: ask before throwing them away.
              if (done > 0 && !confirmRemove) return setConfirmRemove(true);
              closeMenu();
              onRemove();
            }}
          >
            {confirmRemove ? `Yes, remove ${done} completed ${done === 1 ? "set" : "sets"}` : "Remove exercise"}
          </Button>
        </div>
      </Sheet>
    </section>
  );
}

function NumCell({ id, label, value, placeholder, decimal, onChange }: { id: string; label: string; value: number | null; placeholder?: number | null; decimal?: boolean; onChange: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      id={id}
      className={cx(s.cell, "num")}
      inputMode={decimal ? "decimal" : "numeric"}
      enterKeyHint="next"
      aria-label={label}
      placeholder={placeholder != null ? String(placeholder) : "–"}
      value={text ?? (value ?? "").toString()}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const raw = e.target.value.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, "");
        setText(raw);
        const n = parseFloat(raw);
        onChange(Number.isFinite(n) ? n : null);
      }}
      onBlur={() => setText(null)}
    />
  );
}
