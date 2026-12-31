import { useId, useState } from "react";
import { BACK, FIGURE_BOX, FRONT, type Figure } from "../art/figures";
import { MUSCLES } from "../data/library";
import type { Muscle } from "../data/types";
import { cx } from "../lib/util";
import { Chip } from "./ui";
import s from "./MusclePicker.module.css";

const PARTS: Muscle[] = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "core", "hips", "glutes", "quads", "hamstrings", "calves", "neck"];
/** Not a place on the body: these only have a chip. */
const WHOLE: Muscle[] = ["cardio", "full-body"];

type Level = "main" | "helps" | null;

interface PickerProps {
  legend: string;
  hint: string;
  level: (m: Muscle) => Level;
  onTap: (m: Muscle) => void;
  options: Muscle[];
  tone: "workout" | "stretch";
  error?: string;
}

/**
 * A body, front and back, with muscles you can tap. The figure is for pointers; the chips under it
 * say and do the same for keyboards and screen readers.
 */
function BodyPicker({ legend, hint, level, onTap, options, tone, error }: PickerProps) {
  const [over, setOver] = useState<Muscle | null>(null);
  const errorId = useId();
  const all = level("full-body");
  const side = (name: string, figure: Figure) => {
    const half = figure.parts.map((p, i) => {
      const on = level(p.muscle) ?? all;
      return (
        <path
          key={i}
          d={p.d}
          data-muscle={p.muscle}
          className={cx(s.part, on === "main" && s.main, on === "helps" && s.helps, over === p.muscle && s.over)}
          onClick={() => onTap(p.muscle)}
          onPointerEnter={(e) => e.pointerType === "mouse" && setOver(p.muscle)}
          onPointerLeave={() => setOver(null)}
        />
      );
    });
    return (
      <figure className={s.side}>
        <svg viewBox={FIGURE_BOX} aria-hidden focusable="false">
          <path d={figure.body} className={s.skin} />
          <path d={figure.detail} className={s.detail} />
          {half}
          <g transform="scale(-1 1)">{half}</g>
        </svg>
        <figcaption>{name}</figcaption>
      </figure>
    );
  };
  return (
    <fieldset className={s.picker} data-tone={tone} aria-describedby={error ? errorId : undefined}>
      <legend className={s.legend}>{legend}</legend>
      <p className={s.hint}>{hint}</p>
      <div className={s.stage}>
        {side("Front", FRONT)}
        {side("Back", BACK)}
        <span className={cx(s.name, over && s.nameOn)} aria-hidden>
          {over ? MUSCLES[over].label : ""}
        </span>
      </div>
      <div className={s.chips}>
        {options.map((m) => {
          const on = level(m);
          return (
            <Chip key={m} selected={on !== null} aria-label={`${MUSCLES[m].label}${on === "helps" ? ", also works" : on === "main" && tone === "workout" ? ", main muscle" : ""}`} className={cx(on === "helps" && s.chipHelps)} onClick={() => onTap(m)}>
              {MUSCLES[m].label}
              {on === "helps" && <span className={s.also}>helps</span>}
            </Chip>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className={s.error}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Muscles an exercise works. One tap makes a muscle a main one, the next makes it a helper, the third clears it. */
export function WorkPicker({ primary, secondary, onChange, error }: { primary: Muscle[]; secondary: Muscle[]; onChange: (primary: Muscle[], secondary: Muscle[]) => void; error?: string }) {
  const tap = (m: Muscle) => {
    if (primary.includes(m)) onChange(primary.filter((x) => x !== m), [...secondary, m]);
    else if (secondary.includes(m)) onChange(primary, secondary.filter((x) => x !== m));
    else onChange([...primary, m], secondary);
  };
  return (
    <BodyPicker
      legend="What it works"
      hint="Tap the body. Once for a main muscle, twice for one that helps."
      tone="workout"
      options={[...PARTS, ...WHOLE]}
      level={(m) => (primary.includes(m) ? "main" : secondary.includes(m) ? "helps" : null)}
      onTap={tap}
      error={error}
    />
  );
}

/** Everywhere a stretch is felt. The first one picked is the main area. */
export function StretchPicker({ areas, onChange, error }: { areas: Muscle[]; onChange: (areas: Muscle[]) => void; error?: string }) {
  return (
    <BodyPicker
      legend="Where you feel it"
      hint="Tap every area it stretches. The first one is the main area."
      tone="stretch"
      options={[...PARTS, "full-body"]}
      level={(m) => (areas.includes(m) ? "main" : null)}
      onTap={(m) => onChange(areas.includes(m) ? areas.filter((x) => x !== m) : [...areas, m])}
      error={error}
    />
  );
}
