import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import type { Equipment, Exercise, ExerciseCategory, Muscle, TrackingMetric } from "../../data/types";
import { CATEGORIES, EQUIPMENT, EXERCISES, METRIC_LABELS, MUSCLES } from "../../data/library";
import { useApi } from "../../state/queries";
import { LibraryInfoButton } from "../../components/LibraryInfo";
import { useStore } from "../../state/store";
import { BodyTile } from "../../components/BodyMap";
import { Sheet } from "../../components/Sheet";
import { Button, Chip, ChipRow, Field } from "../../components/ui";
import { cx } from "../../lib/util";
import { useToast } from "../../components/Toast";
import { errorMessage } from "../../lib/api";
import s from "./Workout.module.css";
import { findExercises, matchedAlias } from "../../lib/search";
import { AliasField } from "../../components/Aliases";
import { MadeBy } from "../../components/MadeBy";
import { WorkPicker } from "../../components/MusclePicker";

const GROUPS: { id: string; label: string; muscles: Muscle[] }[] = [
  { id: "all", label: "All", muscles: [] },
  { id: "recent", label: "Recent", muscles: [] },
  { id: "chest", label: "Chest", muscles: ["chest"] },
  { id: "back", label: "Back", muscles: ["back"] },
  { id: "shoulders", label: "Shoulders", muscles: ["shoulders"] },
  { id: "arms", label: "Arms", muscles: ["biceps", "triceps", "forearms"] },
  { id: "legs", label: "Legs", muscles: ["quads", "hamstrings", "glutes", "calves", "hips"] },
  { id: "core", label: "Core", muscles: ["core"] },
  { id: "cardio", label: "Cardio & sports", muscles: ["cardio", "full-body"] },
];

const EQUIPMENT_FILTER: (Equipment | "any")[] = ["any", "barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "ez-bar", "medicine-ball", "stability-ball", "cardio-machine", "other"];
const PAGE = 40;

interface Props {
  open: boolean;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
  existing: string[];
}

export function ExercisePicker({ open, onClose, onAdd, existing }: Props) {
  const { state, addExercise } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [equipment, setEquipment] = useState<Equipment | "any">("any");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const recent = useApi<{ items: string[] }>(open ? "/exercises/recent" : null, [open]);
  const recentIds = useMemo(() => recent.data?.items ?? [], [recent.data]);

  // state.customExercises mirrors the whole server library (defaults and members' own),
  // already sorted: the everyday list first, then the long tail A to Z.
  const all = useMemo(() => (state.customExercises.length ? state.customExercises : EXERCISES).filter((e) => !e.archived), [state.customExercises]);
  const { items: list, closest } = useMemo(() => {
    const g = GROUPS.find((x) => x.id === group)!;
    let rows: Exercise[];
    if (group === "recent") {
      const byId = new Map(all.map((e) => [e.id, e]));
      rows = recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => Boolean(e));
    } else {
      rows = all.filter((e) => g.muscles.length === 0 || e.primary.some((m) => g.muscles.includes(m)));
    }
    return findExercises(equipment === "any" ? rows : rows.filter((e) => e.equipment === equipment), query);
  }, [all, query, group, equipment, recentIds]);
  const filtered = group !== "all" || equipment !== "any";
  const none = list.length === 0 || closest;
  const shown = list.slice(0, limit);

  // Coming back from the form slides the list in the other way; opening the sheet doesn't.
  const visited = useRef(false);
  useEffect(() => {
    visited.current = creating || (visited.current && open);
  }, [creating, open]);

  const close = () => {
    setPicked([]);
    setQuery("");
    setGroup("all");
    setEquipment("any");
    setLimit(PAGE);
    setCreating(false);
    onClose();
  };

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const resetPaging = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setLimit(PAGE);
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={creating ? "New exercise" : "Add exercises"}
      size="tall"
      footer={
        creating ? null : (
          <Button
            variant="primary"
            size="lg"
            block
            disabled={picked.length === 0}
            onClick={() => {
              onAdd(picked);
              close();
            }}
          >
            {picked.length === 0 ? "Select exercises" : `Add ${picked.length} exercise${picked.length > 1 ? "s" : ""}`}
          </Button>
        )
      }
    >
      <div key={creating ? "new" : "list"} className={creating ? s.forward : visited.current ? s.back : undefined}>
      {creating ? (
        <CustomExerciseForm
          initialName={query}
          onCancel={() => setCreating(false)}
          onSave={(input) => {
            addExercise(input)
              .then((ex) => {
                setPicked((p) => (p.includes(ex.id) ? p : [...p, ex.id]));
                setQuery("");
                setCreating(false);
              })
              .catch((err) => toast(errorMessage(err)));
          }}
        />
      ) : (
        <div className={s.picker}>
          <div className={s.searchWrap}>
            <Search size={18} aria-hidden className={s.searchIcon} />
            <input
              type="search"
              className={s.search}
              placeholder={`Search ${all.length} exercises…`}
              aria-label="Search exercises"
              value={query}
              onChange={(e) => resetPaging(setQuery)(e.target.value)}
            />
          </div>
          <ChipRow label="Filter by muscle group">
            {GROUPS.filter((g) => g.id !== "recent" || recentIds.length > 0).map((g) => (
              <Chip key={g.id} selected={group === g.id} onClick={() => resetPaging(setGroup)(g.id)}>
                {g.label}
              </Chip>
            ))}
          </ChipRow>
          <ChipRow label="Filter by equipment">
            {EQUIPMENT_FILTER.map((eq) => (
              <Chip key={eq} selected={equipment === eq} onClick={() => resetPaging(setEquipment)(eq)}>
                {eq === "any" ? "Any equipment" : EQUIPMENT[eq]}
              </Chip>
            ))}
          </ChipRow>
          <p className={closest ? s.closest : s.resultCount} aria-live="polite">
            {closest ? `Nothing called “${query.trim()}”${filtered ? " with these filters" : ""}. Closest names:` : list.length === all.length ? `${list.length} exercises` : `${list.length} of ${all.length} exercises`}
          </p>
          <ul className={s.exList} aria-label="Exercises">
            {shown.map((e) => {
              const on = picked.includes(e.id);
              const already = existing.includes(e.id);
              const alias = query ? matchedAlias(e, query) : null;
              return (
                <li key={e.id} className={s.exItem}>
                  <button type="button" className={cx(s.exRow, on && s.exRowOn)} aria-pressed={on} onClick={() => toggle(e.id)}>
                    <BodyTile primary={e.primary} secondary={e.secondary} className={s.exGlyph} />
                    <span className={s.exText}>
                      <span className={s.exName}>
                        {e.name}
                        <MadeBy item={e} />
                      </span>
                      <span className={s.exMeta}>
                        {alias && `Also called ${alias} · `}
                        {e.primary.map((m) => MUSCLES[m].label).join(", ")} · {EQUIPMENT[e.equipment] ?? e.equipment}
                        {already && " · in this workout"}
                      </span>
                    </span>
                    <span className={cx(s.exCheck, on && s.exCheckOn)} aria-hidden>
                      {on && <Check size={16} strokeWidth={3} />}
                    </span>
                  </button>
                  <LibraryInfoButton kind="exercise" item={e} />
                </li>
              );
            })}
          </ul>
          {list.length > shown.length && (
            <Button variant="ghost" block onClick={() => setLimit((l) => l + PAGE * 2)}>
              Show more ({list.length - shown.length} left)
            </Button>
          )}
          {list.length === 0 && (
            <p className={s.noMatch}>{group === "recent" && !query ? "Exercises you log will show up here." : `No exercises match${query ? ` “${query}”` : " those filters"}.`}</p>
          )}
          {query && none && filtered && (
            <Button
              block
              onClick={() => {
                setGroup("all");
                setEquipment("any");
              }}
            >
              Search all exercises
            </Button>
          )}
          <Button icon={Plus} block onClick={() => setCreating(true)}>
            {query && none ? `Create “${query.trim()}”` : "Create a custom exercise"}
          </Button>
        </div>
      )}
      </div>
    </Sheet>
  );
}

const EQUIPMENT_OPTIONS: Equipment[] = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "ez-bar", "medicine-ball", "stability-ball", "cardio-machine", "other", "none"];
const CATEGORY_OPTIONS: ExerciseCategory[] = ["strength", "bodyweight", "cardio", "mobility", "plyometrics", "olympic"];

function defaultCategory(metric: TrackingMetric, equipment: Equipment): ExerciseCategory {
  if (metric === "distance-duration") return "cardio";
  if (metric === "duration") return equipment === "bodyweight" ? "bodyweight" : "cardio";
  return equipment === "bodyweight" ? "bodyweight" : "strength";
}

/** What people usually write down for this kind of equipment. */
function defaultMetric(equipment: Equipment): TrackingMetric {
  if (equipment === "bodyweight" || equipment === "band" || equipment === "none") return "reps";
  return equipment === "cardio-machine" ? "distance-duration" : "weight-reps";
}

function CustomExerciseForm({ initialName, onSave, onCancel }: { initialName: string; onSave: (e: Omit<Exercise, "id" | "custom" | "createdBy">) => void; onCancel: () => void }) {
  const [name, setName] = useState(initialName);
  const [primary, setPrimary] = useState<Muscle[]>([]);
  const [secondary, setSecondary] = useState<Muscle[]>([]);
  const [equipment, setEquipment] = useState<Equipment>("dumbbell");
  const [aliases, setAliases] = useState<string[]>([]);
  const [chosen, setMetric] = useState<TrackingMetric | null>(null);
  const metric = chosen ?? defaultMetric(equipment);
  const [category, setCategory] = useState<ExerciseCategory | null>(null);
  const [touched, setTouched] = useState(false);
  const nameError = touched && name.trim().length < 2 ? "Give it a name" : undefined;
  const muscleError = touched && primary.length === 0 ? "Pick at least one main muscle" : undefined;

  return (
    <form
      className={s.customForm}
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (name.trim().length < 2 || primary.length === 0) return;
        onSave({
          name: name.trim(),
          aliases,
          primary,
          secondary,
          equipment,
          metric,
          category: category ?? defaultCategory(metric, equipment),
        });
      }}
    >
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Landmine row" autoFocus error={nameError} maxLength={80} />
      <AliasField value={aliases} onChange={setAliases} placeholder="e.g. T-bar row, corner row" />
      <WorkPicker
        primary={primary}
        secondary={secondary}
        onChange={(main, helps) => {
          setPrimary(main);
          setSecondary(helps);
        }}
        error={muscleError}
      />
      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Equipment</legend>
        <div className={s.wrapChips}>
          {EQUIPMENT_OPTIONS.map((eq) => (
            <Chip key={eq} selected={equipment === eq} onClick={() => setEquipment(eq)}>
              {EQUIPMENT[eq]}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Track it by</legend>
        <div className={s.wrapChips}>
          {(["weight-reps", "reps", "duration", "distance-duration"] as TrackingMetric[]).map((m) => (
            <Chip key={m} selected={metric === m} onClick={() => setMetric(m)}>
              {METRIC_LABELS[m]}
            </Chip>
          ))}
        </div>
        {metric === "reps" && <p className={s.closest}>No weight to fill in. You can still add some to a set when you log it.</p>}
      </fieldset>
      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Category</legend>
        <div className={s.wrapChips}>
          {CATEGORY_OPTIONS.map((c) => (
            <Chip key={c} selected={(category ?? defaultCategory(metric, equipment)) === c} onClick={() => setCategory(c)}>
              {CATEGORIES[c]}
            </Chip>
          ))}
        </div>
      </fieldset>
      <div className={s.customActions}>
        <Button variant="ghost" onClick={onCancel}>
          Back to list
        </Button>
        <Button variant="primary" type="submit">
          Save for everyone
        </Button>
      </div>
    </form>
  );
}
